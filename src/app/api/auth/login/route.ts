import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import { signSessionToken } from '@/lib/auth';

export async function POST(req: NextRequest) {
  if (!supabase) {
    return NextResponse.json({ error: 'Database connection unconfigured' }, { status: 500 });
  }

  try {
    const { userId, pin } = await req.json();

    if (!userId || !pin) {
      return NextResponse.json({ error: 'Missing User ID or PIN' }, { status: 400 });
    }

    const cleanUserId = String(userId).trim();
    const cleanPin = String(pin).trim();

    // A. Query Supabase to find a matching PIN
    const { data: record, error } = await supabase
      .from('auth_pins')
      .select('*')
      .eq('user_telegram_id', cleanUserId)
      .eq('pin_code', cleanPin)
      .maybeSingle();

    if (error) {
      console.error('Supabase query error during login:', error);
      return NextResponse.json({ error: 'Database lookup error' }, { status: 500 });
    }

    if (!record) {
      return NextResponse.json({ error: 'Invalid User ID or login PIN' }, { status: 401 });
    }

    // B. Verify PIN expiration (5-minute expiry window)
    const isExpired = new Date(record.expires_at) < new Date();
    if (isExpired) {
      // Clean up the expired pin
      await supabase.from('auth_pins').delete().eq('id', record.id);
      return NextResponse.json({ error: 'This login PIN has expired. Request a new one via /login.' }, { status: 401 });
    }

    // C. PIN is valid. Delete it immediately to enforce one-time usage (OTP)
    await supabase.from('auth_pins').delete().eq('id', record.id);

    // D. Generate secure JWT session token
    const token = signSessionToken(cleanUserId);

    // E. Set secure HTTP-only cookie using Next.js 15 async cookies API
    const cookieStore = await cookies();
    cookieStore.set('sb_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: '/',
    });

    return NextResponse.json({ success: true, userId: cleanUserId }, { status: 200 });
  } catch (error) {
    console.error('Login route error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
