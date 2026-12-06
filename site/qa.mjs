// Automated QA gate for site/dist. Exits non-zero on any failure, so a broken build is never released.
// Usage: node site/qa.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const errors = [];
const warnings = [];
const fail = (f, m) => errors.push(`${f}: ${m}`);
const warn = (f, m) => warnings.push(`${f}: ${m}`);

if (!existsSync(DIST)) { console.error('dist/ missing — run build first'); process.exit(1); }
const htmlFiles = readdirSync(DIST).filter((f) => f.endsWith('.html'));
const titles = new Map();
const descs = new Map();

for (const f of htmlFiles) {
  const html = readFileSync(join(DIST, f), 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1];
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1];
  if (!title) fail(f, 'missing <title>');
  else {
    if (title.length > 75) warn(f, `title ${title.length} chars (may truncate in search results)`);
    if (titles.has(title)) fail(f, `duplicate title with ${titles.get(title)}`);
    titles.set(title, f);
  }
  if (!desc) fail(f, 'missing meta description');
  else {
    if (desc.length < 70 || desc.length > 170) warn(f, `description ${desc.length} chars`);
    if (descs.has(desc)) fail(f, `duplicate description with ${descs.get(desc)}`);
    descs.set(desc, f);
  }
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) fail(f, `expected 1 <h1>, found ${h1s}`);
  if (!/<html lang="/.test(html)) fail(f, 'missing lang attribute');
  if (!/<link rel="canonical"/.test(html)) fail(f, 'missing canonical');
  if (!/name="viewport"/.test(html)) fail(f, 'missing viewport');
  // Privacy promise: no third-party scripts, iframes or trackers.
  for (const m of html.matchAll(/<script[^>]*src="([^"]+)"/g)) if (/^(https?:)?\/\//.test(m[1])) fail(f, `external script ${m[1]}`);
  if (/<iframe/i.test(html)) fail(f, 'iframe found');
  // Internal links & assets must exist.
  for (const m of html.matchAll(/(?:href|src)="([^"#?]+)[^"]*"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|tel:|data:)/.test(u)) continue;
    const target = u === './' ? 'index.html' : u.replace(/^\.\//, '');
    if (!existsSync(join(DIST, target))) fail(f, `broken link ${u}`);
  }
  // Every form control needs a label.
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const attrs = m[2];
    if (/type="(hidden|checkbox)"/.test(attrs)) continue;
    const id = (attrs.match(/id="([^"]+)"/) || [])[1];
    const wrapped = html.lastIndexOf('<label', m.index) > html.lastIndexOf('</label>', m.index);
    const forLabel = id && html.includes(`for="${id}"`);
    if (!wrapped && !forLabel) fail(f, `unlabelled control ${attrs.slice(0, 60)}`);
  }
  // JSON-LD must parse.
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch { fail(f, 'invalid JSON-LD'); }
  }
  // Placeholder leak check.
  const text = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const leak = text.match(/\b(TODO|undefined|NaN|null)\b|lorem ipsum|\[object Object\]/);
  if (leak) fail(f, `placeholder / undefined text in page: "${leak[0]}"`);
  const kb = statSync(join(DIST, f)).size / 1024;
  if (kb > 100) warn(f, `${kb.toFixed(0)} KB html`);
}

const sitemap = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].length;
if (locs !== htmlFiles.length - 1) fail('sitemap.xml', `has ${locs} urls, expected ${htmlFiles.length - 1}`);
if (!existsSync(join(DIST, 'robots.txt'))) fail('robots.txt', 'missing');

warnings.forEach((w) => console.log('WARN ', w));
errors.forEach((e) => console.log('FAIL ', e));
console.log(`QA: ${htmlFiles.length} pages, ${errors.length} failures, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
