import { queryOne, queryAll, execute } from '../db/query.js';
import { slicePdfFile, convertAnyFileToPdf, applyPdfSizingAndOrientation, generateThermalSlipPdf } from './pdfAnalyzer.js';
import path from 'path';
import fs from 'fs';
let ioInstance = null;
export function setSocketIOInstance(io) {
    ioInstance = io;
}
export function broadcastOrderStatus(orderId, status, payload = {}) {
    if (ioInstance) {
        ioInstance.to(`order:${orderId}`).emit('order:status_changed', { orderId, status, ...payload });
        ioInstance.to('admin_room').emit('admin:order_updated', { orderId, status, ...payload });
    }
}
export function broadcastAgentJob(job) {
    if (ioInstance) {
        ioInstance.to('print_agents').emit('print_job:new', job);
        console.log(`[PrintQueue] Broadcasted job ${job.id} to print_agents room`);
    }
}
/**
 * Triggers the printing workflow ONLY AFTER payment is confirmed!
 * Idempotent: safe against double triggers.
 */
export async function triggerPaidPrintJob(orderId) {
    // 1. Check order status and payment confirmation
    const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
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
    const existingJob = await queryOne('SELECT id, status FROM print_jobs WHERE order_id = ?', [orderId]);
    if (existingJob) {
        console.log(`[PrintQueue] Job already created for order ${orderId}: ${existingJob.id} (${existingJob.status})`);
        return { success: true, jobId: existingJob.id, message: 'Job already queued/printed' };
    }
    // 3. Select default or target printer
    const defaultPrinter = (await queryOne('SELECT * FROM printers WHERE is_default = 1 LIMIT 1'))
        || (await queryOne('SELECT * FROM printers LIMIT 1'));
    const printerName = defaultPrinter ? defaultPrinter.name : 'Microsoft Print to PDF';
    const printerId = defaultPrinter ? defaultPrinter.id : null;
    // 4. Process and prepare files (slice exact pages)
    const files = await queryAll('SELECT * FROM order_files WHERE order_id = ?', [orderId]);
    const processedFiles = [];
    for (const file of files) {
        let finalPrintPath = file.storage_path;
        try {
            const ext = path.extname(file.storage_path).toLowerCase();
            const processedDir = path.resolve(process.cwd(), 'uploads', 'processed');
            if (!fs.existsSync(processedDir)) {
                fs.mkdirSync(processedDir, { recursive: true });
            }
            if (ext === '.pdf') {
                // If custom page range selected, slice the exact pages!
                const resolvedPages = JSON.parse(file.resolved_page_numbers || '[]');
                if (resolvedPages.length > 0 && resolvedPages.length < file.page_count) {
                    const slicedPdf = path.join(processedDir, `sliced_${file.id}.pdf`);
                    await slicePdfFile(file.storage_path, slicedPdf, resolvedPages);
                    finalPrintPath = slicedPdf;
                }
                // Apply explicit sizing/orientation if requested (e.g., LANDSCAPE or A3/LETTER/LEGAL)
                if ((file.paper_size && file.paper_size !== 'A4') || file.orientation === 'LANDSCAPE') {
                    const sizedPdf = path.join(processedDir, `sized_${file.id}.pdf`);
                    await applyPdfSizingAndOrientation(finalPrintPath, sizedPdf, file.paper_size || 'A4', file.orientation || 'PORTRAIT', file.fit_mode || 'FIT');
                    finalPrintPath = sizedPdf;
                }
            }
            else {
                // Convert Image / DOCX / SVG / HTML / TXT / DXF to printable PDF with exact size & orientation
                const targetPdf = path.join(processedDir, `conv_${file.id}.pdf`);
                await convertAnyFileToPdf(file.storage_path, targetPdf, {
                    paperSize: file.paper_size || 'A4',
                    orientation: file.orientation || 'PORTRAIT',
                    fitMode: file.fit_mode || 'FIT',
                });
                finalPrintPath = targetPdf;
            }
            // Update file record with processed path (100% original content, zero stamp/extra page)
            await execute('UPDATE order_files SET processed_pdf_path = ? WHERE id = ?', [finalPrintPath, file.id]);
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
    await execute(`
    INSERT INTO print_jobs (id, order_id, printer_id, printer_name, status, attempts, error_message, dispatched_at, created_at)
    VALUES (?, ?, ?, ?, 'QUEUED', 0, NULL, ?, ?)
  `, [jobId, orderId, printerId, printerName, now, now]);
    // Update order status to SENDING_TO_PRINTER
    await execute("UPDATE orders SET status = 'SENDING_TO_PRINTER', updated_at = ? WHERE id = ?", [now, orderId]);
    broadcastOrderStatus(orderId, 'SENDING_TO_PRINTER', {
        jobId,
        printerName,
        message: 'Print job dispatched to shop laptop print agent'
    });
    // 5b. Check if Mini Thermal Token Slip Printer is enabled for this shop
    const shop = await queryOne('SELECT name, thermal_printer_name, enable_thermal_slip FROM shops WHERE id = ?', [order.shop_id]);
    let thermalSlip = null;
    if (shop?.enable_thermal_slip === 1 && shop?.thermal_printer_name) {
        try {
            const processedDir = path.resolve(process.cwd(), 'uploads', 'processed');
            const slipPath = path.join(processedDir, `slip_${orderId}.pdf`);
            await generateThermalSlipPdf(slipPath, {
                shopName: shop.name,
                tokenNumber: order.token_number || order.id,
                orderId,
                customerName: order.customer_name,
                fileCount: files.length,
                totalPages: order.total_pages || 1,
                totalAmount: order.total_amount || 0,
                paymentMethod: order.payment_method || 'UPI',
            });
            thermalSlip = { printerName: shop.thermal_printer_name, filePath: slipPath };
        }
        catch (slipErr) {
            console.warn('[Thermal Slip Warning]', slipErr.message);
        }
    }
    // 6. Broadcast to print agents
    const jobPayload = {
        id: jobId,
        orderId,
        tokenNumber: order.token_number || order.id,
        customerName: order.customer_name,
        printerName,
        files: processedFiles,
        thermalSlip,
        totalCopies: order.total_copies,
        createdAt: now
    };
    broadcastAgentJob(jobPayload);
    return { success: true, jobId, message: 'Print job queued and sent to shop laptop printer' };
}
/**
 * Manually prints ONLY the 2-inch Thermal Token Slip for an order.
 */
export async function triggerThermalSlipOnly(orderId) {
    const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order)
        return { success: false, message: 'Order not found' };
    const shop = await queryOne('SELECT name, thermal_printer_name FROM shops WHERE id = ?', [order.shop_id]);
    const files = await queryAll('SELECT id FROM order_files WHERE order_id = ?', [orderId]);
    const defaultPrinter = await queryOne('SELECT name FROM printers WHERE is_default = 1 LIMIT 1');
    const targetPrinter = shop?.thermal_printer_name || defaultPrinter?.name || 'Microsoft Print to PDF';
    const processedDir = path.resolve(process.cwd(), 'uploads', 'processed');
    const slipPath = path.join(processedDir, `slip_${orderId}.pdf`);
    await generateThermalSlipPdf(slipPath, {
        shopName: shop?.name || 'Print Wala Bhai MCA',
        tokenNumber: order.token_number || order.id,
        orderId,
        customerName: order.customer_name,
        fileCount: files.length,
        totalPages: order.total_pages || 1,
        totalAmount: order.total_amount || 0,
        paymentMethod: order.payment_method || 'UPI',
    });
    if (ioInstance) {
        ioInstance.to('print_agents').emit('print_slip:new', {
            orderId,
            tokenNumber: order.token_number || order.id,
            printerName: targetPrinter,
            filePath: slipPath,
        });
    }
    return { success: true, message: `Token slip dispatched to ${targetPrinter}` };
}
