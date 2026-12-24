import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { queryOne } from '../db/query.js';
import { generateToken, requireAdmin } from '../middleware/auth.js';
export const authRouter = Router();
// Login is a high-value endpoint; limit repeated credential guesses per IP.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
});
authRouter.post('/login', loginLimiter, async (req, res) => {
    try {
        const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        if (!username || !password) {
            res.status(400).json({ error: 'Username and password required' });
            return;
        }
        const user = await queryOne('SELECT * FROM users WHERE username = ?', [username]);
        if (!user || !bcrypt.compareSync(password, user.password_hash)) {
            res.status(401).json({ error: 'Invalid username or password' });
            return;
        }
        const token = generateToken({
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
    } catch (err) {
        console.error('[Login Error]', err);
        res.status(500).json({ error: 'Authentication failed' });
    }
});
authRouter.get('/me', requireAdmin, (req, res) => {
    res.json({ user: req.user });
});
