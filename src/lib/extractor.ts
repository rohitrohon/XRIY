import * as cheerio from 'cheerio';
import { convert } from 'html-to-text';

export interface ExtractedContent {
  title: string;
  extractedText: string;
  platform: string;
  sourceUrl: string;
}

// Standard browser User-Agent to prevent bot blockages
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export async function extractContent(url: string): Promise<ExtractedContent> {
  const platform = detectPlatform(url);
  console.log(`Ingesting link: ${url} (Detected platform: ${platform})`);

  try {
    switch (platform) {
      case 'Reddit':
        return await extractReddit(url);
      case 'YouTube':
        return await extractYouTube(url);
      case 'X':
        return await extractX(url);
      case 'Instagram':
        return await extractInstagram(url);
      default:
        return await extractGeneral(url);
    }
  } catch (error) {
    console.error(`Extraction failed for ${url}:`, error);
    // Absolute fallback: return the URL and basic title
    return {
      title: `Saved Link: ${new URL(url).hostname}`,
      extractedText: `Could not auto-extract content from ${url}. Platform may require authentication or scraper was blocked.`,
      platform: platform,
      sourceUrl: url
    };
  }
}

function detectPlatform(url: string): string {
  const hostname = new URL(url).hostname.toLowerCase();
  if (hostname.includes('reddit.com') || hostname.includes('redd.it')) return 'Reddit';
  if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) return 'YouTube';
  if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'X';
  if (hostname.includes('instagram.com')) return 'Instagram';
  return 'Web';
}

// Rotated list of active, public Redlib scraper proxies.
// If one instance is down or blocked, the scraper automatically falls back to the next.
const REDLIB_INSTANCES = [
  'https://redlib.perennialte.ch',
  'https://redlib.r4fo.com',
  'https://redlib.cow.rip',
  'https://redlib.privacyredirect.com'
];

// 1. Reddit Ingestor (Bypasses API blocks & JS verification challenges!)
async function extractReddit(url: string): Promise<ExtractedContent> {
  let targetUrl = url;
  
  // A. Resolve short redirect links (/s/ format) using manual redirect tracking.
  // This extracts the redirect location header without triggering the JS challenge block.
  if (url.includes('/s/')) {
    try {
      const redirectRes = await fetch(url, {
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'manual'
      });
      const location = redirectRes.headers.get('location');
      if (location) {
        targetUrl = location;
        console.log(`Resolved Reddit redirect: ${url} -> ${targetUrl}`);
      }
    } catch (err) {
      console.error('Failed to resolve Reddit redirect location:', err);
    }
  }

  // B. Parse the post pathname (e.g. /r/Subreddit/comments/id/title)
  const parsedUrl = new URL(targetUrl);
  const pathname = parsedUrl.pathname;
  
  // Extract subreddit name for card titles
  const subredditMatch = pathname.match(/\/r\/([^\/]+)/);
  const subreddit = subredditMatch ? `r/${subredditMatch[1]}` : 'Reddit';

  // C. Try fetching the static HTML from our rotated list of Redlib proxies
  for (const instanceUrl of REDLIB_INSTANCES) {
    const redlibUrl = `${instanceUrl}${pathname}`;
    console.log(`Attempting Reddit extraction via proxy: ${redlibUrl}`);

    try {
      const response = await fetch(redlibUrl, {
        headers: { 
          'User-Agent': USER_AGENT,
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });

      if (response.ok) {
        const html = await response.text();
        const $ = cheerio.load(html);
        
        const rawTitle = $('title').text() || '';
        // Clean up title: Redlib titles look like "Post Title - r/Subreddit"
        const cleanTitle = rawTitle.split(' - r/')[0].trim() || 'Reddit Post';
        
        // Extract post body content
        const bodyText = $('.post_body').text().trim();
        
        // If we successfully scraped the title and post body, return them!
        if (bodyText) {
          console.log(`✅ Reddit extraction successful via proxy: ${instanceUrl}`);
          return {
            title: `[${subreddit}] ${cleanTitle}`,
            extractedText: bodyText,
            platform: 'Reddit',
            sourceUrl: url
          };
        }
      }
      console.warn(`⚠️ Reddit proxy returned empty content or failed (Status ${response.status}): ${instanceUrl}`);
    } catch (err) {
      console.warn(`⚠️ Reddit proxy connection failed: ${instanceUrl}`, err);
    }
  }

  // D. Fallback if all proxies fail
  throw new Error('All Redlib scraper proxies failed or were blocked by Reddit.');
}

// 2. YouTube HTML Scraper (Bypasses API quotas!)
async function extractYouTube(url: string): Promise<ExtractedContent> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT }
  });

  if (!response.ok) {
    throw new Error(`YouTube HTTP error! Status: ${response.status}`);
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  // Extract from OpenGraph tags
  const ogTitle = $('meta[property="og:title"]').attr('content') || 
                  $('title').text().replace(' - YouTube', '') || 
                  'YouTube Video';
  
  const ogDesc = $('meta[property="og:description"]').attr('content') || 
                 $('meta[name="description"]').attr('content') || 
                 '';
                 
  // Snip text at 2,500 characters to optimize token budget as per the blueprint
  const snippedDescription = ogDesc.substring(0, 2500);

  return {
    title: ogTitle,
    extractedText: snippedDescription || '[No Video Description Available]',
    platform: 'YouTube',
    sourceUrl: url
  };
}

// 3. X / Twitter Bypass Scraper (via fxtwitter.com proxy)
async function extractX(url: string): Promise<ExtractedContent> {
  // Rewrite twitter.com / x.com to fxtwitter.com to get clean server-rendered OpenGraph tags
  const fxUrl = url
    .replace('twitter.com', 'fxtwitter.com')
    .replace('x.com', 'fxtwitter.com');

  const response = await fetch(fxUrl, {
    headers: { 'User-Agent': USER_AGENT }
  });

  if (!response.ok) {
    throw new Error(`X/Twitter Proxy HTTP error! Status: ${response.status}`);
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  const ogTitle = $('meta[property="og:title"]').attr('content') || 'X Post';
  const ogDesc = $('meta[property="og:description"]').attr('content') || '';

  // Clean description: fxTwitter embeds the tweet body inside og:description
  const tweetText = ogDesc || `X.com link shared: ${url}`;

  return {
    title: ogTitle.includes('on X') ? ogTitle : `X Post: ${ogTitle}`,
    extractedText: tweetText,
    platform: 'X',
    sourceUrl: url
  };
}

// 4. Instagram Scraper (Attempts meta extraction with fallback)
async function extractInstagram(url: string): Promise<ExtractedContent> {
  // Instagram heavily redirects to login pages, but we can try to fetch it
  try {
    const response = await fetch(url, {
      headers: { 
        'User-Agent': USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });

    if (response.ok) {
      const html = await response.text();
      const $ = cheerio.load(html);
      
      const ogTitle = $('meta[property="og:title"]').attr('content') || '';
      const ogDesc = $('meta[property="og:description"]').attr('content') || '';
      
      // If we got redirected or get block pages
      if (html.includes('login') && !ogDesc) {
        return {
          title: 'Instagram Link',
          extractedText: `Instagram Post URL: ${url}\n(Content extraction restricted by Instagram login gate.)`,
          platform: 'Instagram',
          sourceUrl: url
        };
      }

      // Isolate post caption from ogDescription (strip hashtags if present)
      let caption = ogDesc || ogTitle || `Instagram Post: ${url}`;
      
      // Discard trailing hashtags prior to routing to the classifier
      caption = caption.replace(/#\w+/g, '').trim();

      return {
        title: ogTitle ? `Instagram: ${ogTitle.split(' on Instagram:')[0]}` : 'Instagram Post',
        extractedText: caption,
        platform: 'Instagram',
        sourceUrl: url
      };
    }
  } catch (e) {
    console.warn('Instagram fetch failed, falling back to link logging:', e);
  }

  return {
    title: 'Instagram Post',
    extractedText: `Instagram Link: ${url}\n(Instagram posts require scraping proxies or active session cookies to extract body text.)`,
    platform: 'Instagram',
    sourceUrl: url
  };
}

// 5. General HTML Web Scraper
async function extractGeneral(url: string): Promise<ExtractedContent> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'follow'
  });

  if (!response.ok) {
    throw new Error(`General URL HTTP error! Status: ${response.status}`);
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  // 1. Extract Title
  const ogTitle = $('meta[property="og:title"]').attr('content') || 
                  $('title').text() || 
                  new URL(url).hostname;
  
  // 2. Remove script, style, and navigation elements from body
  $('script, style, nav, footer, header, iframe, noscript').remove();

  // 3. Extract main content (prefer article, then main, then body)
  let contentHtml = $('article').html() || $('main').html() || $('body').html() || '';
  
  // 4. Convert HTML to clean text
  let plainText = convert(contentHtml, {
    wordwrap: 130,
    selectors: [
      { selector: 'a', options: { ignoreHref: true } }, // Don't print URLs for link tags
      { selector: 'img', format: 'skip' }              // Skip images
    ]
  });

  // 5. Clean up excessive whitespaces
  plainText = plainText
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Snip text if it's overly massive (e.g., 5000 characters is plenty for a summary and embedding)
  const snippedText = plainText.substring(0, 5000);

  return {
    title: ogTitle.trim(),
    extractedText: snippedText || '[Empty webpage content]',
    platform: 'Web',
    sourceUrl: url
  };
}
