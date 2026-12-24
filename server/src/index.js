import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { initDatabase, backupDatabase } from './db/index.js';
import { initNeonDatabase } from './db/neon.js';
import { queryOne } from './db/query.js';
import { setSocketIOInstance } from './services/printQueue.js';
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
app.set('trust proxy', 1);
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
        service: 'Printora Auto-QR Management System',
        timestamp: new Date().toISOString(),
    });
});
// Network info for real mobile QR generation (replaces localhost with real LAN IP or PUBLIC_URL)
app.get('/api/network-info', (req, res) => {
    const localIp = getLocalNetworkIP();
    const port = process.env.PORT || 5000;
    const publicUrl = process.env.PUBLIC_URL || `http://${localIp}:${port}`;
    res.json({
        localIp,
        port,
        publicUrl,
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
    socket.on('join:order', (orderId) => {
        socket.join(`order:${orderId}`);
    });
    // Admin dashboard joins admin room
    socket.on('join:admin', () => {
        socket.join('admin_room');
    });
    // Windows Print Agent joins print_agents room
    socket.on('join:agent', async (data) => {
        try {
            const shop = await queryOne('SELECT api_key FROM shops LIMIT 1');
            if (shop && data?.apiKey === shop.api_key) {
                socket.join('print_agents');
                socket.emit('agent:authenticated', { success: true });
                console.log(`[WebSocket] Windows Print Agent authenticated and joined print_agents room`);
            }
            else {
                socket.emit('agent:authenticated', { success: false, message: 'Invalid API Key' });
            }
        } catch (err) {
            console.error('[WebSocket join:agent Error]', err);
            socket.emit('agent:authenticated', { success: false, message: 'Authentication error' });
        }
    });
    socket.on('disconnect', () => {
        // disconnected
    });
});
// Helper to get real local Wi-Fi / LAN IP (prioritizes Wi-Fi/Ethernet over virtual hotspot/WSL adapters)
function getLocalNetworkIP() {
    const interfaces = os.networkInterfaces();
    const candidates = [];
    for (const name of Object.keys(interfaces)) {
        for (const net of interfaces[name] || []) {
            if (net.family === 'IPv4' && !net.internal) {
                let priority = 1;
                const lower = name.toLowerCase();
                if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) {
                    priority = 10;
                }
                else if (lower.includes('ethernet')) {
                    priority = 8;
                }
                else if (net.address.startsWith('192.168.137.') || lower.includes('virtual') || lower.includes('wsl') || lower.includes('vethernet')) {
                    priority = 0; // virtual hotspot / VM adapter
                }
                candidates.push({ name, address: net.address, priority });
            }
        }
    }
    candidates.sort((a, b) => b.priority - a.priority);
    return candidates.length > 0 ? candidates[0].address : 'localhost';
}
const PORT = process.env.PORT || 5000;
// Initialize Database, Neon Cloud sync, backup & start retention scheduler
initDatabase();
if (process.env.DATABASE_URL) {
    initNeonDatabase()
        .then((res) => console.log('[Neon DB] Cloud PostgreSQL connected:', res.connected))
        .catch((err) => console.warn('[Neon DB Warning]', err.message));
}
backupDatabase();
startRetentionCron();
// Graceful process shutdown handling
function handleGracefulShutdown(signal) {
    console.log(`[Server] Received ${signal}. Closing server and SQLite database cleanly...`);
    server.close(() => {
        try {
            db.close();
            console.log('[DB] Database connection closed cleanly.');
        }
        catch (e) {
            console.warn('[DB] Error during close:', e.message);
        }
        process.exit(0);
    });
}
process.on('SIGINT', () => handleGracefulShutdown('SIGINT'));
process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
server.listen(PORT, () => {
    const localIP = getLocalNetworkIP();
    console.log('================================================================');
    console.log(' PRINTORA AUTO-QR: Printing Management System is ONLINE');
    console.log('================================================================');
    console.log(` Local Server:       http://localhost:${PORT}`);
    console.log(` Mobile QR URL:     http://${localIP}:${PORT}`);
    console.log(` Admin Dashboard:   http://localhost:${PORT}/#/admin`);
    console.log(` Customer Print:    http://${localIP}:${PORT}/#/print`);
    console.log('================================================================');
});
