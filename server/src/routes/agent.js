import { Router } from 'express';
import { db } from '../db/index.js';
import { broadcastOrderStatus } from '../services/printQueue.js';
import fs from 'fs';
export const agentRouter = Router();
// Middleware to verify agent secret key
function verifyAgentKey(req, res, next) {
    const agentKey = req.headers['x-agent-key'] || req.query.agentKey;
    const shop = db.prepare('SELECT id, api_key FROM shops LIMIT 1').get();
    if (!shop || agentKey !== shop.api_key) {
        res.status(401).json({ error: 'Unauthorized: Invalid Agent Key' });
        return;
    }
    req.shop = shop;
    next();
}
agentRouter.use(verifyAgentKey);
// Fetch queued print jobs (for polling or initial sync)
agentRouter.get('/pending-jobs', (req, res) => {
    try {
        const jobs = db.prepare(`
      SELECT pj.*, o.total_copies, o.total_pages, o.total_sheets
      FROM print_jobs pj
      JOIN orders o ON pj.order_id = o.id
      WHERE pj.status IN ('QUEUED', 'DOWNLOADING', 'PREPARING')
      ORDER BY pj.created_at ASC
    `).all();
        const enrichedJobs = jobs.map(j => {
            const files = db.prepare('SELECT * FROM order_files WHERE order_id = ?').all(j.order_id);
            return {
                ...j,
                files: files.map(f => ({
                    fileId: f.id,
                    originalName: f.original_name,
                    filePath: f.processed_pdf_path || f.storage_path,
                    copies: f.copies,
                    colorMode: f.color_mode,
                    paperSize: f.paper_size,
                    sideMode: f.side_mode,
                    orientation: f.orientation,
                })),
            };
        });
        res.json({ jobs: enrichedJobs });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to get pending jobs' });
    }
});
// Update job status from Print Agent
agentRouter.post('/jobs/:jobId/status', (req, res) => {
    try {
        const { jobId } = req.params;
        const { status, errorMessage = null } = req.body;
        const validStatuses = ['DOWNLOADING', 'PREPARING', 'PRINTING', 'COMPLETED', 'FAILED', 'OFFLINE'];
        if (!validStatuses.includes(status)) {
            res.status(400).json({ error: `Invalid status: ${status}` });
            return;
        }
        const job = db.prepare('SELECT * FROM print_jobs WHERE id = ?').get(jobId);
        if (!job) {
            res.status(404).json({ error: 'Job not found' });
            return;
        }
        const now = new Date().toISOString();
        let orderStatus = 'PRINTING';
        if (status === 'COMPLETED') {
            orderStatus = 'COMPLETED';
            db.prepare(`
        UPDATE print_jobs
        SET status = ?, completed_at = ?, error_message = NULL
        WHERE id = ?
      `).run(status, now, jobId);

            // Auto-delete customer uploaded & processed files immediately after printing completes
            try {
                const printedFiles = db.prepare('SELECT id, storage_path, processed_pdf_path FROM order_files WHERE order_id = ?').all(job.order_id);
                for (const pf of printedFiles) {
                    if (pf.storage_path && fs.existsSync(pf.storage_path)) {
                        fs.unlinkSync(pf.storage_path);
                    }
                    if (pf.processed_pdf_path && pf.processed_pdf_path !== pf.storage_path && fs.existsSync(pf.processed_pdf_path)) {
                        fs.unlinkSync(pf.processed_pdf_path);
                    }
                }
                console.log(`[Auto-Delete] Purged ${printedFiles.length} file(s) for completed order ${job.order_id}`);
            } catch (delErr) {
                console.warn('[Auto-Delete Warning]', delErr.message);
            }
        }
        else if (status === 'FAILED' || status === 'OFFLINE') {
            orderStatus = status === 'OFFLINE' ? 'PRINTER_OFFLINE' : 'FAILED';
            db.prepare(`
        UPDATE print_jobs
        SET status = ?, error_message = ?, attempts = attempts + 1
        WHERE id = ?
      `).run(status, errorMessage, jobId);
        }
        else {
            db.prepare('UPDATE print_jobs SET status = ? WHERE id = ?').run(status, jobId);
        }
        // Update order status (and auto-initiate 2-min refund if a PAID job failed/offline)
        if (status === 'FAILED' || status === 'OFFLINE') {
            db.prepare(`
              UPDATE orders
              SET status = ?,
                  payment_status = CASE WHEN payment_status = 'PAID' THEN 'REFUND_PENDING' ELSE payment_status END,
                  refund_requested_at = CASE WHEN payment_status = 'PAID' AND refund_requested_at IS NULL THEN ? ELSE refund_requested_at END,
                  updated_at = ?
              WHERE id = ?
            `).run(orderStatus, now, now, job.order_id);
        } else {
            db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(orderStatus, now, job.order_id);
        }
        // Broadcast real-time event to tracking screen and admin
        broadcastOrderStatus(job.order_id, orderStatus, {
            jobId,
            status,
            errorMessage,
            completedAt: status === 'COMPLETED' ? now : undefined,
        });
        res.json({ success: true, jobId, status, orderStatus });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to update job status' });
    }
});
// Download file securely for agent
agentRouter.get('/download-file/:fileId', (req, res) => {
    try {
        const { fileId } = req.params;
        const file = db.prepare('SELECT * FROM order_files WHERE id = ?').get(fileId);
        if (!file) {
            res.status(404).json({ error: 'File not found' });
            return;
        }
        const filePath = file.processed_pdf_path || file.storage_path;
        if (!fs.existsSync(filePath)) {
            res.status(404).json({ error: 'Physical file no longer exists on disk' });
            return;
        }
        res.download(filePath, file.original_name);
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'File download failed' });
    }
});
// Sync detected Windows printers from Agent to Database
agentRouter.post('/sync-printers', (req, res) => {
    try {
        const { printers = [] } = req.body;
        const now = new Date().toISOString();
        const upsertStmt = db.prepare(`
      INSERT INTO printers (id, name, display_name, is_default, is_color, supported_sizes, status, driver_name, port_name, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        display_name = excluded.display_name,
        is_default = printers.is_default,
        status = excluded.status,
        driver_name = excluded.driver_name,
        port_name = excluded.port_name,
        last_seen = excluded.last_seen
    `);
        for (const p of printers) {
            const id = 'prn_' + Buffer.from(p.name).toString('hex').slice(0, 16);
            upsertStmt.run(id, p.name, p.displayName || p.name, p.isDefault ? 1 : 0, p.isColor ? 1 : 0, JSON.stringify(p.supportedSizes || ['A4', 'Letter']), p.status || 'ONLINE', p.driverName || '', p.portName || '', now);
        }
        res.json({ success: true, count: printers.length });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to sync printers' });
    }
});
