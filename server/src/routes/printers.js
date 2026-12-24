import { Router } from 'express';
import { queryOne, queryAll, withTransaction } from '../db/query.js';
import { requireAdmin } from '../middleware/auth.js';
import { broadcastAgentJob } from '../services/printQueue.js';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import path from 'path';
import fs from 'fs';
export const printersRouter = Router();

/**
 * Checks whether the default printer is ONLINE and NOT busy with another customer's job.
 */
export async function getPrinterReadiness() {
    const defaultPrinter = (await queryOne('SELECT * FROM printers WHERE is_default = 1 LIMIT 1'))
        || (await queryOne('SELECT * FROM printers LIMIT 1'));

    if (!defaultPrinter || defaultPrinter.status !== 'ONLINE') {
        return {
            ready: false,
            state: 'OFFLINE',
            printerName: defaultPrinter?.name || 'No Printer Connected',
            message: 'Printer is disconnected or offline! Please ask the shopkeeper to connect the printer before making payment.',
        };
    }

    // Check if Windows Print Agent synced within the last 45 seconds (3x heartbeat interval)
    const lastSeenMs = defaultPrinter.last_seen ? new Date(defaultPrinter.last_seen).getTime() : 0;
    const isAgentStale = Date.now() - lastSeenMs > 45000;
    if (isAgentStale && !/print to pdf/i.test(defaultPrinter.name)) {
        return {
            ready: false,
            state: 'OFFLINE',
            printerName: defaultPrinter.name,
            message: 'Shop Print Agent is currently disconnected! Payment is disabled until printer reconnects.',
        };
    }

    const activeJob = await queryOne(
        "SELECT id FROM print_jobs WHERE status IN ('QUEUED', 'DOWNLOADING', 'PREPARING', 'PRINTING') LIMIT 1"
    );

    if (activeJob) {
        return {
            ready: false,
            state: 'BUSY',
            printerName: defaultPrinter.name,
            message: 'Printer is currently in use by another customer! Please wait a moment until their print finishes.',
        };
    }

    return {
        ready: true,
        state: 'READY',
        printerName: defaultPrinter.name,
        message: 'Printer is connected and ready.',
    };
}

// Live printer readiness check for Customer screen before payment
printersRouter.get('/live-status', async (req, res) => {
    try {
        res.json(await getPrinterReadiness());
    } catch (err) {
        res.status(500).json({ ready: false, state: 'OFFLINE', message: 'Unable to check printer status' });
    }
});
// Get all detected & configured printers
printersRouter.get('/', async (req, res) => {
    try {
        const printers = await queryAll('SELECT * FROM printers ORDER BY is_default DESC, name ASC');
        res.json({
            printers: printers.map(p => ({
                ...p,
                isDefault: Boolean(p.is_default),
                isColor: Boolean(p.is_color),
                supportedSizes: JSON.parse(p.supported_sizes || '["A4"]'),
            })),
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to list printers' });
    }
});
// Set default printer
printersRouter.post('/:printerId/set-default', requireAdmin, async (req, res) => {
    try {
        const { printerId } = req.params;
        await withTransaction(async (tx) => {
            await tx.execute('UPDATE printers SET is_default = 0');
            await tx.execute('UPDATE printers SET is_default = 1 WHERE id = ?', [printerId]);
        });
        res.json({ success: true, message: 'Default printer updated' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to set default printer' });
    }
});
// Trigger test print
printersRouter.post('/test-print', requireAdmin, async (req, res) => {
    try {
        const { printerName = 'Microsoft Print to PDF' } = req.body;
        // Create a clean test page PDF using pdf-lib
        const pdfDoc = await PDFDocument.create();
        const page = pdfDoc.addPage([595.28, 841.89]); // A4
        const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
        page.drawText('CYBERPRINT AUTO-QR TEST PRINT', {
            x: 50,
            y: 780,
            size: 20,
            font,
            color: rgb(0.08, 0.45, 0.8),
        });
        page.drawText(`Printer: ${printerName}`, { x: 50, y: 740, size: 12, font: regularFont });
        page.drawText(`Date & Time: ${new Date().toLocaleString()}`, { x: 50, y: 720, size: 12, font: regularFont });
        page.drawText('Status: Windows Print Agent Connection Verified OK!', { x: 50, y: 700, size: 12, font });
        page.drawRectangle({
            x: 50,
            y: 580,
            width: 495,
            height: 90,
            borderColor: rgb(0.2, 0.7, 0.3),
            borderWidth: 2,
        });
        page.drawText('TEST PASSED: CyberPrint hardware communication is working seamlessly.', {
            x: 65,
            y: 620,
            size: 11,
            font,
            color: rgb(0.1, 0.5, 0.2),
        });
        const testPdfBytes = await pdfDoc.save();
        const testDir = path.resolve(process.cwd(), 'uploads', 'test_prints');
        if (!fs.existsSync(testDir)) {
            fs.mkdirSync(testDir, { recursive: true });
        }
        const testPath = path.join(testDir, `test_print_${Date.now()}.pdf`);
        fs.writeFileSync(testPath, testPdfBytes);
        const testJob = {
            id: 'job_test_' + Date.now(),
            orderId: 'TEST_JOB',
            printerName,
            files: [{
                    fileId: 'test_file',
                    originalName: 'CyberPrint_Test_Page.pdf',
                    filePath: testPath,
                    copies: 1,
                    colorMode: 'BW',
                    paperSize: 'A4',
                    sideMode: 'SINGLE',
                    orientation: 'PORTRAIT',
                }],
            totalCopies: 1,
            createdAt: new Date().toISOString(),
        };
        broadcastAgentJob(testJob);
        res.json({ success: true, message: `Test page sent to "${printerName}"`, testJob });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to dispatch test print' });
    }
});
