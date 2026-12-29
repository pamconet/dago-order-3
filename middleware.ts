import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Allowed domain list
const ALLOWED_ORIGINS = [
  'https://portal.northstardmcc.com',
  'https://admin.worldpay.my',
  'http://admin.worldpay.my',
];

// Development environment domains (requires NODE_ENV=production for production deployment)
const DEV_ORIGINS = [
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3012',
  'http://127.0.0.1:3012',
];

// Get allowed domains based on environment
function getAllowedOrigins(): string[] {
  const isDev = process.env.NODE_ENV !== 'production';
  return isDev ? [...ALLOWED_ORIGINS, ...DEV_ORIGINS] : ALLOWED_ORIGINS;
}

// Check if origin is in allowed list
function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const allowed = getAllowedOrigins();
  return allowed.includes(origin);
}

// Check if referer is in allowed list
function isAllowedReferer(referer: string | null): boolean {
  if (!referer) return false;
  try {
    const refererUrl = new URL(referer);
    return isAllowedOrigin(refererUrl.origin);
  } catch {
    return false;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isDev = process.env.NODE_ENV !== 'production';

  // Exclude static files, API, favicon, etc.
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/favicon.ico' ||
    (pathname.includes('.') && !pathname.startsWith('/order'))
  ) {
    return NextResponse.next();
  }

  const referer = request.headers.get('referer');
  const origin = request.headers.get('origin');

  // Check access permission conditions
  const hasValidReferer = isAllowedReferer(referer);
  const hasValidOrigin = isAllowedOrigin(origin);

  // Allow /order path with required parameters (email)
  const isOrderWithParams =
    pathname === '/order' &&
    request.nextUrl.searchParams.has('email') &&
    request.nextUrl.searchParams.has('name');

  // Determine access permission
  const isAllowed = hasValidReferer || hasValidOrigin || isOrderWithParams || isDev;

  if (!isAllowed) {
    // Return blocked page
    return new NextResponse(
      `<!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Access Denied</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Pretendard', sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
          .container { text-align: center; padding: 40px; background: white; border-radius: 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.1); max-width: 400px; }
          h1 { color: #e53935; margin-bottom: 16px; font-size: 28px; }
          p { color: #666; line-height: 1.6; margin: 8px 0; }
          .icon { font-size: 64px; margin-bottom: 16px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="icon">🔒</div>
          <h1>Access Denied</h1>
          <p>This page cannot be accessed directly.</p>
          <p>Please access through an authorized CRM system.</p>
        </div>
      </body>
      </html>`,
      {
        status: 403,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }
    );
  }

  // Create response
  const response = NextResponse.next();

  // Add security headers: allow iframe only from specific domains
  const allowedOrigins = getAllowedOrigins();
  response.headers.set(
    'Content-Security-Policy',
    `frame-ancestors 'self' ${allowedOrigins.join(' ')}`
  );
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-XSS-Protection', '1; mode=block');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
