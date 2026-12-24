import fs from 'fs';
import cron from 'node-cron';
import { queryOne, queryAll, execute } from '../db/query.js';
export async function runFileCleanup() {
    try {
        const settings = await queryOne('SELECT file_retention_hours, auto_delete_on_complete FROM price_settings LIMIT 1');
        const retentionHours = settings?.file_retention_hours ?? 24;
        const autoDeleteOnComplete = settings?.auto_delete_on_complete ?? 0;
        const cutoffTime = new Date(Date.now() - retentionHours * 60 * 60 * 1000).toISOString();
        let query = `
      SELECT o.id as order_id, o.status, of.id as file_id, of.storage_path, of.processed_pdf_path
      FROM orders o
      JOIN order_files of ON o.id = of.order_id
      WHERE (o.created_at < ? AND o.status IN ('COMPLETED', 'CANCELLED', 'FAILED'))
    `;
        if (autoDeleteOnComplete === 1) {
            query += ` OR (o.status = 'COMPLETED')`;
        }
        const filesToClean = await queryAll(query, [cutoffTime]);
        let deletedFiles = 0;
        const cleanedOrders = new Set();
        for (const record of filesToClean) {
            if (record.storage_path && fs.existsSync(record.storage_path)) {
                try {
                    fs.unlinkSync(record.storage_path);
                    deletedFiles++;
                }
                catch (err) {
                    console.error(`Failed to unlink storage_path: ${record.storage_path}`, err);
                }
            }
            if (record.processed_pdf_path && fs.existsSync(record.processed_pdf_path)) {
                try {
                    fs.unlinkSync(record.processed_pdf_path);
                    deletedFiles++;
                }
                catch (err) {
                    console.error(`Failed to unlink processed_pdf_path: ${record.processed_pdf_path}`, err);
                }
            }
            cleanedOrders.add(record.order_id);
        }
        if (deletedFiles > 0) {
            console.log(`[Retention Cleaner] Deleted ${deletedFiles} expired customer files across ${cleanedOrders.size} orders.`);
            await execute(`
        INSERT INTO audit_logs (id, action, details, order_id, ip_address, user_id, created_at)
        VALUES (?, 'FILE_RETENTION_CLEANUP', ?, NULL, '127.0.0.1', 'SYSTEM', ?)
      `, ['log_' + Date.now(), `Cleaned ${deletedFiles} files older than ${retentionHours} hours.`, new Date().toISOString()]);
        }
        return { deletedFiles, ordersCleaned: cleanedOrders.size };
    }
    catch (err) {
        console.error('[Retention Cleaner Error]', err);
        return { deletedFiles: 0, ordersCleaned: 0 };
    }
}
export function startRetentionCron() {
    // Run every 30 minutes
    cron.schedule('*/30 * * * *', () => {
        console.log('[Retention Cleaner] Running scheduled check for expired documents...');
        runFileCleanup();
    });
    console.log('[Retention Cleaner] Scheduled file retention worker active.');
}
