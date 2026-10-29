"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runFileCleanup = runFileCleanup;
exports.startRetentionCron = startRetentionCron;
const fs_1 = __importDefault(require("fs"));
const node_cron_1 = __importDefault(require("node-cron"));
const index_js_1 = require("../db/index.js");
function runFileCleanup() {
    try {
        const settings = index_js_1.db.prepare('SELECT file_retention_hours, auto_delete_on_complete FROM price_settings LIMIT 1').get();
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
        const filesToClean = index_js_1.db.prepare(query).all(cutoffTime);
        let deletedFiles = 0;
        const cleanedOrders = new Set();
        for (const record of filesToClean) {
            if (record.storage_path && fs_1.default.existsSync(record.storage_path)) {
                try {
                    fs_1.default.unlinkSync(record.storage_path);
                    deletedFiles++;
                }
                catch (err) {
                    console.error(`Failed to unlink storage_path: ${record.storage_path}`, err);
                }
            }
            if (record.processed_pdf_path && fs_1.default.existsSync(record.processed_pdf_path)) {
                try {
                    fs_1.default.unlinkSync(record.processed_pdf_path);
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
            index_js_1.db.prepare(`
        INSERT INTO audit_logs (id, action, details, order_id, ip_address, user_id, created_at)
        VALUES (?, 'FILE_RETENTION_CLEANUP', ?, NULL, '127.0.0.1', 'SYSTEM', ?)
      `).run('log_' + Date.now(), `Cleaned ${deletedFiles} files older than ${retentionHours} hours.`, new Date().toISOString());
        }
        return { deletedFiles, ordersCleaned: cleanedOrders.size };
    }
    catch (err) {
        console.error('[Retention Cleaner Error]', err);
        return { deletedFiles: 0, ordersCleaned: 0 };
    }
}
function startRetentionCron() {
    // Run every 30 minutes
    node_cron_1.default.schedule('*/30 * * * *', () => {
        console.log('[Retention Cleaner] Running scheduled check for expired documents...');
        runFileCleanup();
    });
    console.log('[Retention Cleaner] Scheduled file retention worker active.');
}
