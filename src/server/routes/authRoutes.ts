import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env';
import * as userRepo from '../../persistence/repositories/userRepo';
import { verifyJWT } from '../middleware/auth';
import { logger } from '../../utils/logger';

const router = Router();
const SALT_ROUNDS = 10;
const TOKEN_EXPIRY = '7d';

function makeToken(userId: number, email: string): string {
  const secret = config.auth.jwtSecret;
  if (!secret) throw new Error('JWT_SECRET not configured');
  return jwt.sign({ sub: userId, email }, secret, { expiresIn: TOKEN_EXPIRY });
}

/** POST /auth/register */
router.post('/register', async (req: Request, res: Response) => {
  try {
    const { email, password, displayName } = req.body as {
      email?: string;
      password?: string;
      displayName?: string;
    };

    if (!email || !password || !displayName) {
      res.status(400).json({ error: 'email, password, and displayName are required' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters' });
      return;
    }

    const existing = await userRepo.findByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await userRepo.createUser(email, passwordHash, displayName);
    const token = makeToken(user.id, user.email);

    logger.info(`[Auth] New user registered: ${user.email} (id=${user.id})`);
    res.status(201).json({ token, user: { id: user.id, email: user.email, displayName: user.display_name } });
  } catch (err) {
    logger.error('[Auth] Register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

/** POST /auth/login */
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };

    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }

    const user = await userRepo.findByEmail(email);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const token = makeToken(user.id, user.email);
    res.json({ token, user: { id: user.id, email: user.email, displayName: user.display_name } });
  } catch (err) {
    logger.error('[Auth] Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

/** GET /auth/me */
router.get('/me', verifyJWT, async (req: Request, res: Response) => {
  try {
    const user = await userRepo.findById(req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ id: user.id, email: user.email, displayName: user.display_name });
  } catch (err) {
    logger.error('[Auth] /me error:', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

export { router as authRouter };
