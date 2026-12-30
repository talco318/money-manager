import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import LoginClient from './LoginClient';

function getSafeCallbackUrl(raw?: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\') || raw.startsWith('/login')) {
    return '/';
  }
  return raw;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const params = await searchParams;
  const safeCallbackUrl = getSafeCallbackUrl(params.callbackUrl);
  
  // Check if user is already authenticated on the server
  const session = await getServerSession(authOptions);
  
  if (session) {
    redirect(safeCallbackUrl);
  }

  // User is not authenticated, show login page
  return <LoginClient callbackUrl={safeCallbackUrl} error={params.error} />;
}
