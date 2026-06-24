import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getUserIdFromRequest } from '@/lib/auth';
import { generateEmbedding, getAiProvider } from '@/lib/ai';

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
    const query = searchParams.get('q') || '';
    const searchType = searchParams.get('type') || 'hybrid'; // semantic, keyword, hybrid
    const bucketId = searchParams.get('bucketId');

    if (!query.trim()) {
      return NextResponse.json([], { status: 200 });
    }

    let semanticResults: any[] = [];
    let keywordResults: any[] = [];
    const aiProvider = getAiProvider();

    // 1. Run Semantic Vector Search (if requested and AI keys are available)
    if ((searchType === 'semantic' || searchType === 'hybrid') && aiProvider !== 'mock') {
      try {
        const queryEmbedding = await generateEmbedding(query);
        const { data, error } = await supabase.rpc('match_bookmarks', {
          query_embedding: queryEmbedding,
          match_threshold: 0.2, // capture relatively similar items
          match_count: 15,
          p_user_telegram_id: userId
        });

        if (!error && data) {
          semanticResults = data;
        } else {
          console.error('Semantic search RPC error:', error);
        }
      } catch (e) {
        console.error('Semantic search generation error:', e);
      }
    }

    // 2. Run Traditional Keyword Search (if requested or as a fallback/hybrid component)
    if (searchType === 'keyword' || searchType === 'hybrid' || aiProvider === 'mock') {
      try {
        // Query title, notes, and body text using ILIKE
        let dbQuery = supabase
          .from('bookmarks')
          .select('*, buckets(name)')
          .eq('user_telegram_id', userId)
          .or(`title.ilike.%${query}%,extracted_text.ilike.%${query}%,user_notes.ilike.%${query}%`);

        if (bucketId && bucketId !== 'all') {
          dbQuery = dbQuery.eq('bucket_id', bucketId);
        }

        const { data, error } = await dbQuery.limit(15);

        if (!error && data) {
          keywordResults = data.map((bookmark: any) => {
            const bucketName = bookmark.buckets?.name || 'Uncategorized';
            const { buckets, ...rest } = bookmark;
            return {
              ...rest,
              bucketName,
              similarity: 0.5 // Default/neutral similarity score for keyword matches
            };
          });
        } else {
          console.error('Keyword search DB error:', error);
        }
      } catch (e) {
        console.error('Keyword search processing error:', e);
      }
    }

    // 3. Merge, De-duplicate, and Rank Results
    const mergedMap = new Map<string, any>();

    // Add semantic results first (which have real similarity scores)
    for (const item of semanticResults) {
      // Fetch the bucket name for semantic results (since match_bookmarks RPC returns raw table fields)
      // To keep it high performance, we will fetch bucket name in a single map or just let the client handle it,
      // but let's resolve it here. We can fetch the bucket name by querying buckets table, or doing a quick join.
      // To remain fast, let's grab the bucket details.
      let bucketName = 'Uncategorized';
      if (item.bucket_id) {
        const { data: b } = await supabase.from('buckets').select('name').eq('id', item.bucket_id).maybeSingle();
        if (b) bucketName = b.name;
      }
      
      mergedMap.set(item.id, {
        ...item,
        bucketName,
        searchMethod: 'semantic'
      });
    }

    // Add keyword results. If already present from semantic search, boost similarity!
    for (const item of keywordResults) {
      if (mergedMap.has(item.id)) {
        const existing = mergedMap.get(item.id);
        // Boost similarity score slightly if it matched both semantically and textually
        existing.similarity = Math.min(1.0, (existing.similarity || 0) + 0.05);
        existing.searchMethod = 'hybrid';
      } else {
        mergedMap.set(item.id, {
          ...item,
          searchMethod: 'keyword'
        });
      }
    }

    // Convert map to array and sort by similarity score (highest first)
    let finalResults = Array.from(mergedMap.values());
    finalResults.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));

    // Apply bucket filter on merged results if needed (in case semantic search fetched items outside bucket)
    if (bucketId && bucketId !== 'all') {
      finalResults = finalResults.filter(item => item.bucket_id === bucketId);
    }

    return NextResponse.json(finalResults, { status: 200 });
  } catch (error) {
    console.error('Search API route error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
