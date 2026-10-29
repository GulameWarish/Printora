"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const socket_io_1 = require("socket.io");
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const index_js_1 = require("./db/index.js");
const printQueue_js_1 = require("./services/printQueue.js");
const fileRetention_js_1 = require("./services/fileRetention.js");
const auth_js_1 = require("./routes/auth.js");
const upload_js_1 = require("./routes/upload.js");
const orders_js_1 = require("./routes/orders.js");
const admin_js_1 = require("./routes/admin.js");
const agent_js_1 = require("./routes/agent.js");
const printers_js_1 = require("./routes/printers.js");
dotenv_1.default.config();
const app = (0, express_1.default)();
const server = http_1.default.createServer(app);
// Initialize Socket.IO
const io = new socket_io_1.Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST'],
    },
});
(0, printQueue_js_1.setSocketIOInstance)(io);
// Middleware
app.use((0, cors_1.default)());
app.use(express_1.default.json({ limit: '20mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '20mb' }));
// Rate limiter for customer upload & order creation to protect against abuse
const apiLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 300, // limit each IP to 300 requests per 15 mins
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api/', apiLimiter);
// Static uploads & receipt photos
const CASH_RECEIPTS_DIR = path_1.default.resolve(process.cwd(), 'cash_receipts');
app.use('/receipts', express_1.default.static(CASH_RECEIPTS_DIR));
// API Routes
app.use('/api/auth', auth_js_1.authRouter);
app.use('/api/upload', upload_js_1.uploadRouter);
app.use('/api/orders', orders_js_1.ordersRouter);
app.use('/api/admin', admin_js_1.adminRouter);
app.use('/api/agent', agent_js_1.agentRouter);
app.use('/api/printers', printers_js_1.printersRouter);
// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ONLINE',
        service: 'CyberPrint Auto-QR Management System',
        timestamp: new Date().toISOString(),
    });
});
// Serve frontend in production
const clientDistPath = path_1.default.resolve(process.cwd(), '..', 'client', 'dist');
if (fs_1.default.existsSync(clientDistPath)) {
    app.use(express_1.default.static(clientDistPath));
    app.get('*', (req, res) => {
        if (!req.path.startsWith('/api')) {
            res.sendFile(path_1.default.join(clientDistPath, 'index.html'));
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
    socket.on('join:agent', (data) => {
        const shop = index_js_1.db.prepare('SELECT api_key FROM shops LIMIT 1').get();
        if (shop && data?.apiKey === shop.api_key) {
            socket.join('print_agents');
            socket.emit('agent:authenticated', { success: true });
            console.log(`[WebSocket] Windows Print Agent authenticated and joined print_agents room`);
        }
        else {
            socket.emit('agent:authenticated', { success: false, message: 'Invalid API Key' });
        }
    });
    socket.on('disconnect', () => {
        // disconnected
    });
});
// Helper to get local network IP
function getLocalNetworkIP() {
    const interfaces = os_1.default.networkInterfaces();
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
(0, index_js_1.initDatabase)();
(0, fileRetention_js_1.startRetentionCron)();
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
