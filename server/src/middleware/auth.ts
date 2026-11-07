import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';

let developmentSecret: string | undefined;

function getJwtSecret(): string {
  const configuredSecret = process.env.JWT_SECRET?.trim();
  if (configuredSecret) return configuredSecret;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in the server environment before production starts.');
  }

  // Keep local development usable without shipping a reusable production secret.
  if (!developmentSecret) {
    developmentSecret = randomBytes(48).toString('hex');
    console.warn('[Auth] JWT_SECRET is not set; using a temporary development-only secret.');
  }
  return developmentSecret;
}

/** Fail fast in production instead of accepting a known fallback JWT secret. */
export function assertAuthConfig(): void {
  getJwtSecret();
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: string;
  };
}

export function generateToken(payload: { id: string; username: string; role: string }): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized. Admin token required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized. Admin token required.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthenticatedRequest['user'];
    if (!decoded?.id || !decoded.username || !decoded.role) {
      res.status(401).json({ error: 'Invalid or expired token.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
}
