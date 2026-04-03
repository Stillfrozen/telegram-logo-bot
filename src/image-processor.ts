/**
 * Image processor: circular crop, flag badge overlay, multi-size export.
 * Uses sharp for high-quality image processing with anti-aliased circles.
 */
import sharp from 'sharp';
import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FLAGS_DIR = path.join(__dirname, 'flags');

export type FlagType = 'ru' | 'kz' | 'none';

interface IconSizeConfig {
  size: number;
  badgeDiameter: number;
  badgeBorder: number;
}

// Size configurations for each output
const SIZE_CONFIGS: IconSizeConfig[] = [
  { size: 128, badgeDiameter: 24, badgeBorder: 2 },
  { size: 64, badgeDiameter: 12, badgeBorder: 1 },
  { size: 32, badgeDiameter: 6, badgeBorder: 1 },
];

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
 * Create the flag badge: circular flag with white border.
 */
async function createFlagBadge(
  flagBuffer: Buffer,
  diameter: number,
  border: number,
): Promise<Buffer> {
  const totalSize = diameter + border * 2;

  // Create circular flag
  const circularFlag = await circularCrop(flagBuffer, diameter);

  // Create white circle background (the border)
  const whiteBorderSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalSize}" height="${totalSize}">
      <circle cx="${totalSize / 2}" cy="${totalSize / 2}" r="${totalSize / 2}" fill="white"/>
    </svg>`,
  );

  const whiteBg = await sharp(whiteBorderSvg).png().toBuffer();

  // Composite: white circle + flag centered on top
  return sharp(whiteBg)
    .composite([
      {
        input: circularFlag,
        left: border,
        top: border,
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
 * Generate icons in 3 sizes (32, 64, 128) with optional flag badge.
 * Returns an array of { size, buffer } sorted largest to smallest.
 */
export async function generateIcons(
  logoBuffer: Buffer,
  flagType: FlagType,
): Promise<Array<{ size: number; buffer: Buffer }>> {
  let flagBuffer: Buffer | null = null;
  if (flagType !== 'none') {
    flagBuffer = await loadFlag(flagType);
  }

  const results: Array<{ size: number; buffer: Buffer }> = [];

  for (const config of SIZE_CONFIGS) {
    // Create circular logo at this size
    let icon = await circularCrop(logoBuffer, config.size);

    // Add flag badge if needed
    if (flagBuffer) {
      const badge = await createFlagBadge(
        flagBuffer,
        config.badgeDiameter,
        config.badgeBorder,
      );

      const badgeTotalSize = config.badgeDiameter + config.badgeBorder * 2;
      const badgeLeft = config.size - badgeTotalSize;
      const badgeTop = config.size - badgeTotalSize;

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

    results.push({ size: config.size, buffer: icon });
  }

  return results;
}
