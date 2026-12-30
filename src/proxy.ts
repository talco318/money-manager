import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken, decode } from 'next-auth/jwt';

// Static file extensions and public PWA assets to allow without auth redirect
const staticExtensions = [
  '.ico', '.png', '.jpg', '.jpeg', '.svg', '.webp',
  '.css', '.js', '.json', '.webmanifest', '.xml', '.txt',
  '.woff', '.woff2',
];

const publicPwaPaths = new Set([
  '/manifest.json',
  '/manifest.webmanifest',
  '/sw.js',
  '/icon',
  '/icon.png',
  '/icon.svg',
  '/apple-icon',
  '/apple-icon.png',
  '/apple-touch-icon.png',
  '/robots.txt',
  '/sitemap.xml',
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow Next.js internals & public PWA / manifest / service-worker routes
  if (pathname.startsWith('/_next') || publicPwaPaths.has(pathname)) {
    return NextResponse.next();
  }

  // Allow static file extensions ONLY for non-API routes
  if (!pathname.startsWith('/api/') && staticExtensions.some(ext => pathname.endsWith(ext))) {
    return NextResponse.next();
  }

  // Allow NextAuth API routes only (not legacy /api/auth root)
  if (pathname.startsWith('/api/auth/')) {
    return NextResponse.next();
  }

  // Allow login page (public)
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return NextResponse.next();
  }

  const secret =
    process.env.NEXTAUTH_SECRET ||
    (process.env.NODE_ENV !== 'production' ? 'dev-only-insecure-nextauth-secret' : '');

  if (!secret) {
    console.error('SECURITY: NEXTAUTH_SECRET is not set in production.');
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Server authentication misconfigured' }, { status: 500 });
    }
    return NextResponse.redirect(new URL('/login?error=Configuration', request.url));
  }

  // Custom decode function to resolve NextAuth v4 Vercel salt bug where secureCookie salt is not passed to decode
  const customDecode = async (params: { token?: string; secret: string | Buffer }) => {
    if (!params.token) return null;
    return (
      (await decode({ token: params.token, secret: params.secret, salt: '__Secure-next-auth.session-token' }).catch(() => null)) ||
      (await decode({ token: params.token, secret: params.secret, salt: 'next-auth.session-token' }).catch(() => null)) ||
      (await decode({ token: params.token, secret: params.secret, salt: '' }).catch(() => null))
    );
  };

  // Cryptographically verify NextAuth JWT session token (never trust raw cookie presence)
  const token = await getToken({ 
    req: request, 
    secret,
    decode: customDecode,
  });

  if (!token) {
    // For API routes, return 401
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Authentication required' },
        { status: 401 }
      );
    }
    
    // For pages, redirect to our custom login page
    const signInUrl = new URL('/login', request.url);
    signInUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(signInUrl);
  }

  // Re-validate ALLOWED_EMAILS on every request so revoked emails cannot use cached 30-day JWTs
  const allowedEmails = (process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const tokenEmail = typeof token.email === 'string' ? token.email.toLowerCase() : '';
  const isAllowed =
    allowedEmails.length === 0
      ? process.env.NODE_ENV !== 'production'
      : Boolean(tokenEmail && allowedEmails.includes(tokenEmail));

  if (!isAllowed) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.redirect(new URL('/login?error=AccessDenied', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest\\.json|manifest\\.webmanifest|sw\\.js|apple-touch-icon\\.png|icon.*\\.png|icon\\.svg).*)',
  ],
};
