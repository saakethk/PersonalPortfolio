import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { marked } from 'marked';

const EXP_DIR = path.join(process.cwd(), 'experiences');

/**
 * Optional one-line target statement for the hero (e.g., "Seeking Software / ML Internship, Summer 2027").
 * Left empty so no unverified role/date is invented.
 */
export const SEEKING_LINE = '';

export type SectionKey = 'work' | 'projects' | 'community' | 'education';

export interface EntryItem {
  slug: string;
  href: string;
  section: SectionKey;
  title: string;
  /** Role (for work/extracurriculars) or degree (for education). */
  role?: string;
  /** Organization/company name when distinct from title. */
  organization?: string;
  location?: string;
  degree?: string;
  link?: string;
  /** Formatted link label, e.g. "devpost.com" or "pypi.org". */
  linkLabel?: string;
  dates?: string;
  startSort: string;
  endSort: string;
  summary: string;
  /** First web-ready image from assets/ if available. */
  thumbnail?: string;
  /** Estimated reading time in minutes (computed from body word count). */
  readingTime: number;
  html: string;
  hasBody: boolean;
  parentSlug?: string;
  parentTitle?: string;
  children: EntryItem[];
}

export interface SkillGroup {
  name: string;
  items: string[];
}

export interface PortfolioData {
  profile: {
    name: string;
    studies: string;
    seeking: string;
    links: Array<{ label: string; url: string }>;
  };
  work: EntryItem[];
  projects: EntryItem[];
  community: EntryItem[];
  education: EntryItem[];
  skills: SkillGroup[];
  allEntries: EntryItem[];
  stats: {
    roles: number;
    projects: number;
    researchPosters: number;
    tools: number;
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toSlugPart(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function rawDateString(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function dateSortKey(value: unknown): string {
  const s = rawDateString(value);
  if (!s) return '0000-00-00';
  if (/^present$/i.test(s)) return '9999-12-31';
  return s;
}

function formatSingleDate(value: unknown): string | undefined {
  const s = rawDateString(value);
  if (!s) return undefined;
  if (/^present$/i.test(s)) return 'Present';
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (m) {
    const idx = Number(m[2]) - 1;
    if (idx >= 0 && idx < 12) return `${MONTHS[idx]} ${m[1]}`;
  }
  return s;
}

function formatDateRange(start: unknown, end: unknown): string | undefined {
  const s = formatSingleDate(start);
  const e = formatSingleDate(end);
  if (s && e) return `${s} – ${e}`;
  return s || e;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateClean(text: string, maxLen = 175): string {
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen).replace(/\s+\S*$/, '').replace(/[,;:\-–—]+$/, '').trim();
  return cut ? `${cut}…` : text;
}

function extractSummary(markdown: string, fallback: string): string {
  const lines = markdown
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('![') && !l.startsWith('---'));
  const first = lines[0];
  if (!first) return fallback;
  const plain = stripMarkdown(first);
  if (!plain) return fallback;
  return truncateClean(plain, 175);
}

function formatLinkLabel(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'github.com') return 'GitHub';
    if (host === 'devpost.com') return 'Devpost';
    if (host === 'pypi.org') return 'PyPI';
    return host;
  } catch {
    return 'Link';
  }
}

const FOLDER_TO_SECTION: Record<string, string> = {
  work: 'work',
  personal: 'projects',
  extracurriculars: 'community',
  education: 'education',
};

function resolveInternalMdHref(relDir: string, target: string): string {
  const relPosix = relDir.split(path.sep).join('/');
  const resolved = path.posix.normalize(path.posix.join(relPosix, target));
  const withoutFile = resolved.replace(/\/main\.md$/i, '').replace(/\.md$/i, '');
  const parts = withoutFile.split('/').filter(Boolean);
  if (parts.length === 0) return '/';
  const section = FOLDER_TO_SECTION[parts[0]] ?? toSlugPart(parts[0]);
  const rest = parts.slice(1).map(toSlugPart);
  return '/' + [section, ...rest].join('/');
}

function computeReadingTime(markdown: string): number {
  const words = stripMarkdown(markdown).split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / 220));
}

function normalizeImageAndLinks(markdown: string, relDir: string): string {
  const relPosix = relDir.split(path.sep).join('/');

  // Emit <picture> with WebP source + lazy-loaded fallback <img> for every synced asset
  let out = markdown.replace(/!\[([^\]]*)\]\((\.\/assets\/[^)]+)\)/g, (_m, alt: string, relPath: string) => {
    const cleaned = relPath.replace(/^\.\//, '');
    const ext = path.extname(cleaned).toLowerCase();
    const isHeic = ext === '.heic' || ext === '.heif';
    const webBase = cleaned.slice(0, -ext.length);
    const fallbackUrl = `/assets/${relPosix}/${isHeic ? `${webBase}.jpg` : cleaned}`;
    const webpUrl = `/assets/${relPosix}/${webBase}.webp`;
    const safeAlt = alt.replace(/"/g, '&quot;');
    if (ext === '.svg' || ext === '.gif') {
      return `<img src="${fallbackUrl}" alt="${safeAlt}" loading="lazy" decoding="async" />`;
    }
    return `<picture><source srcset="${webpUrl}" type="image/webp" /><img src="${fallbackUrl}" alt="${safeAlt}" loading="lazy" decoding="async" data-lightbox-src="${webpUrl}" data-lightbox-fallback="${fallbackUrl}" /></picture>`;
  });

  // Resolve relative Markdown cross-links (e.g. ./buoygrid/main.md, ../grasp/main.md) to real site routes
  out = out.replace(/\[([^\]]+)\]\(((?:\.\.?\/)[^)\s]+\.md)\)/gi, (_m, text: string, target: string) => {
    return `[${text}](${resolveInternalMdHref(relDir, target)})`;
  });

  out = out.replace(/\[([^\]]+)\]\(([a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s)]*)?)\)/gi, (_m, text: string, url: string) => {
    if (/^(https?:|mailto:|\/|#)/i.test(url)) return _m;
    return `[${text}](https://${url})`;
  });

  return out;
}

/** Pick the best thumbnail image in an item's assets/ folder (prefers deployment photo / poster). */
function pickThumbnail(dirPath: string, relDir: string): string | undefined {
  const assetsDir = path.join(dirPath, 'assets');
  if (!fs.existsSync(assetsDir)) return undefined;
  const files = fs.readdirSync(assetsDir).filter((f) => !f.startsWith('.')).sort();
  if (files.length === 0) return undefined;
  const preferred =
    files.find((f) => /poster|symposium|1513/i.test(f)) ??
    files.find((f) => /\.(jpe?g|png|webp)$/i.test(f)) ??
    files[0];
  const webName = preferred.replace(/\.(heic|heif)$/i, '.jpg');
  return `/assets/${relDir.split(path.sep).join('/')}/assets/${webName}`;
}

function renderMarkdown(rawBody: string, relDir: string): string {
  const trimmed = rawBody.trim();
  if (!trimmed) return '';
  const normalized = normalizeImageAndLinks(trimmed, relDir);
  return marked.parse(normalized, { gfm: true, breaks: false, async: false }) as string;
}

function readJson<T>(filename: string): T {
  return JSON.parse(fs.readFileSync(path.join(EXP_DIR, filename), 'utf-8')) as T;
}

function listSubdirs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'assets')
    .map((e) => e.name)
    .sort();
}

function readMd(dir: string): { data: Record<string, unknown>; content: string; relDir: string } | null {
  const file = path.join(dir, 'main.md');
  if (!fs.existsSync(file)) return null;
  const parsed = matter(fs.readFileSync(file, 'utf-8'));
  return {
    data: parsed.data as Record<string, unknown>,
    content: parsed.content,
    relDir: path.relative(EXP_DIR, dir),
  };
}

function compareEntries(a: EntryItem, b: EntryItem): number {
  if (b.endSort !== a.endSort) return b.endSort.localeCompare(a.endSort);
  if (b.startSort !== a.startSort) return b.startSort.localeCompare(a.startSort);
  return a.title.localeCompare(b.title);
}

function loadSection(
  folderName: string,
  section: SectionKey,
  allEntries: EntryItem[],
  includeChildren = true
): EntryItem[] {
  const baseDir = path.join(EXP_DIR, folderName);
  const topItems: EntryItem[] = [];

  for (const sub of listSubdirs(baseDir)) {
    const dirPath = path.join(baseDir, sub);
    const md = readMd(dirPath);
    if (!md) continue;

    const d = md.data;
    const rawTitle = String(d.title ?? sub);
    const company = d.company ? String(d.company) : undefined;
    const title = company ?? rawTitle;
    const role = company && rawTitle !== company ? rawTitle : undefined;
    const degree = d.degree ? String(d.degree) : undefined;
    const location = d.location ? String(d.location) : undefined;
    const link = d.link ? String(d.link) : undefined;
    const slug = `${section}/${toSlugPart(sub)}`;
    const html = renderMarkdown(md.content, md.relDir);

    const children: EntryItem[] = [];
    if (includeChildren) {
      for (const childSub of listSubdirs(dirPath)) {
        const childDir = path.join(dirPath, childSub);
        const cmd = readMd(childDir);
        if (!cmd) continue;
        const cd = cmd.data;
        const childTitle = String(cd.title ?? childSub);
        const childSlug = `${slug}/${toSlugPart(childSub)}`;
        const childLink = cd.link ? String(cd.link) : undefined;
        const childHtml = renderMarkdown(cmd.content, cmd.relDir);
        const childItem: EntryItem = {
          slug: childSlug,
          href: `/${childSlug}`,
          section,
          title: childTitle,
          organization: title,
          location,
          link: childLink,
          linkLabel: childLink ? formatLinkLabel(childLink) : undefined,
          dates: formatDateRange(cd.start_date, cd.end_date),
          startSort: dateSortKey(cd.start_date),
          endSort: dateSortKey(cd.end_date),
          summary: extractSummary(cmd.content, ''),
          thumbnail: pickThumbnail(childDir, cmd.relDir),
          readingTime: computeReadingTime(cmd.content),
          html: childHtml,
          hasBody: childHtml.trim().length > 0,
          parentSlug: slug,
          parentTitle: title,
          children: [],
        };
        children.push(childItem);
        allEntries.push(childItem);
      }
      children.sort(compareEntries);
    }

    const item: EntryItem = {
      slug,
      href: `/${slug}`,
      section,
      title,
      role: role ?? degree,
      location,
      degree,
      link,
      linkLabel: link ? formatLinkLabel(link) : undefined,
      dates: formatDateRange(d.start_date, d.end_date),
      startSort: dateSortKey(d.start_date),
      endSort: dateSortKey(d.end_date),
      summary: extractSummary(md.content, degree ?? role ?? ''),
      thumbnail: pickThumbnail(dirPath, md.relDir),
      readingTime: computeReadingTime(md.content),
      html,
      hasBody: html.trim().length > 0,
      children,
    };

    topItems.push(item);
    allEntries.push(item);
  }

  topItems.sort(compareEntries);
  return topItems;
}

let cached: PortfolioData | null = null;

export function loadPortfolioData(): PortfolioData {
  if (cached) return cached;

  const profileJson = readJson<{ first_name?: string; last_name?: string }>('profile.json');
  const linksJson = readJson<Record<string, string>>('links.json');
  const skillsJson = readJson<Record<string, unknown>>('skills.json');

  const skills: SkillGroup[] = [];
  const allSkills: string[] = [];
  for (const [name, list] of Object.entries(skillsJson)) {
    if (name === 'type' || !Array.isArray(list)) continue;
    const items = list.map(String);
    skills.push({ name, items });
    allSkills.push(...items);
  }

  const allEntries: EntryItem[] = [];
  const work = loadSection('work', 'work', allEntries, true);
  const projects = loadSection('personal', 'projects', allEntries, false);
  const community = loadSection('extracurriculars', 'community', allEntries, true);
  const education = loadSection('education', 'education', allEntries, true);

  const name = [profileJson.first_name, profileJson.last_name].filter(Boolean).join(' ') || 'Portfolio';
  const links = Object.entries(linksJson)
    .filter(([k, v]) => k !== 'type' && k.toLowerCase() !== 'portfolio' && typeof v === 'string' && v.startsWith('http'))
    .map(([label, url]) => ({ label, url }));

  const uf = education.find((e) => e.slug.includes('university-of-florida'));
  const studies = uf?.degree ? `${uf.degree} · University of Florida` : 'University of Florida';

  const posterCount = allEntries.filter((e) => e.thumbnail && /poster/i.test(e.thumbnail)).length;

  cached = {
    profile: {
      name,
      studies,
      seeking: SEEKING_LINE,
      links,
    },
    work,
    projects,
    community,
    education,
    skills,
    allEntries,
    stats: {
      roles: work.length,
      projects: projects.length,
      researchPosters: posterCount,
      tools: allSkills.length,
    },
  };

  return cached;
}
