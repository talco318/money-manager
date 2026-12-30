import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { requireApiAuth } from '@/lib/auth';

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function POST(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  const appPin = process.env.APP_PIN;
  if (!appPin) {
    return NextResponse.json(
      { success: false, error: 'PIN אינו מוגדר בשרת' },
      { status: 503 }
    );
  }

  try {
    const { pin } = await request.json();

    if (!pin || typeof pin !== 'string') {
      return NextResponse.json(
        { success: false, error: 'יש להזין קוד' },
        { status: 400 }
      );
    }

    if (safeCompare(pin, appPin)) {
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: 'קוד שגוי' },
      { status: 401 }
    );
  } catch {
    return NextResponse.json(
      { success: false, error: 'שגיאה באימות' },
      { status: 500 }
    );
  }
}

// GET - Check if auth is enabled
export async function GET() {
  const authError = await requireApiAuth();
  if (authError) return authError;

  return NextResponse.json({
    authEnabled: true,
    message: 'Authentication is required',
  });
}
