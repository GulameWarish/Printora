import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { queryOne, queryAll, execute } from '../db/query.js';
import { requireAdmin } from '../middleware/auth.js';
import { triggerPaidPrintJob, broadcastOrderStatus, triggerThermalSlipOnly } from '../services/printQueue.js';
export const adminRouter = Router();
const CASH_RECEIPTS_DIR = path.resolve(process.cwd(), 'cash_receipts');
if (!fs.existsSync(CASH_RECEIPTS_DIR)) {
    fs.mkdirSync(CASH_RECEIPTS_DIR, { recursive: true });
}
const receiptStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, CASH_RECEIPTS_DIR);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `cash_${Date.now()}_${uuidv4()}${ext}`);
    },
});
const receiptUpload = multer({
    storage: receiptStorage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});
// All admin routes require admin authentication
adminRouter.use(requireAdmin);
// List orders with filters
adminRouter.get('/orders', async (req, res) => {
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
            query += ` AND (o.id LIKE ? OR o.token_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }
        query += ` ORDER BY o.created_at DESC LIMIT ? OFFSET ?`;
        params.push(parseInt(limit, 10), parseInt(offset, 10));
        const orders = await queryAll(query, params);
        const totalCount = await queryOne('SELECT COUNT(*) as count FROM orders');
        res.json({
            orders,
            totalCount: Number(totalCount?.count || 0),
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to list orders' });
    }
});
// Confirm Cash Payment by Shop Operator/Admin (with optional webcam/receipt photo)
adminRouter.post('/orders/:orderId/confirm-cash', receiptUpload.single('receiptPhoto'), async (req, res) => {
    try {
        const { orderId } = req.params;
        const { receivedAmount = '0', notes = '' } = req.body;
        const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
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
        await execute(`
      INSERT INTO cash_payments (
        id, order_id, expected_amount, received_amount, change_returned,
        photo_path, ocr_notes, confirmed_by_user_id, confirmed_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [cashPaymentId, orderId, expected, received, change, photoPath, notes, req.user?.id || 'admin', username, now]);
        // Update order status to PAID
        await execute(`
      UPDATE orders
      SET payment_status = 'PAID', status = 'PAID', payment_confirmed_at = ?,
          payment_confirmed_by = ?, payment_ref = ?, updated_at = ?
      WHERE id = ?
    `, [now, `OPERATOR:${username}`, cashPaymentId, now, orderId]);
        // Audit log
        await execute(`
      INSERT INTO audit_logs (id, action, details, order_id, ip_address, user_id, created_at)
      VALUES (?, 'CASH_PAYMENT_CONFIRMED', ?, ?, '127.0.0.1', ?, ?)
    `, ['log_' + Date.now(), `Operator ${username} confirmed ₹${received} cash (change: ₹${change}) for order ${orderId}`, orderId, username, now]);
        // CRUCIAL: Release print job to printer!
        const printResult = await triggerPaidPrintJob(orderId);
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
// Confirm UPI Payment & Trigger Print
adminRouter.post('/orders/:orderId/confirm-upi', async (req, res) => {
    try {
        const { orderId } = req.params;
        const { utr = '' } = req.body;
        const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) {
            res.status(404).json({ error: 'Order not found' });
            return;
        }
        if (order.payment_status === 'PAID') {
            res.json({ success: true, message: 'Order is already marked as paid.', orderId });
            return;
        }
        const now = new Date().toISOString();
        const username = req.user?.username || 'admin';
        const ref = utr ? String(utr).trim() : (order.payment_ref || `UPI_${Date.now()}`);
        await execute(`
      UPDATE orders
      SET payment_method = 'UPI', payment_status = 'PAID', status = 'PAID',
          payment_confirmed_at = ?, payment_confirmed_by = ?, payment_ref = ?, updated_at = ?
      WHERE id = ?
    `, [now, `OPERATOR:${username}`, ref, now, orderId]);
        await execute(`
      INSERT INTO audit_logs (id, action, details, order_id, ip_address, user_id, created_at)
      VALUES (?, 'UPI_PAYMENT_CONFIRMED', ?, ?, '127.0.0.1', ?, ?)
    `, ['log_' + Date.now(), `Operator ${username} verified UPI payment ₹${order.total_amount} (Ref: ${ref}) for order ${orderId}`, orderId, username, now]);
        const printResult = await triggerPaidPrintJob(orderId);
        res.json({
            success: true,
            orderId,
            status: 'PAID',
            printJob: printResult,
            message: 'UPI payment verified! Print job released to printer.',
        });
    }
    catch (err) {
        console.error('[Confirm UPI Error]', err);
        res.status(500).json({ error: err.message || 'Failed to confirm UPI payment' });
    }
});
// Mark Order as Collected by Customer/Friend (with optional 4-digit PIN verification)
adminRouter.post('/orders/:orderId/mark-collected', async (req, res) => {
    try {
        const { orderId } = req.params;
        const { pin } = req.body;
        const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) {
            res.status(404).json({ error: 'Order not found' });
            return;
        }
        if (pin && order.pickup_pin && String(pin).trim() !== String(order.pickup_pin).trim()) {
            res.status(400).json({ error: `Wrong Pickup PIN! Expected PIN for Token ${order.token_number || orderId} did not match.` });
            return;
        }
        const now = new Date().toISOString();
        await execute("UPDATE orders SET status = 'COLLECTED', collected_at = ?, updated_at = ? WHERE id = ?", [now, now, orderId]);
        broadcastOrderStatus(orderId, 'COLLECTED', {
            collectedAt: now,
            message: 'Documents collected from counter!',
        });
        res.json({ success: true, status: 'COLLECTED', message: 'Order marked as Collected!' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to mark order as collected' });
    }
});
// Mark Refund Completed (within 2-minute refund guarantee)
adminRouter.post('/orders/:orderId/mark-refunded', async (req, res) => {
    try {
        const { orderId } = req.params;
        const now = new Date().toISOString();
        await execute(`
          UPDATE orders
          SET payment_status = 'REFUNDED', status = 'CANCELLED', refunded_at = ?, updated_at = ?
          WHERE id = ?
        `, [now, now, orderId]);
        broadcastOrderStatus(orderId, 'CANCELLED', {
            paymentStatus: 'REFUNDED',
            refundedAt: now,
            message: 'Refund has been sent to your UPI ID!',
        });
        res.json({ success: true, message: 'Order marked as Refunded!' });
    } catch (err) {
        res.status(500).json({ error: err.message || 'Failed to mark refunded' });
    }
});

// Cancel Order
adminRouter.post('/orders/:orderId/cancel', async (req, res) => {
    try {
        const { orderId } = req.params;
        const now = new Date().toISOString();
        await execute("UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?", [now, orderId]);
        broadcastOrderStatus(orderId, 'CANCELLED', { message: 'Order was cancelled by cyber café admin.' });
        res.json({ success: true, message: 'Order cancelled' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to cancel order' });
    }
});
// Reprint Order
adminRouter.post('/orders/:orderId/reprint', async (req, res) => {
    try {
        const { orderId } = req.params;
        const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) {
            res.status(404).json({ error: 'Order not found' });
            return;
        }
        if (order.payment_status !== 'PAID') {
            res.status(400).json({ error: 'Cannot reprint unpaid order' });
            return;
        }
        // Remove any previous print job record to allow fresh dispatch
        await execute('DELETE FROM print_jobs WHERE order_id = ?', [orderId]);
        const printResult = await triggerPaidPrintJob(orderId);
        res.json({ success: true, message: 'Print job re-queued', printJob: printResult });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to reprint order' });
    }
});
// Print 2-inch Thermal Token Slip manually
adminRouter.post('/orders/:orderId/print-slip', async (req, res) => {
    try {
        const { orderId } = req.params;
        const result = await triggerThermalSlipOnly(orderId);
        if (!result.success) {
            res.status(404).json({ error: result.message });
            return;
        }
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to print token slip' });
    }
});
// Configure Thermal Token Slip Printer
adminRouter.post('/settings/thermal-printer', async (req, res) => {
    try {
        const { thermalPrinterName, enableThermalSlip } = req.body;
        await execute('UPDATE shops SET thermal_printer_name = ?, enable_thermal_slip = ?', [thermalPrinterName || null, enableThermalSlip ? 1 : 0]);
        res.json({
            success: true,
            thermalPrinterName: thermalPrinterName || null,
            enableThermalSlip: Boolean(enableThermalSlip),
            message: enableThermalSlip
                ? `Thermal token slips enabled on "${thermalPrinterName}"`
                : 'Thermal token slip printing disabled',
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to update thermal printer settings' });
    }
});
// Get Settings & Shop Info
adminRouter.get('/settings', async (req, res) => {
    try {
        const pricing = await queryOne('SELECT * FROM price_settings LIMIT 1');
        const shop = await queryOne('SELECT * FROM shops LIMIT 1');
        res.json({ pricing, shop });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to get settings' });
    }
});
// Update Pricing Settings
adminRouter.put('/settings/pricing', async (req, res) => {
    try {
        const { a4_bw_price, a4_color_price, a3_bw_price, a3_color_price, letter_bw_price, letter_color_price, legal_bw_price, legal_color_price, duplex_price_per_side, service_charge, minimum_order_amount, file_retention_hours, auto_delete_on_complete, } = req.body;
        const now = new Date().toISOString();
        await execute(`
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
    `, [Number(a4_bw_price), Number(a4_color_price), Number(a3_bw_price), Number(a3_color_price), Number(letter_bw_price), Number(letter_color_price), Number(legal_bw_price), Number(legal_color_price), Number(duplex_price_per_side), Number(service_charge), Number(minimum_order_amount), Number(file_retention_hours), auto_delete_on_complete ? 1 : 0, now]);
        res.json({ success: true, message: 'Pricing settings updated successfully' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to update pricing settings' });
    }
});
// Update Shop Info
adminRouter.put('/settings/shop', async (req, res) => {
    try {
        const { name, tagline, address, phone, upi_id, upi_name } = req.body;
        await execute(`
      UPDATE shops
      SET name = ?, tagline = ?, address = ?, phone = ?, upi_id = ?, upi_name = ?
    `, [name, tagline, address, phone, upi_id, upi_name]);
        res.json({ success: true, message: 'Shop details updated successfully' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to update shop details' });
    }
});
// Reports & Analytics
adminRouter.get('/reports', async (req, res) => {
    try {
        const { period = 'today', startDate, endDate } = req.query;
        const now = new Date();
        let startIso = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        let endIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
        if (period === 'week') {
            startIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        }
        else if (period === 'month') {
            startIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        }
        else if (period === 'custom' && startDate && endDate) {
            startIso = `${startDate}T00:00:00.000Z`;
            endIso = `${endDate}T23:59:59.999Z`;
        }
        // Totals
        const rawStats = await queryOne(`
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
      WHERE created_at >= ? AND created_at <= ?
    `, [startIso, endIso]);
        const stats = rawStats ? {
            total_orders: Number(rawStats.total_orders || 0),
            total_sales: Number(rawStats.total_sales || 0),
            cash_sales: Number(rawStats.cash_sales || 0),
            online_sales: Number(rawStats.online_sales || 0),
            total_pages_printed: Number(rawStats.total_pages_printed || 0),
            total_sheets_printed: Number(rawStats.total_sheets_printed || 0),
            completed_orders: Number(rawStats.completed_orders || 0),
            failed_orders: Number(rawStats.failed_orders || 0),
            cancelled_orders: Number(rawStats.cancelled_orders || 0),
        } : {};
        // Daily breakdown for charts
        const rawBreakdown = await queryAll(`
      SELECT
        SUBSTRING(created_at, 1, 10) as day,
        COUNT(*) as orders_count,
        COALESCE(SUM(CASE WHEN payment_status = 'PAID' THEN total_amount ELSE 0 END), 0) as daily_revenue
      FROM orders
      WHERE created_at >= ? AND created_at <= ?
      GROUP BY SUBSTRING(created_at, 1, 10)
      ORDER BY day ASC
    `, [startIso, endIso]);
        const dailyBreakdown = rawBreakdown.map(row => ({
            day: row.day,
            orders_count: Number(row.orders_count || 0),
            daily_revenue: Number(row.daily_revenue || 0),
        }));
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
adminRouter.get('/reports/csv', async (req, res) => {
    try {
        const orders = await queryAll(`
      SELECT id, customer_name, customer_phone, status, payment_method,
             payment_status, total_pages, total_sheets, total_amount, created_at
      FROM orders
      ORDER BY created_at DESC
    `);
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
