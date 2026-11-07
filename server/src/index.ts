import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

import { initDatabase, db } from './db/index.js';
import { setSocketIOInstance, triggerPaidPrintJob } from './services/printQueue.js';
import { startRetentionCron } from './services/fileRetention.js';
import { assertAuthConfig } from './middleware/auth.js';

import { authRouter } from './routes/auth.js';
import { uploadRouter } from './routes/upload.js';
import { ordersRouter } from './routes/orders.js';
import { adminRouter } from './routes/admin.js';
import { agentRouter } from './routes/agent.js';
import { printersRouter } from './routes/printers.js';

dotenv.config();
assertAuthConfig();

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});
setSocketIOInstance(io);

// Middleware
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Rate limiter for customer upload & order creation to protect against abuse
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300, // limit each IP to 300 requests per 15 mins
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

// Static uploads & receipt photos
const CASH_RECEIPTS_DIR = path.resolve(process.cwd(), 'cash_receipts');
app.use('/receipts', express.static(CASH_RECEIPTS_DIR));

// API Routes
app.use('/api/auth', authRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/admin', adminRouter);
app.use('/api/agent', agentRouter);
app.use('/api/printers', printersRouter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'CyberPrint Auto-QR Management System',
    timestamp: new Date().toISOString(),
  });
});

// Serve frontend in production
const clientDistPath = path.resolve(process.cwd(), '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(clientDistPath, 'index.html'));
    }
  });
}

// Socket.IO Room Management
io.on('connection', (socket) => {
  // Customer joins order tracking room
  socket.on('join:order', (orderId: string) => {
    socket.join(`order:${orderId}`);
  });

  // Admin dashboard joins admin room
  socket.on('join:admin', () => {
    socket.join('admin_room');
  });

  // Windows Print Agent joins print_agents room
  socket.on('join:agent', (data: { apiKey: string }) => {
    const shop = db.prepare('SELECT api_key FROM shops LIMIT 1').get() as any;
    if (shop && data?.apiKey === shop.api_key) {
      socket.join('print_agents');
      socket.emit('agent:authenticated', { success: true });
      console.log(`[WebSocket] Windows Print Agent authenticated and joined print_agents room`);
    } else {
      socket.emit('agent:authenticated', { success: false, message: 'Invalid API Key' });
    }
  });

  socket.on('disconnect', () => {
    // disconnected
  });
});

// Helper to get local network IP
function getLocalNetworkIP(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

const PORT = process.env.PORT || 5000;

// Initialize Database & start retention scheduler
initDatabase();
startRetentionCron();

server.listen(PORT, () => {
  const localIP = getLocalNetworkIP();
  console.log('================================================================');
  console.log(' CYBERPRINT AUTO-QR: Cyber Café Printing System is ONLINE');
  console.log('================================================================');
  console.log(` Local Server:       http://localhost:${PORT}`);
  console.log(` Mobile QR URL:     http://${localIP}:${PORT}`);
  console.log(` Admin Dashboard:   http://localhost:${PORT}/#/admin`);
  console.log(` Customer Print:    http://${localIP}:${PORT}/#/print`);
  console.log('================================================================');
});
