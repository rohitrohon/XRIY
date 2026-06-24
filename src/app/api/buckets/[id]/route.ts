import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getUserIdFromRequest } from '@/lib/auth';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!supabase) {
    return NextResponse.json({ error: 'Database connection unconfigured' }, { status: 500 });
  }

  try {
    const userId = getUserIdFromRequest(req);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Await params in Next.js 15
    const { id: bucketToDeleteId } = await params;

    // 1. Fetch the bucket to delete and verify ownership
    const { data: bucketToDelete, error: fetchError } = await supabase
      .from('buckets')
      .select('name')
      .eq('id', bucketToDeleteId)
      .eq('user_telegram_id', userId)
      .maybeSingle();

    if (fetchError) {
      console.error('Error fetching bucket to delete:', fetchError);
      return NextResponse.json({ error: 'Database lookup error' }, { status: 500 });
    }

    if (!bucketToDelete) {
      return NextResponse.json({ error: 'Category not found or access denied.' }, { status: 404 });
    }

    // UX Safeguard: Prevent deleting the "General" fallback category itself
    if (bucketToDelete.name.toLowerCase() === 'general') {
      return NextResponse.json({ error: 'The fallback "General" category cannot be deleted.' }, { status: 400 });
    }

    // 2. Find or create the permanent "General" fallback bucket
    let generalBucketId = '';
    const { data: existingGeneralBucket, error: genError } = await supabase
      .from('buckets')
      .select('id')
      .eq('user_telegram_id', userId)
      .eq('name', 'General')
      .maybeSingle();

    if (genError) {
      throw genError;
    }

    if (existingGeneralBucket) {
      generalBucketId = existingGeneralBucket.id;
    } else {
      // Create the General bucket on the fly
      const { data: newGeneralBucket, error: createGenError } = await supabase
        .from('buckets')
        .insert({
          user_telegram_id: userId,
          name: 'General'
        })
        .select('id')
        .single();

      if (createGenError) {
        throw createGenError;
      }
      generalBucketId = newGeneralBucket.id;
    }

    // 3. Move all bookmarks in the deleted bucket to the "General" bucket
    const { error: updateError } = await supabase
      .from('bookmarks')
      .update({ bucket_id: generalBucketId })
      .eq('bucket_id', bucketToDeleteId)
      .eq('user_telegram_id', userId);

    if (updateError) {
      console.error('Error migrating bookmarks to General:', updateError);
      return NextResponse.json({ error: 'Failed to migrate bookmarks to General' }, { status: 500 });
    }

    // 4. Delete the target bucket
    const { error: deleteError } = await supabase
      .from('buckets')
      .delete()
      .eq('id', bucketToDeleteId)
      .eq('user_telegram_id', userId);

    if (deleteError) {
      console.error('Error deleting bucket:', deleteError);
      return NextResponse.json({ error: 'Failed to delete category' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Category deleted, contents moved to General.',
      generalBucketId: generalBucketId
    }, { status: 200 });

  } catch (error) {
    console.error('Bucket DELETE error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
