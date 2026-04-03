/**
 * Image processor: circular crop, flag badge overlay.
 * Uses sharp for high-quality image processing with anti-aliased circles.
 *
 * Output: single 144x144 icon.
 * Flag badge: 54x54 circle, 4px internal white border, bottom-right corner (0px offset).
 */
import sharp from 'sharp';
import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FLAGS_DIR = path.join(__dirname, 'flags');

export type FlagType = 'ru' | 'kz' | 'none';

const ICON_SIZE = 144;
const BADGE_SIZE = 54; // total badge diameter including border
const BADGE_BORDER = 4; // internal white border

/**
 * Create a circular SVG mask for a given size.
 * Uses an SVG circle for perfectly anti-aliased edges.
 */
function circleMaskSvg(size: number): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="white"/>
    </svg>`,
  );
}

/**
 * Crop an image into a perfect circle with anti-aliased edges.
 */
async function circularCrop(
  imageBuffer: Buffer,
  size: number,
): Promise<Buffer> {
  // Resize to cover, then crop to square center
  const resized = await sharp(imageBuffer)
    .resize(size, size, { fit: 'cover', position: 'centre' })
    .ensureAlpha()
    .toBuffer();

  // Apply circular mask via composite
  const mask = circleMaskSvg(size);

  return sharp(resized)
    .composite([
      {
        input: mask,
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Create the flag badge: circular flag with internal white border.
 * Total size = BADGE_SIZE (54px), flag image fills the inner area
 * after subtracting border on each side.
 */
async function createFlagBadge(
  flagBuffer: Buffer,
): Promise<Buffer> {
  const innerDiameter = BADGE_SIZE - BADGE_BORDER * 2; // 46px flag area

  // Create circular flag at inner size
  const circularFlag = await circularCrop(flagBuffer, innerDiameter);

  // Create white circle background (the full badge with border)
  const whiteBorderSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BADGE_SIZE}" height="${BADGE_SIZE}">
      <circle cx="${BADGE_SIZE / 2}" cy="${BADGE_SIZE / 2}" r="${BADGE_SIZE / 2}" fill="white"/>
    </svg>`,
  );

  const whiteBg = await sharp(whiteBorderSvg).png().toBuffer();

  // Composite: white circle + flag centered on top
  return sharp(whiteBg)
    .composite([
      {
        input: circularFlag,
        left: BADGE_BORDER,
        top: BADGE_BORDER,
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Load flag PNG asset.
 */
async function loadFlag(flagType: 'ru' | 'kz'): Promise<Buffer> {
  const flagPath = path.join(FLAGS_DIR, `${flagType}.png`);
  return readFile(flagPath);
}

/**
 * Extract the dominant edge color from the logo image.
 * Samples pixels along the edges to find the color that best
 * represents the logo's background/surrounding area, so the
 * circular backdrop feels like a natural continuation.
 */
async function extractDominantColor(
  imageBuffer: Buffer,
  size: number,
): Promise<{ r: number; g: number; b: number }> {
  // Resize to the target size and get raw pixel data
  const { data, info } = await sharp(imageBuffer)
    .resize(size, size, { fit: 'cover', position: 'centre' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;

  // Sample edge pixels (top row, bottom row, left col, right col)
  // and also corners with some inset for better coverage
  const colorCounts = new Map<string, { r: number; g: number; b: number; count: number }>();

  const samplePixel = (x: number, y: number) => {
    const idx = (y * width + x) * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];

    // Skip fully transparent pixels
    if (a < 128) return;

    // Quantize to reduce noise (group similar colors)
    const qr = Math.round(r / 16) * 16;
    const qg = Math.round(g / 16) * 16;
    const qb = Math.round(b / 16) * 16;
    const key = `${qr},${qg},${qb}`;

    const existing = colorCounts.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count++;
    } else {
      colorCounts.set(key, { r, g, b, count: 1 });
    }
  };

  // Sample edges
  for (let i = 0; i < width; i++) {
    samplePixel(i, 0);                // top row
    samplePixel(i, height - 1);       // bottom row
    samplePixel(i, 1);                // near-top
    samplePixel(i, height - 2);       // near-bottom
  }
  for (let j = 0; j < height; j++) {
    samplePixel(0, j);                // left col
    samplePixel(width - 1, j);        // right col
    samplePixel(1, j);                // near-left
    samplePixel(width - 2, j);        // near-right
  }

  // Also sample the four corner regions (8x8 blocks)
  const cornerSize = Math.min(8, Math.floor(size / 4));
  for (let dy = 0; dy < cornerSize; dy++) {
    for (let dx = 0; dx < cornerSize; dx++) {
      samplePixel(dx, dy);                                      // top-left
      samplePixel(width - 1 - dx, dy);                          // top-right
      samplePixel(dx, height - 1 - dy);                         // bottom-left
      samplePixel(width - 1 - dx, height - 1 - dy);             // bottom-right
    }
  }

  // Find the most frequent color group
  let best: { r: number; g: number; b: number; count: number } | null = null;
  for (const entry of colorCounts.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }

  if (!best || best.count === 0) {
    return { r: 255, g: 255, b: 255 }; // fallback white
  }

  // Return the average color of the winning group
  return {
    r: Math.round(best.r / best.count),
    g: Math.round(best.g / best.count),
    b: Math.round(best.b / best.count),
  };
}

/**
 * Generate a single 144x144 circular icon with colored backdrop and optional flag badge.
 */
export async function generateIcon(
  logoBuffer: Buffer,
  flagType: FlagType,
): Promise<Buffer> {
  // 1. Extract dominant edge color for the backdrop
  const color = await extractDominantColor(logoBuffer, ICON_SIZE);

  // 2. Create colored circular backdrop
  const backdropSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_SIZE}" height="${ICON_SIZE}">
      <circle cx="${ICON_SIZE / 2}" cy="${ICON_SIZE / 2}" r="${ICON_SIZE / 2}" fill="rgb(${color.r},${color.g},${color.b})"/>
    </svg>`,
  );
  let icon = await sharp(backdropSvg).png().toBuffer();

  // 3. Resize logo to fit inside the circle with some padding (80% of icon size)
  const logoPadded = Math.round(ICON_SIZE * 0.75);
  const logoOffset = Math.round((ICON_SIZE - logoPadded) / 2);

  const logoResized = await sharp(logoBuffer)
    .resize(logoPadded, logoPadded, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .toBuffer();

  // 4. Composite logo onto backdrop
  icon = await sharp(icon)
    .composite([
      {
        input: logoResized,
        left: logoOffset,
        top: logoOffset,
      },
    ])
    .png()
    .toBuffer();

  // 5. Apply circular mask to make it a perfect circle
  const mask = circleMaskSvg(ICON_SIZE);
  icon = await sharp(icon)
    .composite([
      {
        input: mask,
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();

  // 6. Add flag badge if needed
  if (flagType !== 'none') {
    const flagBuffer = await loadFlag(flagType);
    const badge = await createFlagBadge(flagBuffer);

    const badgeLeft = ICON_SIZE - BADGE_SIZE;
    const badgeTop = ICON_SIZE - BADGE_SIZE;

    icon = await sharp(icon)
      .composite([
        {
          input: badge,
          left: badgeLeft,
          top: badgeTop,
        },
      ])
      .png()
      .toBuffer();
  }

  return icon;
}
