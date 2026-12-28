import fs from 'node:fs';
import path from 'node:path';
import heicConvert from 'heic-convert';
import sharp from 'sharp';

const ROOT = process.cwd();
const EXP_DIR = path.join(ROOT, 'experiences');
const OUT_DIR = path.join(ROOT, 'public', 'assets');
const OG_PATH = path.join(ROOT, 'public', 'og-image.png');

const RASTER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const COPY_ONLY_EXTS = new Set(['.gif', '.svg']);
const HEIC_EXTS = new Set(['.heic', '.heif']);

const MAX_DIM = 1600;

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else {
      files.push(full);
    }
  }
  return files;
}

function isFresh(srcStat, dest) {
  if (!fs.existsSync(dest)) return false;
  return fs.statSync(dest).mtimeMs >= srcStat.mtimeMs;
}

async function generateOgImage() {
  if (fs.existsSync(OG_PATH)) return false;
  const profilePath = path.join(EXP_DIR, 'profile.json');
  const profile = fs.existsSync(profilePath)
    ? JSON.parse(fs.readFileSync(profilePath, 'utf-8'))
    : { first_name: 'Saaketh', last_name: 'Kesireddy' };
  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || 'Portfolio';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#faf9f6"/>
    <rect x="48" y="48" width="1104" height="534" rx="18" fill="#ffffff" stroke="#e5e2d9" stroke-width="2"/>
    <rect x="108" y="138" width="56" height="4" rx="2" fill="#1f3a5f"/>
    <text x="108" y="255" font-family="Georgia, 'Times New Roman', serif" font-size="78" font-weight="500" fill="#161616" letter-spacing="-1.5">${name}</text>
    <text x="108" y="328" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="30" fill="#403f3b">B.S. Computer Science, Minor in Statistics</text>
    <text x="108" y="374" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="26" fill="#6b6a65">University of Florida · Work, Research, Projects &amp; Writing</text>
    <text x="108" y="510" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="24" font-weight="600" fill="#1f3a5f">saakethk.me</text>
  </svg>`;

  await sharp(Buffer.from(svg)).png({ quality: 92 }).toFile(OG_PATH);
  return true;
}

async function processHeic(srcPath, destJpg, destWebp) {
  const inputBuffer = fs.readFileSync(srcPath);
  const jpegBuffer = await heicConvert({
    buffer: inputBuffer,
    format: 'JPEG',
    quality: 0.9,
  });

  const pipeline = sharp(Buffer.from(jpegBuffer))
    .rotate()
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: 'inside', withoutEnlargement: true });

  await pipeline.clone().jpeg({ quality: 82, mozjpeg: true }).toFile(destJpg);
  await pipeline.clone().webp({ quality: 80 }).toFile(destWebp);
}

async function processRaster(srcPath, destOrig, destWebp) {
  const ext = path.extname(srcPath).toLowerCase();
  const pipeline = sharp(srcPath)
    .rotate()
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: 'inside', withoutEnlargement: true });

  if (ext === '.jpg' || ext === '.jpeg') {
    await pipeline.clone().jpeg({ quality: 84, mozjpeg: true }).toFile(destOrig);
  } else if (ext === '.png') {
    await pipeline.clone().png({ compressionLevel: 8 }).toFile(destOrig);
  } else {
    await pipeline.clone().webp({ quality: 82 }).toFile(destOrig);
  }

  if (ext !== '.webp') {
    await pipeline.clone().webp({ quality: 80 }).toFile(destWebp);
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const files = walk(EXP_DIR);
  let converted = 0;
  let copied = 0;
  let skipped = 0;

  for (const file of files) {
    const rel = path.relative(EXP_DIR, file);
    if (!rel.split(path.sep).includes('assets')) continue;

    const ext = path.extname(file).toLowerCase();
    const isHeic = HEIC_EXTS.has(ext);
    const isRaster = RASTER_EXTS.has(ext);
    const isCopyOnly = COPY_ONLY_EXTS.has(ext);
    if (!isHeic && !isRaster && !isCopyOnly) continue;

    const srcStat = fs.statSync(file);
    const baseRel = rel.slice(0, -ext.length);
    const outRel = isHeic ? `${baseRel}.jpg` : rel;
    const dest = path.join(OUT_DIR, outRel);
    const destWebp = path.join(OUT_DIR, `${baseRel}.webp`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    if (isCopyOnly) {
      if (isFresh(srcStat, dest)) {
        skipped++;
        continue;
      }
      fs.copyFileSync(file, dest);
      copied++;
      continue;
    }

    const needWebp = ext !== '.webp';
    if (isFresh(srcStat, dest) && (!needWebp || isFresh(srcStat, destWebp))) {
      skipped++;
      continue;
    }

    if (isHeic) {
      await processHeic(file, dest, destWebp);
      converted++;
    } else {
      await processRaster(file, dest, destWebp);
      copied++;
    }
  }

  const madeOg = await generateOgImage();
  console.log(`[sync-experiences] converted=${converted} processed=${copied} skipped=${skipped} og=${madeOg}`);
}

main().catch((err) => {
  console.error('[sync-experiences] failed:', err);
  process.exit(1);
});
