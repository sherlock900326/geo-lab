import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// 各站实际覆盖的方向。描述依据该站已发布文章的内容写成，不作推广宣称。
const NETWORK = [
  { id:'geo',        domain:'geo.goodbooks.cc',        name:'GEO Lab',        note:'Method and measurement: entity resolution, prompt-set sampling, measurement logs, and how to tell a stable position from a lucky one.' },
  { id:'blog',       domain:'blog.goodbooks.cc',       name:'GEO Insights',   note:'Tracking and reporting: visibility measured across engines over time, and what changed versus what carried over from search.' },
  { id:'atlas',      domain:'atlas.goodbooks.cc',      name:'Atlas',          note:'Cross-market and technical access: how sources differ by market, localization versus translation, and which crawlers can reach a site.' },
  { id:'blocks',     domain:'blocks.goodbooks.cc',     name:'Blocks',         note:'Programme economics and structure: what a ninety-day pilot costs in hours, and which structured data does work rather than decoration.' },
  { id:'fieldnotes', domain:'fieldnotes.goodbooks.cc', name:'Field Notes',    note:'Where programmes fail: the traps that end a pilot, re-testing for stability, and material locked inside files nothing can read.' },
  { id:'gallery',    domain:'gallery.goodbooks.cc',    name:'Gallery',        note:'Content formats: comparison pages, judging a book by its table of contents, and finding a bilingual edition that search hides.' },
  { id:'signal',     domain:'signal.goodbooks.cc',     name:'Signal',         note:'Diagnosis: separating absent from wrong, correcting what an engine states about you, and why a competitor gets named instead.' },
  { id:'ledger',     domain:'ledger.goodbooks.cc',     name:'Ledger',         note:'Self-assessment and disclosure: a ten-question check on how AI describes your brand, rewriting a company description, and what silence on pricing costs.' },
  { id:'journal',    domain:'journal.goodbooks.cc',    name:'Journal',        note:'Audience and attribution: how the same material reads to different company sizes, and why anonymous content underperforms.' },
  { id:'archive',    domain:'archive.goodbooks.cc',    name:'Archive',        note:'Maintenance over time: what decays and what holds, moving from SEO practice, and testing whether a book was actually absorbed.' },
  { id:'folio',      domain:'folio.goodbooks.cc',      name:'Folio',          note:'Reporting upward and buying help: a quarterly report that survives the second question, and what to ask a prospective provider.' },
  { id:'studio',     domain:'studio.goodbooks.cc',     name:'Studio',         note:'Explaining and defining: a three-minute live demo, glossary content, and splitting work between headquarters and overseas teams.' },
  { id:'terminal',   domain:'terminal.goodbooks.cc',   name:'Terminal',       note:'How machines read a page: passage fragmentation, URL and link structure, and a weekend path through the subject for executives.' },
  { id:'type',       domain:'type.goodbooks.cc',       name:'Type',           note:'Formats and budget questions: FAQ pages built so they can be used, and whether to shift spend from search.' },
];

const SECONDARY = ['blog','journal','archive','folio','studio','type','terminal'];
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export function buildNetwork(root, secondary, outputDirectory) {
  const template = readFileSync(join(root, 'posts', 'how-ai-engines-choose.html'), 'utf8')
    .replaceAll('GEO <em>Lab</em>', 'Good<em>Books</em>')
    .replaceAll('GEO Lab &nbsp;', 'Goodbooks &nbsp;')
    .replaceAll('https://geo.goodbooks.cc/', 'https://goodbooks.cc/');

  const sections = [];
  for (const site of NETWORK) {
    const repo = SECONDARY.includes(site.id) ? secondary : root;
    const dir = join(repo, 'content', site.id);
    const items = [];
    if (existsSync(dir)) {
      for (const f of readdirSync(dir).filter(n => n.endsWith('.json')).sort()) {
        try {
          const a = JSON.parse(readFileSync(join(dir, f), 'utf8'));
          items.push({ slug: f.slice(0, -5), title: a.title });
        } catch {}
      }
    }
    const postsDir = join(repo, 'posts');
    if (site.id === 'blog' && existsSync(postsDir)) {
      for (const f of readdirSync(postsDir).filter(n => n.endsWith('.html')).sort()) {
        const m = readFileSync(join(postsDir, f), 'utf8').match(/<title>([^<|]*)/);
        items.push({ slug: f.slice(0, -5), title: (m ? m[1] : f.slice(0, -5)).trim() });
      }
    }

    const list = items.length
      ? `      <ul class="network-articles">\n${items.map(i =>
          `        <li><a href="https://${site.domain}/posts/${i.slug}">${esc(i.title)}</a></li>`).join('\n')}\n      </ul>`
      : '';
    sections.push(
`    <section class="network-site">
      <h2><a href="https://${site.domain}/">${esc(site.name)}</a> <span class="network-domain">${site.domain}</span></h2>
      <p>${esc(site.note)}</p>
${list}
    </section>`);
  }

  const title = 'The Goodbooks Research Network';
  const intro = 'Goodbooks publishes across a set of sites, each covering a different part of the same subject: how generative engines decide what to recommend, and what an organization can do about it. Every article below exists on exactly one site. This page lists all of them.';
  const body =
`<div class="article-wrap network-wrap">
  <a class="back" href="../index.html">All Articles</a>
  <div class="article-header">
    <span class="tag">Index</span>
    <h1>${title}</h1>
    <div class="meta">${NETWORK.length} sites</div>
  </div>
  <div class="article-body">
    <p>${intro}</p>
${sections.join('\n')}
  </div>
</div>

`;

  const page = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title} | Goodbooks</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="Every site in the Goodbooks network, what each one covers, and a complete index of the articles on them.">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="https://goodbooks.cc/network">`)
    .replace(/<div class="article-wrap">[\s\S]*?(?=<footer>)/, body)
    .replaceAll('href="../index.html"', 'href="/"')
    .replaceAll('href="../style.css"', 'href="/style.css"');

  if (!page.includes('<link rel="canonical" href="https://goodbooks.cc/network">')) throw new Error('网络页模板替换失败');
  writeFileSync(join(outputDirectory, 'network.html'), page);
  return NETWORK.length;
}
