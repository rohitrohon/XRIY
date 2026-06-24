import jwt from 'jsonwebtoken';
import { NextRequest } from 'next/server';

const JWT_SECRET = process.env.JWT_SECRET || 'fb8b9a117b3d3de92f58be78df6e062e737ba0cf9b3a010d19bcbc0029bc489e';

/**
 * Generates a signed JWT session token valid for 7 days
 */
export function signSessionToken(userId: string): string {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '7d' });
}

/**
 * Verifies a JWT token and returns the Telegram user ID if valid
 */
export function verifySessionToken(token: string): string | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
    return decoded.userId || null;
  } catch (error) {
    return null;
  }
}

/**
 * Extracts and validates the session cookie from an incoming Next.js request
 */
export function getUserIdFromRequest(req: NextRequest): string | null {
  const cookieHeader = req.headers.get('cookie') || '';
  
  // Parse the cookies manually for maximum reliability in route handlers
  const cookies = Object.fromEntries(
    cookieHeader.split(';').map((c) => {
      const parts = c.trim().split('=');
      const key = parts[0];
      const val = parts.slice(1).join('=');
      return [key, val];
    })
  );

  const token = cookies['sb_session'];
  if (!token) return null;

  return verifySessionToken(token);
}
