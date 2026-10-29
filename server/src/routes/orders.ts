import { Router } from 'express';
import { db } from '../db/index.js';
import { parseAndValidatePageRange } from '../services/pdfAnalyzer.js';
import { calculateOrderPrice, getCurrentPriceSettings } from '../services/priceCalculator.js';
import { generateUpiPayment } from '../services/upiService.js';
import { triggerPaidPrintJob, broadcastOrderStatus } from '../services/printQueue.js';
import { v4 as uuidv4 } from 'uuid';

export const ordersRouter = Router();

// Create new print order
ordersRouter.post('/', async (req, res) => {
  try {
    const {
      sessionId,
      shopId = 'shop_cyberprint_main',
      customerName = 'Guest Customer',
      customerPhone = '',
      paymentMethod = 'UPI',
      files = [],
      notes = '',
    } = req.body;

    if (!files || !Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: 'At least one file must be selected for printing.' });
      return;
    }

    const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(shopId) as any
      || db.prepare('SELECT * FROM shops LIMIT 1').get() as any;

    if (!shop) {
      res.status(404).json({ error: 'Shop not found' });
      return;
    }

    // Prepare files and resolve page counts
    const fileConfigsForPricing: any[] = [];
    const preparedFiles: any[] = [];

    for (const f of files) {
      const pageCount = Math.max(1, f.pageCount || 1);
      const copies = Math.max(1, parseInt(f.copies || '1', 10));
      const colorMode: 'BW' | 'COLOR' = f.colorMode === 'COLOR' ? 'COLOR' : 'BW';
      const paperSize: 'A4' | 'A3' | 'LETTER' | 'LEGAL' = ['A4', 'A3', 'LETTER', 'LEGAL'].includes(f.paperSize) ? f.paperSize : 'A4';
      const sideMode: 'SINGLE' | 'DOUBLE' = f.sideMode === 'DOUBLE' ? 'DOUBLE' : 'SINGLE';
      const orientation: 'PORTRAIT' | 'LANDSCAPE' | 'AUTO' = f.orientation || 'AUTO';
      const fitMode: 'FIT' | 'ACTUAL' = f.fitMode || 'FIT';
      const pageSelectionType: 'ALL' | 'CUSTOM' = f.pageSelectionType === 'CUSTOM' ? 'CUSTOM' : 'ALL';

      let resolvedPages: number[] = [];
      try {
        resolvedPages = parseAndValidatePageRange(
          pageSelectionType === 'CUSTOM' ? f.selectedPages : 'all',
          pageCount
        );
      } catch (rangeErr: any) {
        res.status(400).json({ error: `File "${f.originalName}": ${rangeErr.message}` });
        return;
      }

      fileConfigsForPricing.push({
        resolvedPageCount: resolvedPages.length,
        copies,
        colorMode,
        paperSize,
        sideMode,
      });

      preparedFiles.push({
        ...f,
        copies,
        colorMode,
        paperSize,
        sideMode,
        orientation,
        fitMode,
        pageSelectionType,
        pageCount,
        selectedPages: pageSelectionType === 'CUSTOM' ? f.selectedPages : 'all',
        resolvedPages,
      });
    }

    // Calculate exact pricing
    const priceResult = calculateOrderPrice(fileConfigsForPricing);

    // Generate unique order ID (e.g. CP-94821)
    const orderId = 'CP-' + Math.floor(100000 + Math.random() * 900000);
    const now = new Date().toISOString();

    const initialStatus = paymentMethod === 'CASH' ? 'CASH_PENDING' : 'PENDING_PAYMENT';
    const initialPaymentStatus = paymentMethod === 'CASH' ? 'CASH_PENDING' : 'UNPAID';

    // Insert order in database transaction
    const insertTransaction = db.transaction(() => {
      db.prepare(`
        INSERT INTO orders (
          id, session_id, shop_id, customer_name, customer_phone,
          status, payment_method, payment_status, total_pages, total_sheets,
          total_copies, subtotal, service_charge, total_amount, notes,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderId,
        sessionId || uuidv4(),
        shop.id,
        customerName,
        customerPhone,
        initialStatus,
        paymentMethod,
        initialPaymentStatus,
        priceResult.totalPrintedPages,
        priceResult.totalSheets,
        files.reduce((acc: number, f: any) => acc + (f.copies || 1), 0),
        priceResult.subtotal,
        priceResult.serviceCharge,
        priceResult.totalAmount,
        notes,
        now,
        now
      );

      preparedFiles.forEach((pf, idx) => {
        const fileId = 'file_' + Date.now() + '_' + idx;
        const breakdown = priceResult.fileBreakdowns[idx];

        db.prepare(`
          INSERT INTO order_files (
            id, order_id, original_name, storage_path, file_size, mime_type,
            page_count, orientation_detected, page_selection_type, selected_pages,
            resolved_page_numbers, copies, color_mode, paper_size, side_mode,
            orientation, fit_mode, calculated_price, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          fileId,
          orderId,
          pf.originalName,
          pf.storagePath,
          pf.fileSize || 0,
          pf.mimeType || 'application/pdf',
          pf.pageCount,
          pf.orientation || 'portrait',
          pf.pageSelectionType,
          pf.selectedPages,
          JSON.stringify(pf.resolvedPages),
          pf.copies,
          pf.colorMode,
          pf.paperSize,
          pf.sideMode,
          pf.orientation,
          pf.fitMode,
          breakdown.fileTotal,
          now
        );
      });
    });

    insertTransaction();

    // Generate UPI payment details if UPI method
    let upiDetails = null;
    if (paymentMethod === 'UPI' || paymentMethod === 'ONLINE') {
      upiDetails = await generateUpiPayment(
        shop.upi_id,
        shop.upi_name || shop.name,
        priceResult.totalAmount,
        orderId
      );
    }

    // Broadcast update to Admin dashboard
    broadcastOrderStatus(orderId, initialStatus, {
      totalAmount: priceResult.totalAmount,
      customerName,
      paymentMethod,
    });

    res.status(201).json({
      success: true,
      orderId,
      status: initialStatus,
      paymentStatus: initialPaymentStatus,
      totalAmount: priceResult.totalAmount,
      priceResult,
      upiDetails,
      shop: {
        id: shop.id,
        name: shop.name,
        phone: shop.phone,
        address: shop.address,
      },
    });
  } catch (err: any) {
    console.error('[Create Order Error]', err);
    res.status(500).json({ error: err.message || 'Failed to create print order' });
  }
});

// Get order details & tracking status
ordersRouter.get('/:orderId', (req, res) => {
  try {
    const { orderId } = req.params;
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const files = db.prepare('SELECT * FROM order_files WHERE order_id = ?').all(orderId) as any[];
    const shop = db.prepare('SELECT id, name, phone, address, upi_id, upi_name FROM shops WHERE id = ?').get(order.shop_id) as any;
    const printJob = db.prepare('SELECT id, status, printer_name, error_message, dispatched_at, completed_at FROM print_jobs WHERE order_id = ?').get(orderId) as any;
    const cashPayment = db.prepare('SELECT * FROM cash_payments WHERE order_id = ?').get(orderId) as any;

    res.json({
      order,
      files: files.map(f => ({
        ...f,
        resolvedPageNumbers: JSON.parse(f.resolved_page_numbers || '[]'),
      })),
      shop,
      printJob,
      cashPayment,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to retrieve order' });
  }
});

// Customer selects Cash payment at counter
ordersRouter.post('/:orderId/select-cash', (req, res) => {
  try {
    const { orderId } = req.params;
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (order.payment_status === 'PAID') {
      res.status(400).json({ error: 'Order is already paid.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE orders
      SET payment_method = 'CASH', payment_status = 'CASH_PENDING', status = 'CASH_PENDING', updated_at = ?
      WHERE id = ?
    `).run(now, orderId);

    broadcastOrderStatus(orderId, 'CASH_PENDING', {
      totalAmount: order.total_amount,
      message: 'Customer opted for Cash at counter. Pending operator verification.',
    });

    res.json({
      success: true,
      orderId,
      status: 'CASH_PENDING',
      message: 'Please proceed to shop counter and pay cash.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to switch payment method' });
  }
});

// Simulate UPI / Online Payment Confirmation (for Cyber Café customer UI & testing)
ordersRouter.post('/:orderId/simulate-upi-payment', async (req, res) => {
  try {
    const { orderId } = req.params;
    const { utr = 'UPI' + Math.floor(100000000000 + Math.random() * 900000000000) } = req.body;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (order.payment_status === 'PAID') {
      res.json({ success: true, message: 'Order is already marked as paid.', orderId });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE orders
      SET payment_status = 'PAID', status = 'PAID', payment_ref = ?, payment_confirmed_at = ?,
          payment_confirmed_by = 'UPI_GATEWAY_SIMULATOR', updated_at = ?
      WHERE id = ?
    `).run(utr, now, now, orderId);

    // Audit log
    db.prepare(`
      INSERT INTO audit_logs (id, action, details, order_id, ip_address, user_id, created_at)
      VALUES (?, 'PAYMENT_VERIFIED_UPI', ?, ?, '127.0.0.1', 'GATEWAY', ?)
    `).run('log_' + Date.now(), `UPI payment confirmed with ref ${utr} amount ₹${order.total_amount}`, orderId, now);

    // CRUCIAL: Release print job ONLY AFTER PAYMENT CONFIRMED!
    const printResult = await triggerPaidPrintJob(orderId);

    res.json({
      success: true,
      orderId,
      status: 'PAID',
      printJob: printResult,
      message: 'Payment verified successfully. Printing has been triggered on shop laptop!',
    });
  } catch (err: any) {
    console.error('[Simulate Payment Error]', err);
    res.status(500).json({ error: err.message || 'Payment simulation failed' });
  }
});
