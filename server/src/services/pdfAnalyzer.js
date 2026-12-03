import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
/**
 * Parse page range string like "1-5, 8, 11-14" and return unique sorted array of 1-based page numbers.
 * Throws error if any page is outside valid range [1, totalPages].
 */
export function parseAndValidatePageRange(rangeStr, totalPages) {
    if (!rangeStr || rangeStr.trim().toLowerCase() === 'all') {
        return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const clean = rangeStr.replace(/\s+/g, '');
    const parts = clean.split(',');
    const pageSet = new Set();
    for (const part of parts) {
        if (!part)
            continue;
        if (part.includes('-')) {
            const [startStr, endStr] = part.split('-');
            const start = parseInt(startStr, 10);
            const end = parseInt(endStr, 10);
            if (isNaN(start) || isNaN(end) || start < 1 || end < start) {
                throw new Error(`Invalid page range format: "${part}"`);
            }
            if (end > totalPages) {
                throw new Error(`Page ${end} exceeds total document pages (${totalPages})`);
            }
            for (let p = start; p <= end; p++) {
                pageSet.add(p);
            }
        }
        else {
            const p = parseInt(part, 10);
            if (isNaN(p) || p < 1) {
                throw new Error(`Invalid page number: "${part}"`);
            }
            if (p > totalPages) {
                throw new Error(`Page ${p} exceeds total document pages (${totalPages})`);
            }
            pageSet.add(p);
        }
    }
    const result = Array.from(pageSet).sort((a, b) => a - b);
    if (result.length === 0) {
        throw new Error('No valid pages selected in page range');
    }
    return result;
}
/**
 * Inspect a PDF file and extract page count, dimensions, orientation, and guessed paper size.
 */
export async function analyzePdfFile(filePath) {
    const fileBytes = fs.readFileSync(filePath);
    const pdfDoc = await PDFDocument.load(fileBytes, { ignoreEncryption: true });
    const pageCount = pdfDoc.getPageCount();
    if (pageCount === 0) {
        throw new Error('PDF file has no pages');
    }
    const firstPage = pdfDoc.getPage(0);
    const { width, height } = firstPage.getSize();
    const orientation = width > height ? 'LANDSCAPE' : 'PORTRAIT';
    // Standard points (72 DPI):
    // A4: 595.28 x 841.89
    // Letter: 612 x 792
    // Legal: 612 x 1008
    // A3: 841.89 x 1190.55
    const shortSide = Math.min(width, height);
    const longSide = Math.max(width, height);
    let paperSizeGuess = 'A4';
    if (Math.abs(shortSide - 595) < 30 && Math.abs(longSide - 842) < 30) {
        paperSizeGuess = 'A4';
    }
    else if (Math.abs(shortSide - 612) < 30 && Math.abs(longSide - 792) < 30) {
        paperSizeGuess = 'LETTER';
    }
    else if (Math.abs(shortSide - 612) < 30 && Math.abs(longSide - 1008) < 30) {
        paperSizeGuess = 'LEGAL';
    }
    else if (Math.abs(shortSide - 842) < 40 && Math.abs(longSide - 1190) < 40) {
        paperSizeGuess = 'A3';
    }
    return {
        pageCount,
        orientation,
        paperSizeGuess,
        width,
        height
    };
}
/**
 * Slices the input PDF file to include ONLY the specified 1-based page indices
 * and writes to targetOutputPath.
 */
export async function slicePdfFile(inputPath, targetOutputPath, pageNumbers) {
    const existingPdfBytes = fs.readFileSync(inputPath);
    const srcDoc = await PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
    const newDoc = await PDFDocument.create();
    // Convert 1-based indices to 0-based
    const zeroBasedIndices = pageNumbers.map(p => p - 1);
    const copiedPages = await newDoc.copyPages(srcDoc, zeroBasedIndices);
    for (const page of copiedPages) {
        newDoc.addPage(page);
    }
    const pdfBytes = await newDoc.save();
    const dir = path.dirname(targetOutputPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(targetOutputPath, pdfBytes);
    return targetOutputPath;
}
/**
 * Converts an uploaded image (JPG/PNG/WEBP) into a single-page standard PDF ready for printing.
 */
export async function convertImageToPdf(imagePath, targetPdfPath, paperSize = 'A4') {
    const imageBytes = fs.readFileSync(imagePath);
    const pdfDoc = await PDFDocument.create();
    // Standard dimensions in points
    const sizeMap = {
        A4: [595.28, 841.89],
        LETTER: [612, 792],
        LEGAL: [612, 1008],
        A3: [841.89, 1190.55]
    };
    const [pageW, pageH] = sizeMap[paperSize] || sizeMap.A4;
    const page = pdfDoc.addPage([pageW, pageH]);
    let image;
    try {
        image = await pdfDoc.embedJpg(imageBytes);
    }
    catch {
        try {
            image = await pdfDoc.embedPng(imageBytes);
        }
        catch (err) {
            throw new Error('Unsupported image format for PDF embedding. Please use JPG or PNG.');
        }
    }
    const imgDims = image.scaleToFit(pageW - 40, pageH - 40);
    const x = (pageW - imgDims.width) / 2;
    const y = (pageH - imgDims.height) / 2;
    page.drawImage(image, {
        x,
        y,
        width: imgDims.width,
        height: imgDims.height
    });
    const pdfBytes = await pdfDoc.save();
    const dir = path.dirname(targetPdfPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(targetPdfPath, pdfBytes);
    return targetPdfPath;
}
/**
 * Stamps a subtle queue banner on the top margin of each page in the PDF:
 * e.g. "[PRINTORA] Token: A-12 | Order: #CP-94821 | Customer: Rahul | Page 1/3"
 * This guarantees papers from different customers never get mixed up in the print tray!
 */
export async function stampTokenHeaderOnPdf(inputPdfPath, targetOutputPath, info) {
    try {
        const existingBytes = fs.readFileSync(inputPdfPath);
        const pdfDoc = await PDFDocument.load(existingBytes, { ignoreEncryption: true });
        const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const pageCount = pdfDoc.getPageCount();
        const safeCustomer = (info.customerName || 'Guest').replace(/[^\x20-\x7E]/g, '');
        const safeToken = (info.tokenNumber || info.orderId).replace(/[^\x20-\x7E]/g, '');
        for (let i = 0; i < pageCount; i++) {
            const page = pdfDoc.getPage(i);
            const { width, height } = page.getSize();
            const bannerText = `[PRINTORA QUEUE] Token: ${safeToken}  |  Order: #${info.orderId}  |  ${safeCustomer}  |  Page ${i + 1}/${pageCount}`;
            page.drawText(bannerText, {
                x: 18,
                y: Math.max(10, height - 12),
                size: 6.5,
                font,
                color: rgb(0.35, 0.35, 0.35),
            });
        }
        const pdfBytes = await pdfDoc.save();
        const dir = path.dirname(targetOutputPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(targetOutputPath, pdfBytes);
        return targetOutputPath;
    }
    catch (err) {
        console.warn(`[Header Stamp Warning] Failed stamping header on ${inputPdfPath}:`, err.message);
        return inputPdfPath; // Fallback to unstamped original
    }
}
/**
 * Generates a compact 80mm (3-inch / 226pt) Thermal POS Token Slip PDF
 * so the main customer document stays 100% untouched and no A4 sheet is wasted!
 */
export async function generateThermalSlipPdf(targetOutputPath, data) {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([226, 250]); // 80mm thermal roll width
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const safeShop = (data.shopName || 'PRINTORA SHOP').replace(/[^\x20-\x7E]/g, '').slice(0, 26);
    const safeToken = (data.tokenNumber || data.orderId).replace(/[^\x20-\x7E]/g, '');
    const safeCustomer = (data.customerName || 'Guest').replace(/[^\x20-\x7E]/g, '').slice(0, 22);
    let y = 225;
    // Shop Header
    page.drawText(safeShop.toUpperCase(), { x: 16, y, size: 10, font: fontBold, color: rgb(0, 0, 0) });
    y -= 14;
    page.drawText('-----------------------------------------', { x: 16, y, size: 8, font: fontRegular });
    y -= 24;
    // Giant Token Number
    page.drawText('QUEUE TOKEN:', { x: 16, y, size: 9, font: fontBold });
    y -= 32;
    page.drawText(safeToken, { x: 45, y, size: 32, font: fontBold, color: rgb(0, 0, 0) });
    y -= 18;
    page.drawText('-----------------------------------------', { x: 16, y, size: 8, font: fontRegular });
    y -= 18;
    // Order Details
    page.drawText(`Order ID : #${data.orderId}`, { x: 16, y, size: 9, font: fontRegular });
    y -= 15;
    page.drawText(`Customer : ${safeCustomer}`, { x: 16, y, size: 9, font: fontRegular });
    y -= 15;
    page.drawText(`Files    : ${data.fileCount} file(s), ${data.totalPages} pages`, { x: 16, y, size: 9, font: fontRegular });
    y -= 15;
    page.drawText(`Amount   : Rs.${data.totalAmount.toFixed(2)} (${data.paymentMethod})`, { x: 16, y, size: 9, font: fontBold });
    y -= 15;
    page.drawText(`Time     : ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, { x: 16, y, size: 8, font: fontRegular });
    y -= 18;
    page.drawText('-----------------------------------------', { x: 16, y, size: 8, font: fontRegular });
    y -= 14;
    page.drawText('Keep slip to collect your prints!', { x: 24, y, size: 8, font: fontRegular });
    const pdfBytes = await pdfDoc.save();
    const dir = path.dirname(targetOutputPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(targetOutputPath, pdfBytes);
    return targetOutputPath;
}
