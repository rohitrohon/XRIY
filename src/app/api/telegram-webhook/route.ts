import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { extractContent } from '@/lib/extractor';
import { generateEmbedding, classifyBookmark, generateRAGResponse } from '@/lib/ai';
import { sendTelegramMessage } from '@/lib/telegram';

// Helper to run background tasks safely in Node.js
function runInBackground(promise: Promise<any>) {
  promise.catch((error) => {
    console.error('Error in background execution task:', error);
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = body.message;

    if (!message) {
      return NextResponse.json({ status: 'no message' }, { status: 200 });
    }

    const authorizedId = process.env.MY_TELEGRAM_USER_ID;
    const senderId = String(message.from?.id);

    // 1. Security Firewall: Verify Telegram Sender ID
    if (!authorizedId || senderId !== authorizedId) {
      console.warn(`🔒 [Security] Unauthorized message attempt from Telegram ID: ${senderId}`);
      // Return 200 to prevent Telegram from retrying the webhook
      return NextResponse.json({ error: 'Unauthorized Gateway' }, { status: 200 });
    }

    const text: string = message.text || '';
    const chatId = message.chat.id;

    // 2. Identify URL Links in Message
    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const foundUrls = text.match(urlRegex);

    if (foundUrls) {
      const activeUrl = foundUrls[0];
      
      // Send immediate feedback so the user knows the bot is working
      await sendTelegramMessage(
        chatId,
        '🔍 *Parsing link, extracting intelligence...*\nThis will take a few seconds.',
        'Markdown'
      );

      // Trigger ingestion process asynchronously to avoid Telegram webhook timeout
      runInBackground(processLinkIngestion(activeUrl, senderId, chatId));
    } 
    // 3. Handle Special Commands
    else if (text.startsWith('/')) {
      await handleBotCommand(text, senderId, chatId);
    } 
    // 4. Fallback to Natural Language RAG Q&A
    else {
      // Send a brief typing indicator / status message
      await sendTelegramMessage(chatId, '🤖 *Searching XRIY...*', 'Markdown');
      runInBackground(handleAgentChatQuery(text, senderId, chatId));
    }

    return NextResponse.json({ status: 'ok' }, { status: 200 });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * Executes the full content scraping, embedding, classification, and database insertion.
 */
async function processLinkIngestion(url: string, userId: string, chatId: number) {
  if (!supabase) {
    await sendTelegramMessage(chatId, '❌ *Database connection error.* Please configure your Supabase variables.');
    return;
  }

  try {
    // A. Check if the bookmark already exists
    const { data: existingBookmark } = await supabase
      .from('bookmarks')
      .select('id, title')
      .eq('user_telegram_id', userId)
      .eq('source_url', url)
      .maybeSingle();

    if (existingBookmark) {
      await sendTelegramMessage(
        chatId,
        `💡 *Already Saved!*\nThis link is already in XRIY:\n\n_"${existingBookmark.title}"_\n\nOpen your web dashboard to review it!`,
        'Markdown'
      );
      return;
    }

    // B. Extract content from the URL
    const extracted = await extractContent(url);

    // C. Fetch all existing buckets for this user to help the AI categorize
    const { data: buckets } = await supabase
      .from('buckets')
      .select('name')
      .eq('user_telegram_id', userId);
    
    const existingBucketNames = buckets?.map((b) => b.name) || [];

    // D. Classify bucket and generate summary
    const aiClassification = await classifyBookmark(
      extracted.title,
      extracted.extractedText,
      existingBucketNames,
      userId // Pass userId for dynamic few-shot learning
    );

    // E. Find or create the bucket
    let bucketId: string | null = null;
    const bucketName = aiClassification.bucket.trim();

    const { data: bucketRecord } = await supabase
      .from('buckets')
      .select('id')
      .eq('user_telegram_id', userId)
      .eq('name', bucketName)
      .maybeSingle();

    if (bucketRecord) {
      bucketId = bucketRecord.id;
    } else {
      // Create new bucket
      const { data: newBucket, error: bucketError } = await supabase
        .from('buckets')
        .insert({
          user_telegram_id: userId,
          name: bucketName,
        })
        .select('id')
        .single();

      if (bucketError) {
        console.error('Failed to create bucket:', bucketError);
      } else {
        bucketId = newBucket.id;
      }
    }

    // F. Generate semantic text vector embeddings
    // Embed the title + summary + first part of text for high-quality retrieval
    const textToEmbed = `${extracted.title}\nSummary: ${aiClassification.summary}\nContent: ${extracted.extractedText.substring(0, 1500)}`;
    const embedding = await generateEmbedding(textToEmbed);

    // G. Write bookmark ledger entry
    const { error: insertError } = await supabase.from('bookmarks').insert({
      user_telegram_id: userId,
      source_url: url,
      platform: extracted.platform,
      title: extracted.title,
      extracted_text: extracted.extractedText,
      user_notes: aiClassification.summary, // default notes to the AI summary
      bucket_id: bucketId,
      text_embedding: embedding,
    });

    if (insertError) {
      throw insertError;
    }

    // H. Push success confirmation to Telegram
    const dashboardUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const successMsg = `🧠 *XRIY Ingested!*

*Title:* ${extracted.title}
*Platform:* ${extracted.platform}
*Bucket:* #${bucketName}

*AI Summary:* ${aiClassification.summary}

🌐 [View Web Dashboard](${dashboardUrl})`;

    await sendTelegramMessage(chatId, successMsg, 'Markdown');
  } catch (error: any) {
    console.error('Error during link ingestion:', error);
    await sendTelegramMessage(
      chatId,
      `❌ *Ingestion Failed*\nCould not process the link: ${url}\n\n_Error: ${error.message || error}_`,
      'Markdown'
    );
  }
}

/**
 * Handles special slash commands like /start and /login
 */
async function handleBotCommand(command: string, userId: string, chatId: number) {
  if (command === '/start') {
    const welcomeMsg = `🧠 *Welcome to your AI XRIY!* 

This system acts as a personal Knowledge Management (PKM) vault.

*Commands:*
• Send any link (Reddit, YouTube, Instagram, X/Twitter, or Web articles) to automatically scrape, summarize, categorize, embed, and archive it.
• Ask any question (e.g., _"What did that YouTube video say about React?"_ or _"Show me coffee guides I saved"_) to semantically query your vault.
• Type \`/login\` to receive a secure OTP PIN for logging into your web dashboard.
• Type \`/clear\` to clean your chat screen and push old logs out of view.`;

    await sendTelegramMessage(chatId, welcomeMsg, 'Markdown');
    return;
  }

  if (command === '/clear') {
    // A clever developer workaround: send a long spacer of blank lines to push
    // old chat history up out of view, simulating a cleared screen in Telegram!
    const spacer = '\n'.repeat(60) + '🧹 *XRIY Chat Screen Cleared!*';
    await sendTelegramMessage(chatId, spacer, 'Markdown');
    return;
  }

  if (command === '/login') {
    if (!supabase) {
      await sendTelegramMessage(chatId, '❌ *Database connection error.* Configure your Supabase credentials.');
      return;
    }

    // Generate a 6-digit PIN
    const pin = Math.floor(100000 + Math.random() * 900000).toString();
    // Set 5 minutes expiry
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    try {
      // Clear any older pins for security
      await supabase.from('auth_pins').delete().eq('user_telegram_id', userId);

      // Insert new PIN
      const { error } = await supabase.from('auth_pins').insert({
        user_telegram_id: userId,
        pin_code: pin,
        expires_at: expiresAt,
      });

      if (error) throw error;

      const otpMsg = `🔐 *Web Dashboard Authentication*

Your one-time login PIN is:
\`${pin}\`

It is valid for the next *5 minutes*.
Enter this PIN alongside your Telegram User ID (\`${userId}\`) on the web dashboard to access XRIY.`;

      await sendTelegramMessage(chatId, otpMsg, 'Markdown');
    } catch (error) {
      console.error('Error generating auth PIN:', error);
      await sendTelegramMessage(chatId, '❌ *Authentication Failed.*\nCould not generate a secure PIN.');
    }
    return;
  }

  await sendTelegramMessage(chatId, `❓ *Unknown Command:* ${command}\nType \`/start\` for help.`, 'Markdown');
}

/**
 * Performs vector similarity search and synthesizes an answer using the AI RAG engine.
 */
async function handleAgentChatQuery(query: string, userId: string, chatId: number) {
  if (!supabase) {
    await sendTelegramMessage(chatId, '❌ *Database connection error.* Please configure your Supabase variables.');
    return;
  }

  try {
    // 1. Convert the query text into a vector embedding
    const queryEmbedding = await generateEmbedding(query);

    // 2. Perform Cosine Similarity vector search via Supabase RPC
    const { data: matchedBookmarks, error: rpcError } = await supabase.rpc('match_bookmarks', {
      query_embedding: queryEmbedding,
      match_threshold: 0.25, // Match relevant items
      match_count: 5,        // Get top 5 matches
      p_user_telegram_id: userId,
    });

    if (rpcError) {
      throw rpcError;
    }

    // 3. Construct context matrix and synthesize RAG response
    const answer = await generateRAGResponse(query, matchedBookmarks || []);

    // 4. Push final reply to Telegram
    await sendTelegramMessage(chatId, answer, 'Markdown');
  } catch (error: any) {
    console.error('Error processing chat query:', error);
    await sendTelegramMessage(
      chatId,
      `❌ *Query Processing Failed*\nCould not retrieve answers from XRIY.\n\n_Error: ${error.message || error}_`,
      'Markdown'
    );
  }
}
