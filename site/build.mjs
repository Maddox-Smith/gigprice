// Static site generator for GigPrice. Zero dependencies.
// Usage: node site/build.mjs   -> writes site/dist/
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = join(ROOT, 'src');
// Cache-busting: GitHub Pages lets browsers cache files for 10 min, so a new page could run with an old engine.js.
// Each asset URL carries a hash of its content; any change produces a new URL.
const asset = (f) => `assets/${f}?v=${createHash('sha256').update(readFileSync(join(SRC, 'assets', f))).digest('hex').slice(0, 10)}`;
const DIST = join(ROOT, 'dist');
const cfg = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const data = JSON.parse(readFileSync(join(SRC, 'tools.json'), 'utf8'));
const BASE = cfg.baseUrl.replace(/\/$/, '');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#1f7a4d"/><path d="M9 21.5l5-5 3.5 3.5L24 13" fill="none" stroke="#f2b134" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="13" r="2.2" fill="#fff"/></svg>`;

const navTools = [
  ...data.tools.map((t) => ({ href: `${t.slug}.html`, label: t.nav })),
  { href: 'freelance-rate-calculator.html', label: 'Freelance rate' },
];

function layout({ path, title, description, body, jsonld = [], scripts = true }) {
  const canonical = `${BASE}/${path === 'index.html' ? '' : path}`;
  const ld = jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${cfg.googleSiteVerification ? `<meta name="google-site-verification" content="${esc(cfg.googleSiteVerification)}">
` : ''}<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta name="theme-color" content="#1f7a4d">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${asset('style.css')}">
${ld}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap">
<a class="logo" href="./">${LOGO}<span>${esc(cfg.name)}</span></a>
<nav class="top" aria-label="Main"><a href="./#tools">All tools</a><a href="quote.html">Quote maker</a><a href="invoice.html">Invoice maker</a><a href="about.html">About</a></nav>
</div></header>
<main id="main"><div class="wrap">
${body}
</div></main>
<footer class="site"><div class="wrap">
<p><a href="./">Home</a><a href="quote.html">Quote maker</a><a href="invoice.html">Invoice maker</a><a href="about.html">About</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms &amp; disclaimer</a></p>
<p>&copy; <span id="year">2026</span> ${esc(cfg.name)}. Estimates only — not financial, legal or tax advice. Nothing you enter leaves your browser.</p>
</div></footer>
${scripts ? `<script src="${asset('engine.js')}"></script>\n<script src="${asset('app.js')}"></script>` : ''}
</body>
</html>
`;
}

function field(f, override) {
  const val = override !== undefined ? override : f.default;
  const id = `f-${f.name}`;
  const help = f.help ? `<small id="${id}-h">${esc(f.help)}</small>` : '';
  const desc = f.help ? ` aria-describedby="${id}-h"` : '';
  let control;
  if (f.type === 'select') {
    control = `<select id="${id}" name="${f.name}"${desc}>${f.options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  } else {
    const attrs = [`type="number"`, `inputmode="decimal"`, `id="${id}"`, `name="${f.name}"`, `value="${esc(val)}"`];
    if (f.min !== undefined) attrs.push(`min="${f.min}"`);
    if (f.max !== undefined) attrs.push(`max="${f.max}"`);
    attrs.push(`step="${f.step ?? 'any'}"`);
    control = `<input ${attrs.join(' ')}${desc}>`;
  }
  const unit = f.unit ? `<span class="unit">${esc(f.unit)}</span>` : '';
  const pre = f.unit === '$' ? unit : '';
  const post = f.unit && f.unit !== '$' ? unit : '';
  return `<div class="field"><label for="${id}">${esc(f.label)}</label><div class="row">${pre}${control}${post}</div>${help}</div>`;
}

const TAX_NOTE = `<h2>A note on taxes</h2>
<p>Money from side jobs is usually taxable income. In the United States, the IRS says you generally owe <a href="https://www.irs.gov/businesses/small-businesses-self-employed/self-employment-tax-social-security-and-medicare-taxes" rel="noopener">self-employment tax</a> once your net earnings from self-employment are $400 or more in a year. That tax is 15.3% of 92.35% of net earnings (about 14.1%), and income tax may apply on top. The default 15% set-aside here is a starting point, not advice — rules differ by country and by person. If you are under 18, ask a parent or guardian to help you check what applies to you.</p>`;

function faqLd(faq) {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
}
function appLd(title, path, description) {
  return { '@context': 'https://schema.org', '@type': 'WebApplication', name: title, url: `${BASE}/${path}`, description, applicationCategory: 'BusinessApplication', operatingSystem: 'Any', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } };
}

function relatedLinks(currentSlug) {
  return `<h2>More pricing calculators</h2><div class="tools">${navTools.filter((t) => t.href !== `${currentSlug}.html`).map((t) => `<a href="${t.href}"><strong>${esc(t.label)}</strong><span>Calculator</span></a>`).join('')}</div>`;
}

function toolPage(t) {
  const path = `${t.slug}.html`;
  const ov = t.overrides || {};
  const jobFields = t.inputs.map((f) => field(f)).join('\n');
  const body = `<span class="pill">Free · No signup · Private</span>
<h1>${esc(t.h1)}</h1>
<p class="lead">${esc(t.lead)}</p>
<div class="calc">
<form class="card" data-calc data-model="${t.model}" data-job="${esc(t.job)}" data-out="result" novalidate>
<fieldset><legend>The job</legend>
${jobFields}
</fieldset>
<fieldset><legend>Your pay</legend>
${field(data.common[0], ov.rate)}
</fieldset>
<details class="adv" open><summary>Costs, taxes &amp; rounding</summary>
${data.common.slice(1).map((f) => field(f, ov[f.name])).join('\n')}
</details>
<p><button type="button" class="btn-ghost" data-action="reset">Reset to defaults</button></p>
</form>
<section class="card result" id="result" aria-live="polite" aria-label="Result"><p class="note">Enable JavaScript to see your price. Everything is calculated on your device.</p></section>
</div>
<div class="content">
${t.sections.map((s) => `<h2>${esc(s.h)}</h2>${s.p.map((p) => `<p>${esc(p)}</p>`).join('')}`).join('\n')}
${TAX_NOTE}
<h2>Frequently asked questions</h2>
<dl class="faq">${t.faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd>`).join('')}</dl>
<p class="disclaimer">GigPrice gives estimates from the numbers you enter. It does not know local prices, laws or your costs. Always check local rules and use your judgement.</p>
</div>
${relatedLinks(t.slug)}`;
  return { path, html: layout({ path, title: `${t.title} | ${cfg.name}`, description: t.description, body, jsonld: [appLd(t.h1, path, t.description), faqLd(t.faq)] }) };
}

function freelancePage() {
  const path = 'freelance-rate-calculator.html';
  const title = 'Freelance Hourly Rate Calculator (Includes Self-Employment Tax)';
  const description = 'Find the minimum freelance hourly rate you need to reach your income goal after taxes, expenses, time off and unbillable hours. Free, private, no signup.';
  const F = [
    { name: 'goal', label: 'Take-home income goal per year', unit: '$', default: 40000, step: 500, min: 0, help: 'What you want to keep after business expenses and taxes.' },
    { name: 'expenses', label: 'Business expenses per year', unit: '$', default: 3000, step: 100, min: 0, help: 'Software, equipment, insurance, phone, fees.' },
    { name: 'taxPct', label: 'Tax set-aside', unit: '%', default: 25, step: 1, min: 0, max: 90, help: 'Self-employment tax plus estimated income tax. See note below.' },
    { name: 'hoursPerWeek', label: 'Working hours per week', unit: 'h', default: 40, step: 1, min: 0 },
    { name: 'billablePct', label: 'Share of hours you can bill', unit: '%', default: 70, step: 5, min: 0, max: 100, help: 'Admin, sales and learning are unpaid. 60–75% is a common planning assumption.' },
    { name: 'weeksOff', label: 'Weeks off per year', unit: 'wk', default: 4, step: 1, min: 0, max: 52, help: 'Holidays, sick days, slow periods.' },
    { name: 'roundTo', label: 'Round rate up to nearest', unit: '$', default: 5, step: 1, min: 0 },
  ];
  const faq = [
    { q: 'Why is my freelance rate so much higher than an employee wage?', a: 'Freelancers pay their own taxes and expenses, get no paid time off, and cannot bill every working hour. The calculator includes all three.' },
    { q: 'What is a billable percentage?', a: 'The share of your working time that a client actually pays for. Finding clients, invoicing and admin are real work but are not billable.' },
  ];
  const body = `<span class="pill">Free · No signup · Private</span>
<h1>Freelance hourly rate calculator</h1>
<p class="lead">Start from what you want to take home, and work backwards to the hourly rate that gets you there — after taxes, expenses, time off and unbillable hours.</p>
<div class="calc">
<form class="card" data-calc data-kind="freelance" data-out="result" novalidate>
${F.map((f) => field(f)).join('\n')}
<p><button type="button" class="btn-ghost" data-action="reset">Reset to defaults</button></p>
</form>
<section class="card result" id="result" aria-live="polite" aria-label="Result"><p class="note">Enable JavaScript to see your rate.</p></section>
</div>
<div class="content">
<h2>How the rate is calculated</h2>
<p>Revenue needed = your take-home goal grossed up for your tax set-aside, plus yearly business expenses. Billable hours = hours per week × working weeks × billable share. Your minimum rate is revenue needed ÷ billable hours.</p>
<p>Treat the result as a floor, not a target. If clients value your work more, charge more — and consider pricing by project once you know how long jobs take.</p>
${TAX_NOTE}
<h2>Frequently asked questions</h2>
<dl class="faq">${faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd>`).join('')}</dl>
</div>
${relatedLinks('freelance-rate-calculator')}`;
  return { path, html: layout({ path, title: `${title} | ${cfg.name}`, description, body, jsonld: [appLd('Freelance hourly rate calculator', path, description), faqLd(faq)] }) };
}

function quotePage() {
  const path = 'quote.html';
  const title = 'Free Printable Quote Maker — Job Estimate PDF, No Signup';
  const description = 'Make a clean, printable quote or estimate for a side job in seconds. Add line items, discount and sales tax, then print or save as PDF. Nothing is uploaded.';
  const body = `<div class="no-print"><span class="pill">Free · No signup · Private</span>
<h1>Printable quote maker</h1>
<p class="lead">Fill in the details, check the preview, then press <strong>Print / Save PDF</strong>. Choose “Save as PDF” in the print dialog to get a file you can send.</p></div>
<div class="quote-grid" id="quote-app" data-doc="quote">
<div class="card qf">
<form id="quote-meta" onsubmit="return false">
<label>Your business name<input name="business" maxlength="80" placeholder="e.g. Sam's Lawn Care"></label>
<label>Your contact details<textarea name="contact" rows="2" maxlength="200" placeholder="Phone or email"></textarea></label>
<label>Customer name<input name="client" maxlength="80"></label>
<div class="two"><label>Quote number<input name="number" maxlength="30"></label><label>Date<input name="date" type="date"></label></div>
<div class="two"><label>Valid for (days)<input name="valid" type="number" min="1" value="14"></label><label>Discount ($)<input name="discount" type="number" min="0" step="0.01" value="0"></label></div>
<label>Sales tax rate (%) <small class="muted">— only if you are required to charge it</small><input name="salestax" type="number" min="0" step="0.01" value="0"></label>
<label>Notes / terms<textarea name="notes" rows="3" maxlength="600" placeholder="e.g. Payment due on completion. Price assumes normal conditions."></textarea></label>
<label><input name="credit" type="checkbox" checked style="width:auto"> Show “Made with GigPrice” footer</label>
</form>
<h2>Line items</h2>
<div id="items"></div>
<p><button type="button" class="btn-ghost" id="add-item">+ Add line</button> <button type="button" class="btn" id="print">Print / Save PDF</button></p>
<p><button type="button" class="btn-ghost" id="to-invoice">Job done? Turn this quote into an invoice →</button></p>
<p class="note">Your details stay in this browser tab. Nothing is sent or stored on a server.</p>
</div>
<div id="preview" aria-label="Quote preview"></div>
</div>`;
  return { path, html: layout({ path, title: `${title} | ${cfg.name}`, description, body, jsonld: [appLd('Printable quote maker', path, description)] }) };
}

function invoicePage() {
  const path = 'invoice.html';
  const title = 'Free Printable Invoice Maker — Simple Invoice PDF, No Signup';
  const description = 'Make a simple, printable invoice for a side job: line items, deposit paid, balance due and due date. Print or save as PDF. Nothing is uploaded.';
  const body = `<div class="no-print"><span class="pill">Free · No signup · Private</span>
<h1>Printable invoice maker</h1>
<p class="lead">Job finished? Fill in what you did, check the preview, then press <strong>Print / Save PDF</strong>. Choose “Save as PDF” in the print dialog to get a file you can send.</p></div>
<div class="quote-grid" id="invoice-app" data-doc="invoice">
<div class="card qf">
<form id="invoice-meta" onsubmit="return false">
<label>Your business name<input name="business" maxlength="80" placeholder="e.g. Sam's Lawn Care"></label>
<label>Your contact details<textarea name="contact" rows="2" maxlength="200" placeholder="Phone or email"></textarea></label>
<label>Bill to (customer name)<input name="client" maxlength="80"></label>
<div class="two"><label>Invoice number<input name="number" maxlength="30"></label><label>Invoice date<input name="date" type="date"></label></div>
<div class="two"><label>Payment due in (days)<input name="terms" type="number" min="0" value="7"></label><label>Discount ($)<input name="discount" type="number" min="0" step="0.01" value="0"></label></div>
<div class="two"><label>Sales tax rate (%) <small class="muted">— only if required</small><input name="salestax" type="number" min="0" step="0.01" value="0"></label><label>Already paid / deposit ($)<input name="paid" type="number" min="0" step="0.01" value="0"></label></div>
<label>How to pay<textarea name="payto" rows="2" maxlength="300" placeholder="e.g. Cash or check made out to the name above"></textarea></label>
<label>Notes<textarea name="notes" rows="2" maxlength="600" placeholder="e.g. Thank you for your business!"></textarea></label>
<label><input name="credit" type="checkbox" checked style="width:auto"> Show “Made with GigPrice” footer</label>
</form>
<h2>Line items</h2>
<div id="items"></div>
<p><button type="button" class="btn-ghost" id="add-item">+ Add line</button> <button type="button" class="btn" id="print">Print / Save PDF</button></p>
<p class="note">Your details stay in this browser tab. Nothing is sent or stored on a server. When the balance reaches $0, the invoice is stamped PAID — handy as a receipt.</p>
</div>
<div id="preview" aria-label="Invoice preview"></div>
</div>
<div class="content no-print">
<h2>What to put on an invoice</h2>
<p>Your name or business name and how to reach you, the customer’s name, an invoice number, the date, what you did, the amount, and when and how to pay. Give every invoice its own number (for example INV-261206-01, -02 …) and keep a copy — it is your record of income.</p>
<h2>Quote vs. invoice</h2>
<p>A quote is the price you offer <em>before</em> the job. An invoice asks for payment <em>after</em> the job (or records a deposit). On the <a href="quote.html">quote maker</a>, press “Turn this quote into an invoice” to copy your details and line items here.</p>
<h2>Getting paid safely</h2>
<p>Only share payment details you are comfortable making public to that customer. If you are under 18, agree with a parent or guardian how you will be paid (cash, check, or a parent’s payment app) before sending an invoice. Do not add sales tax unless the rules where you live require it.</p>
</div>`;
  return { path, html: layout({ path, title: `${title} | ${cfg.name}`, description, body, jsonld: [appLd('Printable invoice maker', path, description)] }) };
}

function indexPage() {
  const path = 'index.html';
  const description = 'Free calculators that show how much to charge for lawn mowing, cleaning, dog walking, babysitting, detailing, snow and freelance work, plus a quote maker.';
  const cards = [
    ...data.tools.map((t) => ({ href: `${t.slug}.html`, label: t.h1, text: t.lead })),
    { href: 'freelance-rate-calculator.html', label: 'Freelance hourly rate calculator', text: 'Work backwards from your income goal to the rate you need, including tax and time off.' },
    { href: 'quote.html', label: 'Printable quote maker', text: 'Turn any price into a clean quote you can print or save as PDF.' },
    { href: 'invoice.html', label: 'Printable invoice maker', text: 'Bill for a finished job: deposit, balance due and due date. Print or save as PDF.' },
  ];
  const body = `<section class="hero">
<span class="pill">Free · No signup · Nothing leaves your browser</span>
<h1>How much should you charge?</h1>
<p class="lead">Pricing calculators for side hustles and small service jobs. Enter your real time and costs, see exactly how a fair price is built, then turn it into a printable quote.</p>
</section>
<h2 id="tools">Pick your job</h2>
<div class="tools">${cards.map((c) => `<a href="${c.href}"><strong>${esc(c.label)}</strong><span>${esc(c.text)}</span></a>`).join('')}</div>
<div class="content">
<h2>Why cost-based pricing?</h2>
<p>“Average price” lists can’t know your area, your equipment or how fast you work. GigPrice starts from what you want to earn per hour, adds your real supplies and travel, sets money aside for taxes, and shows every step — so you can explain your price with confidence.</p>
</div>`;
  const ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.name, url: `${BASE}/`, description };
  return { path, html: layout({ path, title: `${cfg.name} — How Much to Charge? Free Pricing Calculators for Side Hustles`, description, body, jsonld: [ld] }) };
}

function simplePage(path, title, description, inner) {
  return { path, html: layout({ path, title: `${title} | ${cfg.name}`, description, body: `<div class="content">${inner}</div>` }) };
}

const pages = [
  indexPage(),
  ...data.tools.map(toolPage),
  freelancePage(),
  quotePage(),
  invoicePage(),
  simplePage('about.html', 'About', 'About GigPrice, a free set of pricing tools for side hustles and small service jobs.', `<h1>About GigPrice</h1>
<p>GigPrice is a small, independent project that helps people starting side hustles and small service jobs price their work fairly. It was started by a young founder who wanted clear answers to “how much should I charge?” — answers that show the math instead of quoting a vague average.</p>
<p>Every tool is free, works without an account, and runs entirely in your browser. We may later offer optional paid templates or show clearly-labelled ads or affiliate links to keep the site running; the calculators will stay free.</p>
<h2>How we keep the tools accurate</h2>
<p>We do not publish “average prices” we can’t verify. Calculators use transparent formulas and defaults you can change. Tax notes link to official sources. Spotted a problem? We plan to add a contact method soon.</p>`),
  simplePage('privacy.html', 'Privacy policy', 'GigPrice privacy policy: no accounts, no cookies, no tracking; calculations happen in your browser.', `<h1>Privacy policy</h1>
<p><em>Last updated: 5 December 2026</em></p>
<p><strong>Short version: we don’t collect your data.</strong></p>
<ul>
<li>All calculations and quotes are made in your browser. Nothing you type is sent to us.</li>
<li>Your last calculator inputs are saved in your own browser’s local storage so they’re there next time. Use “Reset to defaults” or clear your browser data to remove them.</li>
<li>We use no cookies, no analytics scripts and no advertising trackers.</li>
<li>Our host (GitHub Pages) may log technical data such as IP addresses for security and operations, under <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener">GitHub’s privacy statement</a>.</li>
</ul>
<p>If we ever add analytics, ads or affiliate links, we will update this page before doing so and, where the law requires it, ask for consent first.</p>`),
  simplePage('terms.html', 'Terms & disclaimer', 'Terms of use and disclaimer for the free GigPrice pricing calculators and printable quote maker.', `<h1>Terms &amp; disclaimer</h1>
<p><em>Last updated: 5 December 2026</em></p>
<p>GigPrice tools are provided free, “as is”, for general information. Results are estimates based only on the numbers you enter. They are not financial, legal, tax or business advice, and they do not reflect local market prices, licensing rules or laws.</p>
<p>You are responsible for the prices you set and the quotes you send, and for following the laws, permits and tax rules where you work. If you are under 18, involve a parent or guardian in any job, agreement or money matter.</p>
<p>We may change or remove tools at any time. To the extent permitted by law, we are not liable for losses arising from use of the site.</p>`),
];

// 404 page (GitHub Pages serves /404.html)
pages.push({ path: '404.html', html: layout({ path: '404.html', title: `Page not found | ${cfg.name}`, description: 'This page could not be found. Browse all free GigPrice pricing calculators for side hustles and service jobs.', body: `<div class="content"><h1>Page not found</h1><p>That page doesn’t exist. <a href="./">See all pricing tools</a>.</p></div>`, scripts: false }) });

// ---- write ----
rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'assets'), { recursive: true });
for (const f of readdirSync(join(SRC, 'assets'))) copyFileSync(join(SRC, 'assets', f), join(DIST, 'assets', f));
writeFileSync(join(DIST, 'favicon.svg'), LOGO.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
for (const p of pages) writeFileSync(join(DIST, p.path), p.html);
const today = new Date().toISOString().slice(0, 10);
const sitemapPages = pages.filter((p) => p.path !== '404.html');
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPages.map((p) => `  <url><loc>${BASE}/${p.path === 'index.html' ? '' : p.path}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n`);
writeFileSync(join(DIST, '.nojekyll'), '');
console.log(`Built ${pages.length} pages -> ${DIST}`);
