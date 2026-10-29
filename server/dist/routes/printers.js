"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.printersRouter = void 0;
const express_1 = require("express");
const index_js_1 = require("../db/index.js");
const auth_js_1 = require("../middleware/auth.js");
const printQueue_js_1 = require("../services/printQueue.js");
const pdf_lib_1 = require("pdf-lib");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
exports.printersRouter = (0, express_1.Router)();
// Get all detected & configured printers
exports.printersRouter.get('/', (req, res) => {
    try {
        const printers = index_js_1.db.prepare('SELECT * FROM printers ORDER BY is_default DESC, name ASC').all();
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
exports.printersRouter.post('/:printerId/set-default', auth_js_1.requireAdmin, (req, res) => {
    try {
        const { printerId } = req.params;
        const setTransaction = index_js_1.db.transaction(() => {
            index_js_1.db.prepare('UPDATE printers SET is_default = 0').run();
            index_js_1.db.prepare('UPDATE printers SET is_default = 1 WHERE id = ?').run(printerId);
        });
        setTransaction();
        res.json({ success: true, message: 'Default printer updated' });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to set default printer' });
    }
});
// Trigger test print
exports.printersRouter.post('/test-print', auth_js_1.requireAdmin, async (req, res) => {
    try {
        const { printerName = 'Microsoft Print to PDF' } = req.body;
        // Create a clean test page PDF using pdf-lib
        const pdfDoc = await pdf_lib_1.PDFDocument.create();
        const page = pdfDoc.addPage([595.28, 841.89]); // A4
        const font = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.HelveticaBold);
        const regularFont = await pdfDoc.embedFont(pdf_lib_1.StandardFonts.Helvetica);
        page.drawText('CYBERPRINT AUTO-QR TEST PRINT', {
            x: 50,
            y: 780,
            size: 20,
            font,
            color: (0, pdf_lib_1.rgb)(0.08, 0.45, 0.8),
        });
        page.drawText(`Printer: ${printerName}`, { x: 50, y: 740, size: 12, font: regularFont });
        page.drawText(`Date & Time: ${new Date().toLocaleString()}`, { x: 50, y: 720, size: 12, font: regularFont });
        page.drawText('Status: Windows Print Agent Connection Verified OK!', { x: 50, y: 700, size: 12, font });
        page.drawRectangle({
            x: 50,
            y: 580,
            width: 495,
            height: 90,
            borderColor: (0, pdf_lib_1.rgb)(0.2, 0.7, 0.3),
            borderWidth: 2,
        });
        page.drawText('TEST PASSED: CyberPrint hardware communication is working seamlessly.', {
            x: 65,
            y: 620,
            size: 11,
            font,
            color: (0, pdf_lib_1.rgb)(0.1, 0.5, 0.2),
        });
        const testPdfBytes = await pdfDoc.save();
        const testDir = path_1.default.resolve(process.cwd(), 'uploads', 'test_prints');
        if (!fs_1.default.existsSync(testDir)) {
            fs_1.default.mkdirSync(testDir, { recursive: true });
        }
        const testPath = path_1.default.join(testDir, `test_print_${Date.now()}.pdf`);
        fs_1.default.writeFileSync(testPath, testPdfBytes);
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
        (0, printQueue_js_1.broadcastAgentJob)(testJob);
        res.json({ success: true, message: `Test page sent to "${printerName}"`, testJob });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to dispatch test print' });
    }
});
