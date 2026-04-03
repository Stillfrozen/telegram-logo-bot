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
 * Generate a single 144x144 circular icon with optional flag badge.
 */
export async function generateIcon(
  logoBuffer: Buffer,
  flagType: FlagType,
): Promise<Buffer> {
  // Create circular logo
  let icon = await circularCrop(logoBuffer, ICON_SIZE);

  // Add flag badge if needed
  if (flagType !== 'none') {
    const flagBuffer = await loadFlag(flagType);
    const badge = await createFlagBadge(flagBuffer);

    const badgeLeft = ICON_SIZE - BADGE_SIZE; // 144 - 54 = 90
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
