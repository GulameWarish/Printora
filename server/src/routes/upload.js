import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { analyzePdfFile } from '../services/pdfAnalyzer.js';
export const uploadRouter = Router();
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'raw');
if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const safeName = `${Date.now()}_${uuidv4()}${ext}`;
        cb(null, safeName);
    },
});
const fileFilter = (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
        cb(null, true);
    }
    else {
        cb(new Error(`File type ${ext} not supported. Allowed formats: PDF, JPG, JPEG, PNG, WEBP`));
    }
};
const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
    fileFilter,
});
function isValidMagicBytes(filePath, ext) {
    try {
        const fd = fs.openSync(filePath, 'r');
        const buffer = Buffer.alloc(12);
        fs.readSync(fd, buffer, 0, 12, 0);
        fs.closeSync(fd);
        if (ext === '.pdf') {
            // PDF must begin with %PDF (0x25 0x50 0x44 0x46)
            return buffer.slice(0, 4).toString() === '%PDF';
        }
        else if (ext === '.png') {
            // PNG: 89 50 4E 47
            return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
        }
        else if (ext === '.jpg' || ext === '.jpeg') {
            // JPEG: FF D8 FF
            return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
        }
        else if (ext === '.webp') {
            // WebP: RIFF at 0..3 and WEBP at 8..11
            return buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP';
        }
        return true;
    }
    catch {
        return false;
    }
}
uploadRouter.post('/', upload.array('files', 15), async (req, res) => {
    try {
        const files = req.files;
        if (!files || files.length === 0) {
            res.status(400).json({ error: 'No files uploaded' });
            return;
        }
        const analyzedFiles = [];
        for (const file of files) {
            const ext = path.extname(file.originalname).toLowerCase();
            // Magic byte verification against forged file extensions
            if (!isValidMagicBytes(file.path, ext)) {
                fs.unlinkSync(file.path);
                res.status(400).json({
                    error: `File "${file.originalname}" is corrupted or contains an invalid file signature.`,
                });
                return;
            }
            let pageCount = 1;
            let orientation = 'PORTRAIT';
            let paperSizeGuess = 'A4';
            if (ext === '.pdf') {
                try {
                    const analysis = await analyzePdfFile(file.path);
                    pageCount = analysis.pageCount;
                    orientation = analysis.orientation;
                    paperSizeGuess = analysis.paperSizeGuess;
                }
                catch (pdfErr) {
                    console.warn(`PDF analysis fallback for ${file.originalname}:`, pdfErr.message);
                    pageCount = 1;
                }
            }
            analyzedFiles.push({
                fileId: path.basename(file.filename, ext),
                originalName: file.originalname,
                filename: file.filename,
                storagePath: file.path,
                fileSize: file.size,
                mimeType: file.mimetype,
                pageCount,
                orientation,
                paperSizeGuess,
            });
        }
        res.json({ files: analyzedFiles });
    }
    catch (err) {
        console.error('[Upload Error]', err);
        res.status(500).json({ error: err.message || 'File upload failed' });
    }
});
uploadRouter.delete('/:filename', (req, res) => {
    try {
        const filename = path.basename(req.params.filename);
        const filePath = path.join(UPLOADS_DIR, filename);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            res.json({ success: true, message: 'Draft file remo    ved' });
        }
        else {
            res.status(404).json({ error: 'File not found' });
        }
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to remove file' });
    }
});
