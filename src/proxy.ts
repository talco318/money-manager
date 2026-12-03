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

  // Allow static file extensions
  if (staticExtensions.some(ext => pathname.endsWith(ext))) {
    return NextResponse.next();
  }

  // Allow ALL auth API routes
  if (pathname.startsWith('/api/auth')) {
    return NextResponse.next();
  }

  // Allow login page (public)
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return NextResponse.next();
  }

  const secret = process.env.NEXTAUTH_SECRET || 'a-very-secure-secret-for-money-manager-2026';

  // Custom decode function to resolve NextAuth v4 Vercel salt bug where secureCookie salt is not passed to decode
  const customDecode = async (params: { token?: string; secret: string | Buffer }) => {
    if (!params.token) return null;
    return (
      (await decode({ token: params.token, secret: params.secret, salt: '__Secure-next-auth.session-token' }).catch(() => null)) ||
      (await decode({ token: params.token, secret: params.secret, salt: 'next-auth.session-token' }).catch(() => null)) ||
      (await decode({ token: params.token, secret: params.secret, salt: '' }).catch(() => null))
    );
  };

  // Check for NextAuth session token
  const token = await getToken({ 
    req: request, 
    secret,
    decode: customDecode,
  });

  const hasSessionCookie = 
    request.cookies.has('__Secure-next-auth.session-token') ||
    request.cookies.has('next-auth.session-token') ||
    request.cookies.has('__Secure-next-auth.session-token.0') ||
    request.cookies.has('next-auth.session-token.0');

  if (!token && !hasSessionCookie) {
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

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest\\.json|manifest\\.webmanifest|sw\\.js|apple-touch-icon\\.png|icon.*\\.png|icon\\.svg).*)',
  ],
};
