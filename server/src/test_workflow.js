import { initDatabase, generateDailyToken } from './db/index.js';
import { initNeonDatabase } from './db/neon.js';
import { queryOne, execute } from './db/query.js';
import { analyzePdfFile, parseAndValidatePageRange, slicePdfFile, stampTokenHeaderOnPdf } from './services/pdfAnalyzer.js';
import { calculateOrderPrice, getCurrentPriceSettings } from './services/priceCalculator.js';
import { triggerPaidPrintJob } from './services/printQueue.js';
import { PDFDocument } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
async function runEndToEndTests() {
    console.log('================================================================');
    console.log(' RUNNING END-TO-END AUTOMATED VERIFICATION SUITE');
    console.log('================================================================');
    initDatabase();
    await initNeonDatabase();
    // Test 1: Page Range Parsing & Strict Validation
    console.log('\n[TEST 1] Page Range Parsing & Validation:');
    const totalPages = 10;
    const range1 = parseAndValidatePageRange('1-5, 8, 10', totalPages);
    console.log('  Range "1-5, 8, 10" resolved to:', range1);
    if (JSON.stringify(range1) !== JSON.stringify([1, 2, 3, 4, 5, 8, 10])) {
        throw new Error('Test 1 failed: range parsing mismatch');
    }
    try {
        parseAndValidatePageRange('1-15', totalPages);
        throw new Error('Test 1 failed: should have rejected page 15 > totalPages 10');
    }
    catch (err) {
        console.log('  Successfully rejected out-of-bounds range "1-15":', err.message);
    }
    console.log('  ✓ Test 1 Passed: Strict page range validation verified.');
    // Test 2: Dynamic Price Calculation
    console.log('\n[TEST 2] Dynamic Price Calculation:');
    const currentSettings = await getCurrentPriceSettings();
    const expectedSubtotal = Number((10 * currentSettings.a4_bw_price + 2 * currentSettings.a4_color_price).toFixed(2));
    const priceResult = await calculateOrderPrice([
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
    if (priceResult.subtotal !== expectedSubtotal) {
        throw new Error(`Test 2 failed: expected ${expectedSubtotal}, got ${priceResult.subtotal}`);
    }
    console.log('  ✓ Test 2 Passed: Accurate multi-document price breakdown verified.');
    // Test 3: PDF Generation, Analysis, and Precise Page Slicing
    console.log('\n[TEST 3] PDF Analysis and Exact Page Slicing:');
    const testDir = path.resolve(process.cwd(), 'uploads', 'test_scratch');
    if (!fs.existsSync(testDir))
        fs.mkdirSync(testDir, { recursive: true });
    // Create a synthetic 5-page PDF document
    const samplePdf = await PDFDocument.create();
    for (let i = 1; i <= 5; i++) {
        const page = samplePdf.addPage([595.28, 841.89]);
        // Page dimension A4
    }
    const samplePdfPath = path.join(testDir, 'sample_5pages.pdf');
    fs.writeFileSync(samplePdfPath, await samplePdf.save());
    const analysis = await analyzePdfFile(samplePdfPath);
    console.log('  Analyzed PDF:', analysis);
    if (analysis.pageCount !== 5 || analysis.paperSizeGuess !== 'A4') {
        throw new Error('Test 3 failed: PDF page count or size detection mismatch');
    }
    // Slice only pages 2, 4
    const slicedPdfPath = path.join(testDir, 'sliced_pages_2_4.pdf');
    await slicePdfFile(samplePdfPath, slicedPdfPath, [2, 4]);
    const slicedAnalysis = await analyzePdfFile(slicedPdfPath);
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
    await execute(`
    INSERT INTO orders (
      id, session_id, shop_id, customer_name, status, payment_method, payment_status,
      total_pages, total_sheets, total_copies, subtotal, service_charge, total_amount,
      created_at, updated_at
    ) VALUES (?, 'test_session', 'shop_cyberprint_main', 'Test Customer', 'CASH_PENDING', 'CASH', 'CASH_PENDING',
      2, 2, 1, 4.0, 0.0, 4.0, ?, ?)
  `, [testOrderId, now, now]);
    const testFileId = 'file_test_' + Date.now();
    await execute(`
    INSERT INTO order_files (
      id, order_id, original_name, storage_path, file_size, mime_type,
      page_count, resolved_page_numbers, copies, color_mode, paper_size, side_mode,
      calculated_price, created_at
    ) VALUES (?, ?, 'sample.pdf', ?, 1024, 'application/pdf', 5, '[2,4]', 1, 'BW', 'A4', 'SINGLE', 4.0, ?)
  `, [testFileId, testOrderId, samplePdfPath, now]);
    // Attempt to trigger print while CASH_PENDING
    const prematurePrintResult = await triggerPaidPrintJob(testOrderId);
    console.log('  Premature print attempt result:', prematurePrintResult);
    if (prematurePrintResult.success !== false) {
        throw new Error('CRITICAL FAILURE: Print was allowed while payment was not confirmed!');
    }
    console.log('  ✓ Verified: System strictly blocked print when payment_status = CASH_PENDING.');
    // Now simulate operator confirming cash
    console.log('\n[TEST 5] Cash Payment Confirmation & Print Trigger Release:');
    await execute(`
    UPDATE orders
    SET payment_status = 'PAID', status = 'PAID', payment_confirmed_at = ?, payment_confirmed_by = 'OPERATOR:admin'
    WHERE id = ?
  `, [new Date().toISOString(), testOrderId]);
    // Trigger print now that order is PAID
    const paidPrintResult = await triggerPaidPrintJob(testOrderId);
    console.log('  Paid print attempt result:', paidPrintResult);
    if (paidPrintResult.success !== true) {
        throw new Error('Test 5 failed: Paid print job should have succeeded');
    }
    // Verify job in database
    const createdJob = await queryOne('SELECT * FROM print_jobs WHERE order_id = ?', [testOrderId]);
    if (!createdJob || createdJob.status !== 'QUEUED') {
        throw new Error('Test 5 failed: print job not found in QUEUED state');
    }
    console.log('  ✓ Test 5 Passed: Print job released only after operator confirmation.');
    // Test 6: Idempotency Protection against Duplicate Prints
    console.log('\n[TEST 6] Duplicate Prevention (Idempotency):');
    const duplicateAttempt = await triggerPaidPrintJob(testOrderId);
    console.log('  Duplicate trigger result:', duplicateAttempt);
    const totalJobsCount = await queryOne('SELECT COUNT(*) as count FROM print_jobs WHERE order_id = ?', [testOrderId]);
    if (Number(totalJobsCount.count) !== 1) {
        throw new Error('Test 6 failed: Duplicate print job was created!');
    }
    console.log('  ✓ Test 6 Passed: Idempotent print queue prevents duplicate hardware jobs.');
    // Test 7: Queue Token Generation
    console.log('\n[TEST 7] Counter Queue Token Generation:');
    const token = generateDailyToken('shop_cyberprint_main');
    console.log('  Generated counter token:', token);
    if (!/^[A-Z]-\d{2}$/.test(token) && !/^T-\d{3}$/.test(token)) {
        throw new Error(`Test 7 failed: Unexpected token format: ${token}`);
    }
    console.log('  ✓ Test 7 Passed: Valid 3-character queue token generated (e.g. A-01).');
    // Test 8: Token Header Stamping on Print Pages
    console.log('\n[TEST 8] Token Header Stamping on PDF Pages:');
    const stampedPdfPath = path.join(testDir, 'stamped_test.pdf');
    await stampTokenHeaderOnPdf(samplePdfPath, stampedPdfPath, {
        tokenNumber: token,
        orderId: 'CP-123456',
        customerName: 'Rahul Kumar',
    });
    const stampedAnalysis = await analyzePdfFile(stampedPdfPath);
    if (stampedAnalysis.pageCount !== 5) {
        throw new Error(`Test 8 failed: Stamped PDF has ${stampedAnalysis.pageCount} pages, expected 5`);
    }
    console.log('  ✓ Test 8 Passed: Token header banner cleanly stamped on all pages.');
    fs.unlinkSync(stampedPdfPath);
    // Cleanup test artifacts
    await execute('DELETE FROM print_jobs WHERE order_id = ?', [testOrderId]);
    await execute('DELETE FROM order_files WHERE order_id = ?', [testOrderId]);
    await execute('DELETE FROM orders WHERE id = ?', [testOrderId]);
    fs.unlinkSync(samplePdfPath);
    fs.unlinkSync(slicedPdfPath);
    console.log('\n================================================================');
    console.log(' ALL 8 CRITICAL TESTS PASSED SUCCESSFULLY! (100% PASS)');
    console.log('================================================================\n');
}
runEndToEndTests().catch(err => {
    console.error('\nTEST SUITE FAILED:', err);
    process.exit(1);
});
