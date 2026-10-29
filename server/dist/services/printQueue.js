"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setSocketIOInstance = setSocketIOInstance;
exports.broadcastOrderStatus = broadcastOrderStatus;
exports.broadcastAgentJob = broadcastAgentJob;
exports.triggerPaidPrintJob = triggerPaidPrintJob;
const index_js_1 = require("../db/index.js");
const pdfAnalyzer_js_1 = require("./pdfAnalyzer.js");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
let ioInstance = null;
function setSocketIOInstance(io) {
    ioInstance = io;
}
function broadcastOrderStatus(orderId, status, payload = {}) {
    if (ioInstance) {
        ioInstance.to(`order:${orderId}`).emit('order:status_changed', { orderId, status, ...payload });
        ioInstance.to('admin_room').emit('admin:order_updated', { orderId, status, ...payload });
    }
}
function broadcastAgentJob(job) {
    if (ioInstance) {
        ioInstance.to('print_agents').emit('print_job:new', job);
        console.log(`[PrintQueue] Broadcasted job ${job.id} to print_agents room`);
    }
}
/**
 * Triggers the printing workflow ONLY AFTER payment is confirmed!
 * Idempotent: safe against double triggers.
 */
async function triggerPaidPrintJob(orderId) {
    // 1. Check order status and payment confirmation
    const order = index_js_1.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) {
        return { success: false, message: 'Order not found' };
    }
    if (order.payment_status !== 'PAID') {
        return {
            success: false,
            message: `CRITICAL: Cannot print order ${orderId}. Payment status is "${order.payment_status}". Must be "PAID".`
        };
    }
    // 2. Prevent duplicate print jobs (Idempotency)
    const existingJob = index_js_1.db.prepare('SELECT id, status FROM print_jobs WHERE order_id = ?').get(orderId);
    if (existingJob) {
        console.log(`[PrintQueue] Job already created for order ${orderId}: ${existingJob.id} (${existingJob.status})`);
        return { success: true, jobId: existingJob.id, message: 'Job already queued/printed' };
    }
    // 3. Select default or target printer
    const defaultPrinter = index_js_1.db.prepare('SELECT * FROM printers WHERE is_default = 1 LIMIT 1').get()
        || index_js_1.db.prepare('SELECT * FROM printers LIMIT 1').get();
    const printerName = defaultPrinter ? defaultPrinter.name : 'Microsoft Print to PDF';
    const printerId = defaultPrinter ? defaultPrinter.id : null;
    // 4. Process and prepare files (slice exact pages)
    const files = index_js_1.db.prepare('SELECT * FROM order_files WHERE order_id = ?').all(orderId);
    const processedFiles = [];
    for (const file of files) {
        let finalPrintPath = file.storage_path;
        try {
            const ext = path_1.default.extname(file.storage_path).toLowerCase();
            const processedDir = path_1.default.resolve(process.cwd(), 'uploads', 'processed');
            if (!fs_1.default.existsSync(processedDir)) {
                fs_1.default.mkdirSync(processedDir, { recursive: true });
            }
            if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
                // Convert image to printable PDF
                const targetPdf = path_1.default.join(processedDir, `img_${file.id}.pdf`);
                await (0, pdfAnalyzer_js_1.convertImageToPdf)(file.storage_path, targetPdf, file.paper_size || 'A4');
                finalPrintPath = targetPdf;
            }
            else if (ext === '.pdf') {
                // If custom page range selected, slice the exact pages!
                const resolvedPages = JSON.parse(file.resolved_page_numbers || '[]');
                if (resolvedPages.length > 0 && resolvedPages.length < file.page_count) {
                    const slicedPdf = path_1.default.join(processedDir, `sliced_${file.id}.pdf`);
                    await (0, pdfAnalyzer_js_1.slicePdfFile)(file.storage_path, slicedPdf, resolvedPages);
                    finalPrintPath = slicedPdf;
                }
            }
            // Update file record with processed path
            index_js_1.db.prepare('UPDATE order_files SET processed_pdf_path = ? WHERE id = ?').run(finalPrintPath, file.id);
            processedFiles.push({
                fileId: file.id,
                originalName: file.original_name,
                filePath: finalPrintPath,
                copies: file.copies,
                colorMode: file.color_mode,
                paperSize: file.paper_size,
                sideMode: file.side_mode,
                orientation: file.orientation
            });
        }
        catch (err) {
            console.error(`[PrintQueue] Error processing file ${file.id}:`, err);
        }
    }
    // 5. Create print job in database
    const jobId = 'job_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const now = new Date().toISOString();
    index_js_1.db.prepare(`
    INSERT INTO print_jobs (id, order_id, printer_id, printer_name, status, attempts, error_message, dispatched_at, created_at)
    VALUES (?, ?, ?, ?, 'QUEUED', 0, NULL, ?, ?)
  `).run(jobId, orderId, printerId, printerName, now, now);
    // Update order status to SENDING_TO_PRINTER
    index_js_1.db.prepare("UPDATE orders SET status = 'SENDING_TO_PRINTER', updated_at = ? WHERE id = ?").run(now, orderId);
    broadcastOrderStatus(orderId, 'SENDING_TO_PRINTER', {
        jobId,
        printerName,
        message: 'Print job dispatched to shop laptop print agent'
    });
    // 6. Broadcast to print agents
    const jobPayload = {
        id: jobId,
        orderId,
        printerName,
        files: processedFiles,
        totalCopies: order.total_copies,
        createdAt: now
    };
    broadcastAgentJob(jobPayload);
    return { success: true, jobId, message: 'Print job queued and sent to shop laptop printer' };
}
