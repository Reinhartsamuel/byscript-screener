import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env';

// Augment Express Request type to include authenticated user
declare global {
  namespace Express {
    interface Request {
      user?: { id: number; email: string };
    }
  }
}

interface JwtPayload {
  sub: number;
  email: string;
  iat?: number;
  exp?: number;
}

export function verifyJWT(req: Request, res: Response, next: NextFunction): void {
  // Accept token from query param (needed for EventSource which can't set headers)
  const tokenFromQuery = req.query['token'] as string | undefined;
  const authHeader     = req.headers.authorization;
  const token = tokenFromQuery ?? (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null);

  if (!token) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }
  const secret = config.auth.jwtSecret;

  if (!secret) {
    res.status(500).json({ error: 'JWT_SECRET not configured' });
    return;
  }

  try {
    const payload = jwt.verify(token, secret) as unknown as JwtPayload;
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
