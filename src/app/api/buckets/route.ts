import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getUserIdFromRequest } from '@/lib/auth';

export async function GET(req: NextRequest) {
  if (!supabase) {
    return NextResponse.json({ error: 'Database connection unconfigured' }, { status: 500 });
  }

  try {
    const userId = getUserIdFromRequest(req);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch buckets for the authenticated user
    const { data: buckets, error } = await supabase
      .from('buckets')
      .select('*')
      .eq('user_telegram_id', userId)
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching buckets:', error);
      return NextResponse.json({ error: 'Failed to fetch buckets' }, { status: 500 });
    }

    return NextResponse.json(buckets || [], { status: 200 });
  } catch (error) {
    console.error('Buckets route error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!supabase) {
    return NextResponse.json({ error: 'Database connection unconfigured' }, { status: 500 });
  }

  try {
    const userId = getUserIdFromRequest(req);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { name } = await req.json();
    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Category name is required' }, { status: 400 });
    }

    const cleanName = name.trim();

    // Insert the new bucket. If the unique constraint (user_telegram_id, name) is violated,
    // it will return an error code 23505 which we handle gracefully.
    const { data: newBucket, error } = await supabase
      .from('buckets')
      .insert({
        user_telegram_id: userId,
        name: cleanName
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'A category with this name already exists.' }, { status: 409 });
      }
      console.error('Error creating bucket:', error);
      return NextResponse.json({ error: 'Failed to create category' }, { status: 500 });
    }

    return NextResponse.json(newBucket, { status: 201 });
  } catch (error) {
    console.error('Buckets POST error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
