import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import GoogleProvider from 'next-auth/providers/google';
import { PrismaAdapter } from '@auth/prisma-adapter';
import prisma from '@/lib/prisma';

// Extend the session user type
declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

// Allowed email addresses (configured via env variable)
const ALLOWED_EMAILS = (process.env.ALLOWED_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export function isEmailAllowed(email?: string | null): boolean {
  if (ALLOWED_EMAILS.length === 0) {
    // Fail closed in production if ALLOWED_EMAILS is not configured
    if (process.env.NODE_ENV === 'production') {
      console.error('SECURITY: ALLOWED_EMAILS is not configured in production — denying access.');
      return false;
    }
    return true;
  }
  const normalized = email?.toLowerCase();
  return Boolean(normalized && ALLOWED_EMAILS.includes(normalized));
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    }),
  ],
  pages: {
    signIn: '/login',
    error: '/login',
  },
  callbacks: {
    async signIn({ user }) {
      if (isEmailAllowed(user.email)) {
        return true;
      }
      console.warn(`Access denied for email: ${user.email || 'unknown'}`);
      return false;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token, user }) {
      if (session.user) {
        session.user.id =
          (token?.id as string) || (token?.sub as string) || (user?.id as string);
      }
      return session;
    },
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  secret:
    process.env.NEXTAUTH_SECRET ||
    (process.env.NODE_ENV !== 'production' ? 'dev-only-insecure-nextauth-secret' : undefined),
};

/**
 * Defense-in-depth server-side auth guard for API route handlers.
 * Returns null if authorized, or a 401/403 NextResponse if unauthorized.
 */
export async function requireApiAuth(): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }
  if (!isEmailAllowed(session.user.email)) {
    return NextResponse.json(
      { success: false, error: 'Forbidden' },
      { status: 403 }
    );
  }
  return null;
}

