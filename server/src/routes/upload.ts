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

const fileFilter = (req: any, file: Express.Multer.File, cb: any) => {
  const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${ext} not supported. Allowed formats: PDF, JPG, JPEG, PNG, WEBP`));
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter,
});

uploadRouter.post('/', upload.array('files', 15), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'No files uploaded' });
      return;
    }

    const analyzedFiles = [];

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      let pageCount = 1;
      let orientation: 'PORTRAIT' | 'LANDSCAPE' = 'PORTRAIT';
      let paperSizeGuess: 'A4' | 'A3' | 'LETTER' | 'LEGAL' | 'CUSTOM' = 'A4';

      if (ext === '.pdf') {
        try {
          const analysis = await analyzePdfFile(file.path);
          pageCount = analysis.pageCount;
          orientation = analysis.orientation;
          paperSizeGuess = analysis.paperSizeGuess;
        } catch (pdfErr: any) {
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
  } catch (err: any) {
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
    } else {
      res.status(404).json({ error: 'File not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to remove file' });
  }
});
