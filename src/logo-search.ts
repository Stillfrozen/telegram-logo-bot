/**
 * Logo search via DuckDuckGo image search.
 * Scrapes DDG's JSON image API (no API key needed).
 */

const DDG_URL = 'https://duckduckgo.com/';
const DDG_IMAGES_URL = 'https://duckduckgo.com/i.js';

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: 'https://duckduckgo.com/',
};

/**
 * Get the VQD token needed for DDG image search.
 */
async function getVqd(query: string): Promise<string> {
  const url = `${DDG_URL}?q=${encodeURIComponent(query)}&ia=images&iax=images`;
  const resp = await fetch(url, { headers: HEADERS });
  const html = await resp.text();

  // Extract vqd token from the page
  const vqdMatch = html.match(/vqd=["']([^"']+)["']/);
  if (vqdMatch) return vqdMatch[1];

  // Alternative pattern
  const vqdMatch2 = html.match(/vqd=([\d-]+)/);
  if (vqdMatch2) return vqdMatch2[1];

  throw new Error('Could not extract VQD token from DuckDuckGo');
}

interface DDGImageResult {
  image: string;
  thumbnail: string;
  title: string;
  width: number;
  height: number;
}

/**
 * Search DuckDuckGo for images and return up to `count` image URLs.
 */
export async function searchLogos(
  companyName: string,
  count = 3,
): Promise<string[]> {
  const query = `${companyName} logo transparent png`;

  try {
    const vqd = await getVqd(query);

    const params = new URLSearchParams({
      l: 'us-en',
      o: 'json',
      q: query,
      vqd,
      f: ',,,,,',
      p: '1',
    });

    const resp = await fetch(`${DDG_IMAGES_URL}?${params.toString()}`, {
      headers: HEADERS,
    });
    const data = (await resp.json()) as { results?: DDGImageResult[] };

    if (!data.results || data.results.length === 0) {
      return [];
    }

    // Filter for reasonable images (not tiny, not huge)
    const filtered = data.results
      .filter((r) => r.width >= 64 && r.height >= 64 && r.width <= 4000)
      .slice(0, count * 2); // grab extras in case some fail to download

    const urls = filtered.map((r) => r.image).slice(0, count);
    return urls;
  } catch (error) {
    console.error(
      'DuckDuckGo search failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return [];
  }
}

/**
 * Download an image from URL and return the buffer.
 * Returns null if download fails or result is not an image.
 */
export async function downloadImage(url: string): Promise<Buffer | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    const resp = await fetch(url, {
      headers: { 'User-Agent': HEADERS['User-Agent'] },
      signal: controller.signal,
      redirect: 'follow',
    });

    clearTimeout(timeout);

    if (!resp.ok) return null;

    const contentType = resp.headers.get('content-type') ?? '';
    if (
      !contentType.startsWith('image/') &&
      !contentType.includes('octet-stream')
    ) {
      return null;
    }

    const arrayBuf = await resp.arrayBuffer();
    const buf = Buffer.from(arrayBuf);

    // Minimum sanity check: at least 100 bytes
    if (buf.length < 100) return null;

    return buf;
  } catch {
    return null;
  }
}
