"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadRouter = void 0;
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const uuid_1 = require("uuid");
const pdfAnalyzer_js_1 = require("../services/pdfAnalyzer.js");
exports.uploadRouter = (0, express_1.Router)();
const UPLOADS_DIR = path_1.default.resolve(process.cwd(), 'uploads', 'raw');
if (!fs_1.default.existsSync(UPLOADS_DIR)) {
    fs_1.default.mkdirSync(UPLOADS_DIR, { recursive: true });
}
const storage = multer_1.default.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        const ext = path_1.default.extname(file.originalname).toLowerCase();
        const safeName = `${Date.now()}_${(0, uuid_1.v4)()}${ext}`;
        cb(null, safeName);
    },
});
const fileFilter = (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = path_1.default.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
        cb(null, true);
    }
    else {
        cb(new Error(`File type ${ext} not supported. Allowed formats: PDF, JPG, JPEG, PNG, WEBP`));
    }
};
const upload = (0, multer_1.default)({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
    fileFilter,
});
exports.uploadRouter.post('/', upload.array('files', 15), async (req, res) => {
    try {
        const files = req.files;
        if (!files || files.length === 0) {
            res.status(400).json({ error: 'No files uploaded' });
            return;
        }
        const analyzedFiles = [];
        for (const file of files) {
            const ext = path_1.default.extname(file.originalname).toLowerCase();
            let pageCount = 1;
            let orientation = 'PORTRAIT';
            let paperSizeGuess = 'A4';
            if (ext === '.pdf') {
                try {
                    const analysis = await (0, pdfAnalyzer_js_1.analyzePdfFile)(file.path);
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
                fileId: path_1.default.basename(file.filename, ext),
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
exports.uploadRouter.delete('/:filename', (req, res) => {
    try {
        const filename = path_1.default.basename(req.params.filename);
        const filePath = path_1.default.join(UPLOADS_DIR, filename);
        if (fs_1.default.existsSync(filePath)) {
            fs_1.default.unlinkSync(filePath);
            res.json({ success: true, message: 'Draft file removed' });
        }
        else {
            res.status(404).json({ error: 'File not found' });
        }
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to remove file' });
    }
});
