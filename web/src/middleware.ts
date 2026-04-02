import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Auth is handled client-side via localStorage + AuthProvider.
// This middleware is a pass-through; it exists as a hook for future
// server-side auth (e.g. JWT cookie validation).
export function middleware(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ['/app/:path*', '/admin/:path*'],
};
