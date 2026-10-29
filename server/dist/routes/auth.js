"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRouter = void 0;
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const index_js_1 = require("../db/index.js");
const auth_js_1 = require("../middleware/auth.js");
exports.authRouter = (0, express_1.Router)();
exports.authRouter.post('/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        res.status(400).json({ error: 'Username and password required' });
        return;
    }
    const user = index_js_1.db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
        res.status(401).json({ error: 'Invalid username or password' });
        return;
    }
    const valid = bcryptjs_1.default.compareSync(password, user.password_hash);
    if (!valid) {
        res.status(401).json({ error: 'Invalid username or password' });
        return;
    }
    const token = (0, auth_js_1.generateToken)({
        id: user.id,
        username: user.username,
        role: user.role,
    });
    res.json({
        token,
        user: {
            id: user.id,
            username: user.username,
            fullName: user.full_name,
            role: user.role,
        },
    });
});
exports.authRouter.get('/me', auth_js_1.requireAdmin, (req, res) => {
    res.json({ user: req.user });
});
