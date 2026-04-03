/**
 * Generate circular flag PNGs for Russia and Kazakhstan.
 * Run with: npx tsx scripts/generate-flags.ts
 */
import sharp from 'sharp';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FLAGS_DIR = path.join(__dirname, '..', 'src', 'flags');

const FLAG_SIZE = 96; // Generate at 96px for high quality downscaling

// Russian flag: white, blue, red horizontal stripes
function russianFlagSvg(size: number): string {
  const h = size / 3;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>
      <clipPath id="circle">
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/>
      </clipPath>
    </defs>
    <g clip-path="url(#circle)">
      <rect x="0" y="0" width="${size}" height="${h}" fill="#FFFFFF"/>
      <rect x="0" y="${h}" width="${size}" height="${h}" fill="#0039A6"/>
      <rect x="0" y="${h * 2}" width="${size}" height="${h}" fill="#D52B1E"/>
    </g>
  </svg>`;
}

// Kazakhstan flag: sky blue background with golden sun and eagle
function kazakhstanFlagSvg(size: number): string {
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;
  const sunR = size * 0.18;
  const rayCount = 32;

  // Generate sun rays
  let rays = '';
  for (let i = 0; i < rayCount; i++) {
    const angle = (i * 360) / rayCount;
    const innerR = sunR * 1.05;
    const outerR = sunR * 1.55;
    const halfAngle = 360 / rayCount / 3;
    const a1 = ((angle - halfAngle) * Math.PI) / 180;
    const a2 = ((angle + halfAngle) * Math.PI) / 180;
    const aCenter = (angle * Math.PI) / 180;
    rays += `<polygon points="${cx + innerR * Math.cos(a1)},${cy + innerR * Math.sin(a1)} ${cx + outerR * Math.cos(aCenter)},${cy + outerR * Math.sin(aCenter)} ${cx + innerR * Math.cos(a2)},${cy + innerR * Math.sin(a2)}" fill="#FFD700"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>
      <clipPath id="circle">
        <circle cx="${cx}" cy="${cy}" r="${r}"/>
      </clipPath>
    </defs>
    <g clip-path="url(#circle)">
      <rect x="0" y="0" width="${size}" height="${size}" fill="#00AFCA"/>
      ${rays}
      <circle cx="${cx}" cy="${cy}" r="${sunR}" fill="#FFD700"/>
    </g>
  </svg>`;
}

async function main() {
  await mkdir(FLAGS_DIR, { recursive: true });

  const ruSvg = Buffer.from(russianFlagSvg(FLAG_SIZE));
  const ruPng = await sharp(ruSvg).png().toBuffer();
  await writeFile(path.join(FLAGS_DIR, 'ru.png'), ruPng);
  console.log('Created ru.png');

  const kzSvg = Buffer.from(kazakhstanFlagSvg(FLAG_SIZE));
  const kzPng = await sharp(kzSvg).png().toBuffer();
  await writeFile(path.join(FLAGS_DIR, 'kz.png'), kzPng);
  console.log('Created kz.png');
}

main().catch(console.error);
