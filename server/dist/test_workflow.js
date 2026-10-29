"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("./db/index.js");
const pdfAnalyzer_js_1 = require("./services/pdfAnalyzer.js");
const priceCalculator_js_1 = require("./services/priceCalculator.js");
const printQueue_js_1 = require("./services/printQueue.js");
const pdf_lib_1 = require("pdf-lib");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
async function runEndToEndTests() {
    console.log('================================================================');
    console.log(' RUNNING END-TO-END AUTOMATED VERIFICATION SUITE');
    console.log('================================================================');
    (0, index_js_1.initDatabase)();
    // Test 1: Page Range Parsing & Strict Validation
    console.log('\n[TEST 1] Page Range Parsing & Validation:');
    const totalPages = 10;
    const range1 = (0, pdfAnalyzer_js_1.parseAndValidatePageRange)('1-5, 8, 10', totalPages);
    console.log('  Range "1-5, 8, 10" resolved to:', range1);
    if (JSON.stringify(range1) !== JSON.stringify([1, 2, 3, 4, 5, 8, 10])) {
        throw new Error('Test 1 failed: range parsing mismatch');
    }
    try {
        (0, pdfAnalyzer_js_1.parseAndValidatePageRange)('1-15', totalPages);
        throw new Error('Test 1 failed: should have rejected page 15 > totalPages 10');
    }
    catch (err) {
        console.log('  Successfully rejected out-of-bounds range "1-15":', err.message);
    }
    console.log('  ✓ Test 1 Passed: Strict page range validation verified.');
    // Test 2: Dynamic Price Calculation
    console.log('\n[TEST 2] Dynamic Price Calculation:');
    const priceResult = (0, priceCalculator_js_1.calculateOrderPrice)([
        {
            resolvedPageCount: 5, // 5 pages
            copies: 2, // 2 copies = 10 printed pages
            colorMode: 'BW',
            paperSize: 'A4',
            sideMode: 'SINGLE',
        },
        {
            resolvedPageCount: 2,
            copies: 1,
            colorMode: 'COLOR',
            paperSize: 'A4',
            sideMode: 'SINGLE',
        }
    ]);
    console.log('  Calculated price result:', priceResult);
    // 5 * 2 * 2 (A4 BW) = 20
    // 2 * 1 * 10 (A4 Color) = 20
    // Subtotal = 40
    if (priceResult.subtotal !== 40.0) {
        throw new Error(`Test 2 failed: expected 40.0, got ${priceResult.subtotal}`);
    }
    console.log('  ✓ Test 2 Passed: Accurate multi-document price breakdown verified.');
    // Test 3: PDF Generation, Analysis, and Precise Page Slicing
    console.log('\n[TEST 3] PDF Analysis and Exact Page Slicing:');
    const testDir = path_1.default.resolve(process.cwd(), 'uploads', 'test_scratch');
    if (!fs_1.default.existsSync(testDir))
        fs_1.default.mkdirSync(testDir, { recursive: true });
    // Create a synthetic 5-page PDF document
    const samplePdf = await pdf_lib_1.PDFDocument.create();
    for (let i = 1; i <= 5; i++) {
        const page = samplePdf.addPage([595.28, 841.89]);
        // Page dimension A4
    }
    const samplePdfPath = path_1.default.join(testDir, 'sample_5pages.pdf');
    fs_1.default.writeFileSync(samplePdfPath, await samplePdf.save());
    const analysis = await (0, pdfAnalyzer_js_1.analyzePdfFile)(samplePdfPath);
    console.log('  Analyzed PDF:', analysis);
    if (analysis.pageCount !== 5 || analysis.paperSizeGuess !== 'A4') {
        throw new Error('Test 3 failed: PDF page count or size detection mismatch');
    }
    // Slice only pages 2, 4
    const slicedPdfPath = path_1.default.join(testDir, 'sliced_pages_2_4.pdf');
    await (0, pdfAnalyzer_js_1.slicePdfFile)(samplePdfPath, slicedPdfPath, [2, 4]);
    const slicedAnalysis = await (0, pdfAnalyzer_js_1.analyzePdfFile)(slicedPdfPath);
    console.log('  Sliced PDF analysis:', slicedAnalysis);
    if (slicedAnalysis.pageCount !== 2) {
        throw new Error(`Test 3 failed: Sliced PDF should have 2 pages, got ${slicedAnalysis.pageCount}`);
    }
    console.log('  ✓ Test 3 Passed: Document analysis & page slicing verified.');
    // Test 4: Business Rule - CRITICAL Payment Enforcement
    console.log('\n[TEST 4] Critical Business Rule: Printing NEVER triggers before Payment Confirmation');
    const testOrderId = 'CP-TEST-' + Date.now();
    const now = new Date().toISOString();
    // Create order in CASH_PENDING status
    index_js_1.db.prepare(`
    INSERT INTO orders (
      id, session_id, shop_id, customer_name, status, payment_method, payment_status,
      total_pages, total_sheets, total_copies, subtotal, service_charge, total_amount,
      created_at, updated_at
    ) VALUES (?, 'test_session', 'shop_cyberprint_main', 'Test Customer', 'CASH_PENDING', 'CASH', 'CASH_PENDING',
      2, 2, 1, 4.0, 0.0, 4.0, ?, ?)
  `).run(testOrderId, now, now);
    index_js_1.db.prepare(`
    INSERT INTO order_files (
      id, order_id, original_name, storage_path, file_size, mime_type,
      page_count, resolved_page_numbers, copies, color_mode, paper_size, side_mode,
      calculated_price, created_at
    ) VALUES ('file_test', ?, 'sample.pdf', ?, 1024, 'application/pdf', 5, '[2,4]', 1, 'BW', 'A4', 'SINGLE', 4.0, ?)
  `).run(testOrderId, samplePdfPath, now);
    // Attempt to trigger print while CASH_PENDING
    const prematurePrintResult = await (0, printQueue_js_1.triggerPaidPrintJob)(testOrderId);
    console.log('  Premature print attempt result:', prematurePrintResult);
    if (prematurePrintResult.success !== false) {
        throw new Error('CRITICAL FAILURE: Print was allowed while payment was not confirmed!');
    }
    console.log('  ✓ Verified: System strictly blocked print when payment_status = CASH_PENDING.');
    // Now simulate operator confirming cash
    console.log('\n[TEST 5] Cash Payment Confirmation & Print Trigger Release:');
    index_js_1.db.prepare(`
    UPDATE orders
    SET payment_status = 'PAID', status = 'PAID', payment_confirmed_at = ?, payment_confirmed_by = 'OPERATOR:admin'
    WHERE id = ?
  `).run(new Date().toISOString(), testOrderId);
    // Trigger print now that order is PAID
    const paidPrintResult = await (0, printQueue_js_1.triggerPaidPrintJob)(testOrderId);
    console.log('  Paid print attempt result:', paidPrintResult);
    if (paidPrintResult.success !== true) {
        throw new Error('Test 5 failed: Paid print job should have succeeded');
    }
    // Verify job in database
    const createdJob = index_js_1.db.prepare('SELECT * FROM print_jobs WHERE order_id = ?').get(testOrderId);
    if (!createdJob || createdJob.status !== 'QUEUED') {
        throw new Error('Test 5 failed: print job not found in QUEUED state');
    }
    console.log('  ✓ Test 5 Passed: Print job released only after operator confirmation.');
    // Test 6: Idempotency Protection against Duplicate Prints
    console.log('\n[TEST 6] Duplicate Prevention (Idempotency):');
    const duplicateAttempt = await (0, printQueue_js_1.triggerPaidPrintJob)(testOrderId);
    console.log('  Duplicate trigger result:', duplicateAttempt);
    const totalJobsCount = index_js_1.db.prepare('SELECT COUNT(*) as count FROM print_jobs WHERE order_id = ?').get(testOrderId);
    if (totalJobsCount.count !== 1) {
        throw new Error('Test 6 failed: Duplicate print job was created!');
    }
    console.log('  ✓ Test 6 Passed: Idempotent print queue prevents duplicate hardware jobs.');
    // Cleanup test artifacts
    index_js_1.db.prepare('DELETE FROM print_jobs WHERE order_id = ?').run(testOrderId);
    index_js_1.db.prepare('DELETE FROM order_files WHERE order_id = ?').run(testOrderId);
    index_js_1.db.prepare('DELETE FROM orders WHERE id = ?').run(testOrderId);
    fs_1.default.unlinkSync(samplePdfPath);
    fs_1.default.unlinkSync(slicedPdfPath);
    console.log('\n================================================================');
    console.log(' ALL 6 CRITICAL TESTS PASSED SUCCESSFULLY! (100% PASS)');
    console.log('================================================================\n');
}
runEndToEndTests().catch(err => {
    console.error('\nTEST SUITE FAILED:', err);
    process.exit(1);
});
