import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import util from 'util';
import mammoth from 'mammoth';

const execFilePromise = util.promisify(execFile);

const PAPER_SIZE_MAP = {
    A4: [595.28, 841.89],
    LETTER: [612, 792],
    LEGAL: [612, 1008],
    A3: [841.89, 1190.55],
};

function getTargetDimensions(paperSize = 'A4', orientation = 'PORTRAIT') {
    const [w, h] = PAPER_SIZE_MAP[paperSize] || PAPER_SIZE_MAP.A4;
    if (orientation === 'LANDSCAPE') {
        return [Math.max(w, h), Math.min(w, h)];
    }
    return [Math.min(w, h), Math.max(w, h)];
}

function findEdgeExecutable() {
    const candidates = [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ];
    return candidates.find((p) => fs.existsSync(p)) || null;
}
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
 * Converts an uploaded image (JPG/PNG/WEBP) into a standard PDF with exact paperSize, orientation & fitMode.
 */
export async function convertImageToPdf(imagePath, targetPdfPath, paperSize = 'A4', orientation = 'PORTRAIT', fitMode = 'FIT') {
    const ext = path.extname(imagePath).toLowerCase();
    if (ext === '.webp') {
        const b64 = fs.readFileSync(imagePath).toString('base64');
        const html = `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;"><img src="data:image/webp;base64,${b64}" style="max-width:100%;max-height:100%;object-fit:contain;"/></body></html>`;
        return renderHtmlToPdf(html, targetPdfPath, paperSize, orientation, false);
    }

    const imageBytes = fs.readFileSync(imagePath);
    const pdfDoc = await PDFDocument.create();
    const [pageW, pageH] = getTargetDimensions(paperSize, orientation);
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
            throw new Error('Unsupported image format for PDF embedding. Please use JPG, PNG, or WEBP.');
        }
    }
    const imgDims = fitMode === 'ACTUAL'
        ? { width: Math.min(image.width, pageW - 20), height: Math.min(image.height, pageH - 20) }
        : image.scaleToFit(pageW - 36, pageH - 36);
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
 * Renders an HTML string or HTML file into a printable PDF via headless Microsoft Edge.
 */
export async function renderHtmlToPdf(htmlOrPath, targetPdfPath, paperSize = 'A4', orientation = 'PORTRAIT', isFile = false) {
    const edgePath = findEdgeExecutable();
    if (!edgePath) {
        throw new Error('Microsoft Edge/Chrome not found on laptop for HTML/DOCX/SVG rendering.');
    }
    const dir = path.dirname(targetPdfPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const cssSize = paperSize === 'LETTER' ? 'letter' : paperSize === 'LEGAL' ? 'legal' : paperSize === 'A3' ? 'A3' : 'A4';
    const cssOrient = orientation === 'LANDSCAPE' ? 'landscape' : 'portrait';
    const pageStyle = `<style>@page { size: ${cssSize} ${cssOrient}; margin: 12mm; } body { font-family: Arial, sans-serif; color: #111; line-height: 1.5; }</style>`;

    let tempHtmlPath = htmlOrPath;
    let shouldDeleteTemp = false;
    if (!isFile) {
        tempHtmlPath = `${targetPdfPath}.tmp.html`;
        const fullHtml = htmlOrPath.includes('<head>')
            ? htmlOrPath.replace('<head>', `<head>${pageStyle}`)
            : `<!doctype html><html><head><meta charset="utf-8">${pageStyle}</head><body>${htmlOrPath}</body></html>`;
        fs.writeFileSync(tempHtmlPath, fullHtml, 'utf8');
        shouldDeleteTemp = true;
    }

    try {
        const fileUrl = 'file:///' + path.resolve(tempHtmlPath).replace(/\\/g, '/');
        await execFilePromise(edgePath, [
            '--headless',
            '--disable-gpu',
            '--no-sandbox',
            '--no-pdf-header-footer',
            `--print-to-pdf=${path.resolve(targetPdfPath)}`,
            fileUrl,
        ], { timeout: 30000 });

        if (!fs.existsSync(targetPdfPath)) {
            throw new Error('PDF rendering produced no output file.');
        }
        return targetPdfPath;
    } finally {
        if (shouldDeleteTemp && fs.existsSync(tempHtmlPath)) {
            try { fs.unlinkSync(tempHtmlPath); } catch {}
        }
    }
}

/**
 * Lightweight ASCII DXF (CAD) to SVG converter for basic LINE / CIRCLE entities.
 */
function convertDxfToSvg(dxfText) {
    const lines = dxfText.split(/\r?\n/).map(l => l.trim());
    const elements = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const expand = (x, y) => {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    };

    for (let i = 0; i < lines.length - 1; i++) {
        if (lines[i] === '0' && lines[i + 1] === 'LINE') {
            let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
            for (let j = i + 2; j < Math.min(i + 30, lines.length - 1); j += 2) {
                const code = lines[j];
                const val = parseFloat(lines[j + 1]);
                if (code === '0') break;
                if (code === '10') x1 = val;
                if (code === '20') y1 = val;
                if (code === '11') x2 = val;
                if (code === '21') y2 = val;
            }
            expand(x1, y1); expand(x2, y2);
            elements.push(`<line x1="${x1}" y1="${-y1}" x2="${x2}" y2="${-y2}" stroke="#000" stroke-width="0.5"/>`);
        } else if (lines[i] === '0' && lines[i + 1] === 'CIRCLE') {
            let cx = 0, cy = 0, r = 10;
            for (let j = i + 2; j < Math.min(i + 30, lines.length - 1); j += 2) {
                const code = lines[j];
                const val = parseFloat(lines[j + 1]);
                if (code === '0') break;
                if (code === '10') cx = val;
                if (code === '20') cy = val;
                if (code === '40') r = val;
            }
            expand(cx - r, cy - r); expand(cx + r, cy + r);
            elements.push(`<circle cx="${cx}" cy="${-cy}" r="${r}" fill="none" stroke="#000" stroke-width="0.5"/>`);
        }
    }

    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 200; maxY = 200; }
    const w = Math.max(10, maxX - minX);
    const h = Math.max(10, maxY - minY);
    const pad = Math.max(w, h) * 0.05;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX - pad} ${-maxY - pad} ${w + pad * 2} ${h + pad * 2}" style="width:100%;height:100%;">${elements.join('')}</svg>`;
}

/**
 * Converts any supported document (DOCX, DOC, SVG, HTML, TXT, DXF, DWG, Images) to printable PDF.
 */
export async function convertAnyFileToPdf(inputPath, targetPdfPath, options = {}) {
    const { paperSize = 'A4', orientation = 'PORTRAIT', fitMode = 'FIT' } = options;
    const ext = path.extname(inputPath).toLowerCase();

    if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        return convertImageToPdf(inputPath, targetPdfPath, paperSize, orientation, fitMode);
    }

    if (ext === '.svg') {
        const svgContent = fs.readFileSync(inputPath, 'utf8');
        const html = `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:92vh;">${svgContent}</div>`;
        return renderHtmlToPdf(html, targetPdfPath, paperSize, orientation, false);
    }

    if (ext === '.html' || ext === '.htm') {
        return renderHtmlToPdf(inputPath, targetPdfPath, paperSize, orientation, true);
    }

    if (ext === '.txt') {
        const txt = fs.readFileSync(inputPath, 'utf8').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        return renderHtmlToPdf(`<pre style="white-space:pre-wrap;font-size:11pt;">${txt}</pre>`, targetPdfPath, paperSize, orientation, false);
    }

    if (ext === '.docx' || ext === '.doc') {
        // Check LibreOffice first if installed
        const soffice = 'C:\\Program Files\\LibreOffice\\program\\soffice.exe';
        if (fs.existsSync(soffice)) {
            const outDir = path.dirname(targetPdfPath);
            if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
            await execFilePromise(soffice, ['--headless', '--convert-to', 'pdf', '--outdir', outDir, inputPath], { timeout: 30000 });
            const converted = path.join(outDir, path.basename(inputPath, ext) + '.pdf');
            if (fs.existsSync(converted)) {
                if (converted !== targetPdfPath) fs.renameSync(converted, targetPdfPath);
                return targetPdfPath;
            }
        }
        if (ext === '.docx') {
            const result = await mammoth.convertToHtml({ path: inputPath });
            return renderHtmlToPdf(result.value || '<p>(Empty Document)</p>', targetPdfPath, paperSize, orientation, false);
        }
        throw new Error('Legacy .doc files require LibreOffice on the shop laptop; please save as .docx or .pdf.');
    }

    if (ext === '.dxf') {
        const dxfText = fs.readFileSync(inputPath, 'utf8');
        const svg = convertDxfToSvg(dxfText);
        return renderHtmlToPdf(`<div style="width:100%;height:92vh;">${svg}</div>`, targetPdfPath, paperSize, orientation, false);
    }

    if (ext === '.dwg') {
        throw new Error('AutoCAD .dwg binary files require LibreCAD/ODAFileConverter on the shop laptop; please export as .pdf or .dxf.');
    }

    throw new Error(`Unsupported file format: ${ext}`);
}

/**
 * Resizes and/or rotates an existing PDF to match customer's selected Paper Size & Orientation.
 */
export async function applyPdfSizingAndOrientation(inputPdfPath, targetPdfPath, paperSize = 'A4', orientation = 'PORTRAIT', fitMode = 'FIT') {
    const existingBytes = fs.readFileSync(inputPdfPath);
    const srcDoc = await PDFDocument.load(existingBytes, { ignoreEncryption: true });
    const outDoc = await PDFDocument.create();
    const [targetW, targetH] = getTargetDimensions(paperSize, orientation);

    const pages = srcDoc.getPages();
    for (let i = 0; i < pages.length; i++) {
        const embeddedPage = await outDoc.embedPage(pages[i]);
        const newPage = outDoc.addPage([targetW, targetH]);
        const { width: srcW, height: srcH } = embeddedPage;
        const scale = fitMode === 'ACTUAL'
            ? 1
            : Math.min((targetW - 20) / srcW, (targetH - 20) / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        newPage.drawPage(embeddedPage, {
            x: (targetW - drawW) / 2,
            y: (targetH - drawH) / 2,
            width: drawW,
            height: drawH,
        });
    }

    const pdfBytes = await outDoc.save();
    const dir = path.dirname(targetPdfPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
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
