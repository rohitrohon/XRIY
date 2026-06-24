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

    const { searchParams } = new URL(req.url);
    const bucketId = searchParams.get('bucketId');

    // Build the query, joining buckets to get the category name
    let query = supabase
      .from('bookmarks')
      .select('*, buckets(name)')
      .eq('user_telegram_id', userId)
      .order('created_at', { ascending: false });

    // Apply optional category filter
    if (bucketId && bucketId !== 'all') {
      query = query.eq('bucket_id', bucketId);
    }

    const { data: bookmarks, error } = await query;

    if (error) {
      console.error('Error fetching bookmarks:', error);
      return NextResponse.json({ error: 'Failed to fetch bookmarks' }, { status: 500 });
    }

    // Map buckets(name) into a clean flat structure: bucketName
    const formattedBookmarks = (bookmarks || []).map((bookmark: any) => {
      const bucketName = bookmark.buckets?.name || 'Uncategorized';
      const { buckets, ...rest } = bookmark;
      return {
        ...rest,
        bucketName,
      };
    });

    return NextResponse.json(formattedBookmarks, { status: 200 });
  } catch (error) {
    console.error('Bookmarks route error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
