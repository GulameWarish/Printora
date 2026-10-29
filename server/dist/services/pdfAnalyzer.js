"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseAndValidatePageRange = parseAndValidatePageRange;
exports.analyzePdfFile = analyzePdfFile;
exports.slicePdfFile = slicePdfFile;
exports.convertImageToPdf = convertImageToPdf;
const pdf_lib_1 = require("pdf-lib");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
/**
 * Parse page range string like "1-5, 8, 11-14" and return unique sorted array of 1-based page numbers.
 * Throws error if any page is outside valid range [1, totalPages].
 */
function parseAndValidatePageRange(rangeStr, totalPages) {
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
async function analyzePdfFile(filePath) {
    const fileBytes = fs_1.default.readFileSync(filePath);
    const pdfDoc = await pdf_lib_1.PDFDocument.load(fileBytes, { ignoreEncryption: true });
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
async function slicePdfFile(inputPath, targetOutputPath, pageNumbers) {
    const existingPdfBytes = fs_1.default.readFileSync(inputPath);
    const srcDoc = await pdf_lib_1.PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
    const newDoc = await pdf_lib_1.PDFDocument.create();
    // Convert 1-based indices to 0-based
    const zeroBasedIndices = pageNumbers.map(p => p - 1);
    const copiedPages = await newDoc.copyPages(srcDoc, zeroBasedIndices);
    for (const page of copiedPages) {
        newDoc.addPage(page);
    }
    const pdfBytes = await newDoc.save();
    const dir = path_1.default.dirname(targetOutputPath);
    if (!fs_1.default.existsSync(dir)) {
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
    fs_1.default.writeFileSync(targetOutputPath, pdfBytes);
    return targetOutputPath;
}
/**
 * Converts an uploaded image (JPG/PNG/WEBP) into a single-page standard PDF ready for printing.
 */
async function convertImageToPdf(imagePath, targetPdfPath, paperSize = 'A4') {
    const imageBytes = fs_1.default.readFileSync(imagePath);
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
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
    const dir = path_1.default.dirname(targetPdfPath);
    if (!fs_1.default.existsSync(dir)) {
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
    fs_1.default.writeFileSync(targetPdfPath, pdfBytes);
    return targetPdfPath;
}
