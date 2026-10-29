"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminRouter = void 0;
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const uuid_1 = require("uuid");
const index_js_1 = require("../db/index.js");
const auth_js_1 = require("../middleware/auth.js");
const printQueue_js_1 = require("../services/printQueue.js");
exports.adminRouter = (0, express_1.Router)();
const CASH_RECEIPTS_DIR = path_1.default.resolve(process.cwd(), 'cash_receipts');
if (!fs_1.default.existsSync(CASH_RECEIPTS_DIR)) {
    fs_1.default.mkdirSync(CASH_RECEIPTS_DIR, { recursive: true });
}
const receiptStorage = multer_1.default.diskStorage({
    destination: (req, file, cb) => {
        cb(null, CASH_RECEIPTS_DIR);
    },
    filename: (req, file, cb) => {
        const ext = path_1.default.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `cash_${Date.now()}_${(0, uuid_1.v4)()}${ext}`);
    },
});
const receiptUpload = (0, multer_1.default)({
    storage: receiptStorage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});
// All admin routes require admin authentication
exports.adminRouter.use(auth_js_1.requireAdmin);
// List orders with filters
exports.adminRouter.get('/orders', (req, res) => {
    try {
        const { status, paymentMethod, search, limit = '100', offset = '0' } = req.query;
        let query = `
      SELECT o.*,
             (SELECT COUNT(*) FROM order_files WHERE order_id = o.id) as file_count,
             (SELECT status FROM print_jobs WHERE order_id = o.id LIMIT 1) as print_job_status
      FROM orders o
      WHERE 1=1
    `;
        const params = [];
        if (status && status !== 'ALL') {
            query += ` AND o.status = ?`;
            params.push(status);
        }
        if (paymentMethod && paymentMethod !== 'ALL') {
            query += ` AND o.payment_method = ?`;
            params.push(paymentMethod);
        }
        if (search) {
            query += ` AND (o.id LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        query += ` ORDER BY o.created_at DESC LIMIT ? OFFSET ?`;
        params.push(parseInt(limit, 10), parseInt(offset, 10));
        const orders = index_js_1.db.prepare(query).all(...params);
        const totalCount = index_js_1.db.prepare('SELECT COUNT(*) as count FROM orders').get();
        res.json({
            orders,
            totalCount: totalCount.count,
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to list orders' });
    }
});
// Confirm Cash Payment by Shop Operator/Admin (with optional webcam/receipt photo)
exports.adminRouter.post('/orders/:orderId/confirm-cash', receiptUpload.single('receiptPhoto'), async (req, res) => {
    try {
        const { orderId } = req.params;
        const { receivedAmount = '0', notes = '' } = req.body;
        const order = index_js_1.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
        if (!order) {
            res.status(404).json({ error: 'Order not found' });
            return;
        }
        if (order.payment_status === 'PAID') {
            res.status(400).json({ error: 'Order is already marked as PAID.' });
            return;
        }
        const expected = Number(order.total_amount);
        const received = Number(receivedAmount) || expected;
        const change = Math.max(0, received - expected);
        const photoPath = req.file ? req.file.path : null;
        const now = new Date().toISOString();
        const username = req.user?.username || 'admin';
        // Insert Cash Payment record
        const cashPaymentId = 'cash_' + Date.now();
        index_js_1.db.prepare(`
      INSERT INTO cash_payments (
        id, order_id, expected_amount, received_amount, change_returned,
        photo_path, ocr_notes, confirmed_by_user_id, confirmed_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(cashPaymentId, orderId, expected, received, change, photoPath, notes, req.user?.id || 'admin', username, now);
        // Update order status to PAID
        index_js_1.db.prepare(`
      UPDATE orders
      SET payment_status = 'PAID', status = 'PAID', payment_confirmed_at = ?,
          payment_confirmed_by = ?, payment_ref = ?, updated_at = ?
      WHERE id = ?
    `).run(now, `OPERATOR:${username}`, cashPaymentId, now, orderId);
        // Audit log
        index_js_1.db.prepare(`
      INSERT INTO audit_logs (id, action, details, order_id, ip_address, user_id, created_at)
      VALUES (?, 'CASH_PAYMENT_CONFIRMED', ?, ?, '127.0.0.1', ?, ?)
    `).run('log_' + Date.now(), `Operator ${username} confirmed ₹${received} cash (change: ₹${change}) for order ${orderId}`, orderId, username, now);
        // CRUCIAL: Release print job to printer!
        const printResult = await (0, printQueue_js_1.triggerPaidPrintJob)(orderId);
        res.json({
            success: true,
            orderId,
            status: 'PAID',
            expected,
            received,
            change,
            printJob: printResult,
            message: 'Cash payment confirmed! Print job released to printer.',
        });
    }
    catch (err) {
        console.error('[Confirm Cash Error]', err);
        res.status(500).json({ error: err.message || 'Failed to confirm cash payment' });
    }
});
// Cancel Order
exports.adminRouter.post('/orders/:orderId/cancel', (req, res) => {
    try {
        const { orderId } = req.params;
        const now = new Date().toISOString();
        index_js_1.db.prepare("UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?").run(now, orderId);
        (0, printQueue_js_1.broadcastOrderStatus)(orderId, 'CANCELLED', { message: 'Order was cancelled by cyber café admin.' });
        res.json({ success: true, message: 'Order cancelled' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to cancel order' });
    }
});
// Reprint Order
exports.adminRouter.post('/orders/:orderId/reprint', async (req, res) => {
    try {
        const { orderId } = req.params;
        const order = index_js_1.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
        if (!order) {
            res.status(404).json({ error: 'Order not found' });
            return;
        }
        if (order.payment_status !== 'PAID') {
            res.status(400).json({ error: 'Cannot reprint unpaid order' });
            return;
        }
        // Remove any previous print job record to allow fresh dispatch
        index_js_1.db.prepare('DELETE FROM print_jobs WHERE order_id = ?').run(orderId);
        const printResult = await (0, printQueue_js_1.triggerPaidPrintJob)(orderId);
        res.json({ success: true, message: 'Print job re-queued', printJob: printResult });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to reprint order' });
    }
});
// Get Settings & Shop Info
exports.adminRouter.get('/settings', (req, res) => {
    try {
        const pricing = index_js_1.db.prepare('SELECT * FROM price_settings LIMIT 1').get();
        const shop = index_js_1.db.prepare('SELECT * FROM shops LIMIT 1').get();
        res.json({ pricing, shop });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to get settings' });
    }
});
// Update Pricing Settings
exports.adminRouter.put('/settings/pricing', (req, res) => {
    try {
        const { a4_bw_price, a4_color_price, a3_bw_price, a3_color_price, letter_bw_price, letter_color_price, legal_bw_price, legal_color_price, duplex_price_per_side, service_charge, minimum_order_amount, file_retention_hours, auto_delete_on_complete, } = req.body;
        const now = new Date().toISOString();
        index_js_1.db.prepare(`
      UPDATE price_settings
      SET a4_bw_price = ?,
          a4_color_price = ?,
          a3_bw_price = ?,
          a3_color_price = ?,
          letter_bw_price = ?,
          letter_color_price = ?,
          legal_bw_price = ?,
          legal_color_price = ?,
          duplex_price_per_side = ?,
          service_charge = ?,
          minimum_order_amount = ?,
          file_retention_hours = ?,
          auto_delete_on_complete = ?,
          updated_at = ?
    `).run(Number(a4_bw_price), Number(a4_color_price), Number(a3_bw_price), Number(a3_color_price), Number(letter_bw_price), Number(letter_color_price), Number(legal_bw_price), Number(legal_color_price), Number(duplex_price_per_side), Number(service_charge), Number(minimum_order_amount), Number(file_retention_hours), auto_delete_on_complete ? 1 : 0, now);
        res.json({ success: true, message: 'Pricing settings updated successfully' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to update pricing settings' });
    }
});
// Update Shop Info
exports.adminRouter.put('/settings/shop', (req, res) => {
    try {
        const { name, tagline, address, phone, upi_id, upi_name } = req.body;
        index_js_1.db.prepare(`
      UPDATE shops
      SET name = ?, tagline = ?, address = ?, phone = ?, upi_id = ?, upi_name = ?
    `).run(name, tagline, address, phone, upi_id, upi_name);
        res.json({ success: true, message: 'Shop details updated successfully' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to update shop details' });
    }
});
// Reports & Analytics
exports.adminRouter.get('/reports', (req, res) => {
    try {
        const { period = 'today', startDate, endDate } = req.query;
        let timeFilter = "date(created_at, 'localtime') = date('now', 'localtime')";
        if (period === 'week') {
            timeFilter = "created_at >= datetime('now', '-7 days')";
        }
        else if (period === 'month') {
            timeFilter = "created_at >= datetime('now', '-30 days')";
        }
        else if (period === 'custom' && startDate && endDate) {
            timeFilter = `created_at BETWEEN '${startDate} 00:00:00' AND '${endDate} 23:59:59'`;
        }
        // Totals
        const stats = index_js_1.db.prepare(`
      SELECT
        COUNT(*) as total_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN total_amount ELSE 0 END), 0) as total_sales,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND payment_method = 'CASH' THEN total_amount ELSE 0 END), 0) as cash_sales,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND payment_method != 'CASH' THEN total_amount ELSE 0 END), 0) as online_sales,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN total_pages ELSE 0 END), 0) as total_pages_printed,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN total_sheets ELSE 0 END), 0) as total_sheets_printed,
        COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) as completed_orders,
        COUNT(CASE WHEN status = 'FAILED' THEN 1 END) as failed_orders,
        COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) as cancelled_orders
      FROM orders
      WHERE ${timeFilter}
    `).get();
        // Daily breakdown for charts
        const dailyBreakdown = index_js_1.db.prepare(`
      SELECT
        date(created_at, 'localtime') as day,
        COUNT(*) as orders_count,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN total_amount ELSE 0 END), 0) as daily_revenue
      FROM orders
      WHERE ${timeFilter}
      GROUP BY date(created_at, 'localtime')
      ORDER BY day ASC
    `).all();
        res.json({
            period,
            stats,
            dailyBreakdown,
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to generate report' });
    }
});
// CSV Export
exports.adminRouter.get('/reports/csv', (req, res) => {
    try {
        const orders = index_js_1.db.prepare(`
      SELECT id, customer_name, customer_phone, status, payment_method,
             payment_status, total_pages, total_sheets, total_amount, created_at
      FROM orders
      ORDER BY created_at DESC
    `).all();
        let csv = 'Order ID,Customer Name,Phone,Status,Payment Method,Payment Status,Pages,Sheets,Amount (INR),Date\n';
        for (const o of orders) {
            csv += `"${o.id}","${o.customer_name || ''}","${o.customer_phone || ''}","${o.status}","${o.payment_method}","${o.payment_status}",${o.total_pages},${o.total_sheets},${o.total_amount},"${o.created_at}"\n`;
        }
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="cyberprint_sales_report.csv"');
        res.send(csv);
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to export CSV' });
    }
});
