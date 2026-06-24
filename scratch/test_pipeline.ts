import { extractContent } from '../src/lib/extractor';
import { generateEmbedding, classifyBookmark, generateRAGResponse, getAiProvider } from '../src/lib/ai';

async function runVerification() {
  console.log('🏁 Starting Personal AI Second Brain Pipeline Verification...\n');
  console.log(`🤖 Detected AI Provider: ${getAiProvider().toUpperCase()}`);
  console.log('--------------------------------------------------\n');

  // Test Case 1: YouTube Ingestion
  const ytUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  console.log(`📡 [Test 1] Simulating Ingestion for YouTube: ${ytUrl}...`);
  try {
    const ytExtracted = await extractContent(ytUrl);
    console.log('✅ Extraction Successful!');
    console.log(`   Title: "${ytExtracted.title}"`);
    console.log(`   Platform: ${ytExtracted.platform}`);
    console.log(`   Text Snippet (150 chars): "${ytExtracted.extractedText.substring(0, 150)}..."`);
    
    console.log('\n🧠 Classifying & Summarizing with AI...');
    const ytClassified = await classifyBookmark(ytExtracted.title, ytExtracted.extractedText, ['Music', 'Technology']);
    console.log('✅ Classification Successful!');
    console.log(`   Assigned Bucket: #${ytClassified.bucket}`);
    console.log(`   AI Summary: "${ytClassified.summary}"`);

    console.log('\n📐 Generating 1536-Dimensional Embedding...');
    const ytEmbedding = await generateEmbedding(ytExtracted.extractedText);
    console.log('✅ Embedding Generated!');
    console.log(`   Vector Dimensions: ${ytEmbedding.length}`);
    console.log(`   Vector Sample (first 5 elements): [${ytEmbedding.slice(0, 5).map(v => v.toFixed(4)).join(', ')}]`);
  } catch (error) {
    console.error('❌ YouTube Ingestion Test Failed:', error);
  }

  console.log('\n--------------------------------------------------\n');

  // Test Case 2: Reddit Ingestion
  const redditUrl = 'https://www.reddit.com/r/javascript/comments/18jxlvj/askjs_what_are_you_building_with_node_lately/';
  console.log(`📡 [Test 2] Simulating Ingestion for Reddit: ${redditUrl}...`);
  try {
    const redditExtracted = await extractContent(redditUrl);
    console.log('✅ Extraction Successful!');
    console.log(`   Title: "${redditExtracted.title}"`);
    console.log(`   Platform: ${redditExtracted.platform}`);
    console.log(`   Text Snippet (150 chars): "${redditExtracted.extractedText.substring(0, 150)}..."`);

    console.log('\n🧠 Classifying & Summarizing with AI...');
    const redditClassified = await classifyBookmark(redditExtracted.title, redditExtracted.extractedText, ['Music', 'Technology', 'Software']);
    console.log('✅ Classification Successful!');
    console.log(`   Assigned Bucket: #${redditClassified.bucket}`);
    console.log(`   AI Summary: "${redditClassified.summary}"`);
  } catch (error) {
    console.error('❌ Reddit Ingestion Test Failed:', error);
    console.log('⚠️ (Reddit may have blocked the request. This is normal if executed too frequently from standard server IPs.)');
  }

  console.log('\n--------------------------------------------------\n');

  // Test Case 3: RAG Conversational Q&A Agent
  console.log('💬 [Test 3] Simulating Semantic Search & RAG Chat Query...');
  const userQuery = 'What did I save about music or video projects?';
  const mockMatchedBookmarks = [
    {
      title: 'Rick Astley - Never Gonna Give You Up (Official Music Video)',
      platform: 'YouTube',
      source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      extracted_text: 'The official music video for Rick Astley - Never Gonna Give You Up. A legendary pop song released in 1987.',
      user_notes: 'Saved music video. A classic piece of internet history.',
      similarity: 0.89
    }
  ];

  try {
    console.log(`   User Query: "${userQuery}"`);
    console.log(`   Mock Retrieval matched ${mockMatchedBookmarks.length} item.`);
    
    const ragResponse = await generateRAGResponse(userQuery, mockMatchedBookmarks);
    console.log('\n🤖 Chat Agent Response:\n');
    console.log(ragResponse);
  } catch (error) {
    console.error('❌ RAG Agent Query Test Failed:', error);
  }

  console.log('\n🎉 Verification Complete!');
}

runVerification();
