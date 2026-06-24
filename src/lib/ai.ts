import { OpenAI } from 'openai';
import { GoogleGenAI } from '@google/genai';
import { supabase } from './supabase';

const openAiKey = process.env.OPENAI_API_KEY;
const geminiKey = process.env.GEMINI_API_KEY;

// 1. Initialize Clients
let openai: OpenAI | null = null;
let gemini: GoogleGenAI | null = null;

if (openAiKey && openAiKey.trim() !== '' && !openAiKey.includes('your-openai-api-key')) {
  openai = new OpenAI({ apiKey: openAiKey });
} else if (geminiKey && geminiKey.trim() !== '' && !geminiKey.includes('your-gemini-api-key')) {
  gemini = new GoogleGenAI({ apiKey: geminiKey });
}

export type AiProvider = 'openai' | 'gemini' | 'mock';

export const getAiProvider = (): AiProvider => {
  if (openai) return 'openai';
  if (gemini) return 'gemini';
  return 'mock';
};

// 2. Generate Vector Embeddings (Target: 1536 dimensions)
export async function generateEmbedding(text: string): Promise<number[]> {
  const provider = getAiProvider();
  const cleanedText = text.replace(/\n/g, ' ').substring(0, 8000); // Clean and truncate

  try {
    if (provider === 'openai' && openai) {
      const response = await openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: cleanedText,
      });
      return response.data[0].embedding;
    } 
    
    if (provider === 'gemini' && gemini) {
      const response = await gemini.models.embedContent({
        model: 'gemini-embedding-2',
        contents: cleanedText,
      });
      
      const values = response?.embedding?.values;
      if (!values) {
        throw new Error('Gemini embedding response does not contain values. The API may be unavailable.');
      }
      
      // Mathematically sound padding: Gemini embeddings are 768 dimensions.
      // Padding with 768 zeros keeps it at 1536 dimensions for the pgvector schema.
      // Cosine similarity remains mathematically identical:
      // dot_product(A, B) and vector magnitudes are unaffected by trailing zero coordinates.
      if (values.length === 768) {
        const padded = new Array(1536).fill(0);
        for (let i = 0; i < 768; i++) {
          padded[i] = values[i];
        }
        return padded;
      }
      
      return values;
    }
  } catch (error) {
    console.error(`AI Embedding Error [${provider}]:`, error);
  }

  // Mock Fallback: return a deterministic/random 1536-dimension normalized vector
  console.warn('⚠️ Running in Mock AI Embedding mode. Returning simulated vector.');
  const mockVector = new Array(1536).fill(0).map(() => Math.random() - 0.5);
  // Normalize vector to magnitude 1
  const magnitude = Math.sqrt(mockVector.reduce((sum, val) => sum + val * val, 0));
  return mockVector.map(val => val / (magnitude || 1));
}

// 3. Categorize & Summarize Ingested Link
export async function classifyBookmark(
  title: string,
  extractedText: string,
  existingBuckets: string[],
  userId?: string
): Promise<{ bucket: string; summary: string }> {
  const provider = getAiProvider();
  const docSnippet = extractedText.substring(0, 3000);
  
  // Dynamic Few-Shot Learning: Query database for user's past categorization choices
  let classificationExamplesStr = '';
  if (userId && supabase) {
    try {
      const { data: examples } = await supabase
        .from('bookmarks')
        .select('title, user_notes, buckets(name)')
        .eq('user_telegram_id', userId)
        .not('bucket_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(5);

      if (examples && examples.length > 0) {
        classificationExamplesStr = examples.map((ex: any) => {
          const bName = ex.buckets?.name || 'Uncategorized';
          const snippet = ex.user_notes ? ex.user_notes.substring(0, 150) : 'No summary';
          return `- Content Title: "${ex.title}"\n  Summary/Notes: "${snippet}"\n  User-Assigned Category: "${bName}"`;
        }).join('\n');
      }
    } catch (dbErr) {
      console.warn('Could not fetch historical examples for in-context learning:', dbErr);
    }
  }

  let fewShotContext = '';
  if (classificationExamplesStr) {
    fewShotContext = `

Here are real examples of how this user has manually classified content in their library. 
You MUST learn their personal classification style, preferences, and category logic from these examples, and match their choices when categorizing the new content:
${classificationExamplesStr}`;
  }
  
  const systemPrompt = `You are a Knowledge Ingestion Classifier for a personal "XRIY" knowledge vault.
Your job is to read an article/content snippet and return two items:
1. "bucket": A single-word or short phrase category (e.g., "Technology", "Recipes", "Finance", "Health", "Fitness", "Design").
   - You MUST try to match one of the existing buckets if it fits: ${JSON.stringify(existingBuckets)}.
   - If none of the existing buckets fit, invent a new, high-level, clean bucket name.
2. "summary": A concise 1-to-2 sentence summary of what the content is about.

You MUST respond ONLY with a valid JSON object matching this schema:
{
  "bucket": "string",
  "summary": "string"
}${fewShotContext}

Do not include markdown blocks, backticks, or extra commentary.`;

  const userContent = `Title: ${title}\nContent Snippet:\n${docSnippet}`;

  try {
    if (provider === 'openai' && openai) {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ],
        response_format: { type: 'json_object' }
      });
      
      const content = response.choices[0].message.content || '{}';
      return JSON.parse(content);
    }

    if (provider === 'gemini' && gemini) {
      const response = await gemini.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `${systemPrompt}\n\nUser Request:\n${userContent}`,
        config: {
          responseMimeType: 'application/json',
        }
      });

      const content = response.text || '{}';
      return JSON.parse(content);
    }
  } catch (error) {
    console.error(`AI Classification Error [${provider}]:`, error);
  }

  // Mock Fallback
  console.warn('⚠️ Running in Mock AI Classification mode. Returning simulated categories.');
  const defaultBuckets = ['Technology', 'Productivity', 'Recipes', 'Finance', 'General'];
  const matchedBucket = existingBuckets.length > 0 
    ? existingBuckets[Math.floor(Math.random() * existingBuckets.length)]
    : defaultBuckets[Math.floor(Math.random() * defaultBuckets.length)];
    
  return {
    bucket: matchedBucket,
    summary: `This is a mock summary for "${title || 'Untitled Bookmarks'}". Provide your API keys in .env.local to enable real AI processing.`
  };
}

// 4. RAG Chat Engine (Natural Language Q&A over bookmarks)
export async function generateRAGResponse(
  query: string,
  contextBookmarks: any[]
): Promise<string> {
  const provider = getAiProvider();
  
  // Format retrieved bookmarks as context
  const contextStr = contextBookmarks.map((bookmark, idx) => {
    return `[Bookmark #${idx + 1}]
Title: ${bookmark.title}
Platform: ${bookmark.platform}
URL: ${bookmark.source_url}
AI Summary: ${bookmark.user_notes || bookmark.extracted_text ? bookmark.extracted_text.substring(0, 1000) : 'No description'}
Notes: ${bookmark.user_notes || 'None'}
---`;
  }).join('\n\n');

  const systemPrompt = `You are the Chat Agent of a Personal "XRIY" Knowledge Management System.
The user is asking a question about their saved bookmarks.
Below is the context retrieved from their personal library of saved links (Reddit, YouTube, Instagram, X, etc.) using semantic search.

Use the provided context to answer the user's question accurately. 
If the context does not contain the answer, politely tell them that you couldn't find the information in their current bookmarks but answer to the best of your knowledge based on general facts if relevant, making it clear what is from their library and what is general knowledge.

Keep your response engaging, concise, and formatted in clean Markdown. Refer to the bookmark titles or URLs when referencing facts from their library.

Context from User's XRIY:
${contextStr || 'No bookmarks matched this query.'}`;

  try {
    if (provider === 'openai' && openai) {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: query }
        ]
      });
      return response.choices[0].message.content || 'No response generated.';
    }

    if (provider === 'gemini' && gemini) {
      const response = await gemini.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `${systemPrompt}\n\nUser Question:\n${query}`,
      });
      return response.text || 'No response generated.';
    }
  } catch (error) {
    console.error(`AI RAG Error [${provider}]:`, error);
  }

  // Mock Fallback
  return `🤖 **[Mock AI Agent]** You asked: "${query}"
  
Here is a simulated response. To enable actual semantic retrieval and Q&A over your saved articles, please configure ` + "`OPENAI_API_KEY`" + ` or ` + "`GEMINI_API_KEY`" + ` in your ` + "`.env.local`" + ` file.
  
*Simulated Context Match:*
Matched ${contextBookmarks.length} bookmarks.
${contextBookmarks.map((b, i) => `- [${b.title}](${b.source_url}) (Similarity: ${Math.round((b.similarity || 0.85) * 100)}%)`).join('\n')}`;
}
