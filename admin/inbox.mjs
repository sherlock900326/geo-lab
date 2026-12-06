import { existsSync, readFileSync, readdirSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// 人工投稿目录：每站一个文件夹，下设「待发送」「已发送」
export const INBOX = '/Users/zengfan/小花/GEO/子域名自建站项目/文章管理';
const FOLDER = { home: '主站 goodbooks.cc' };
export const folderOf = siteId => join(INBOX, FOLDER[siteId] ?? siteId);

const CATEGORY = { A: 'Reading Guide', B: 'Practice', C: 'Transition' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const toSlug = text => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-+$/,'').slice(0, 80).replace(/-+$/,'');

// 网址优先取文件名；中文等无法转换时回退到标题
export function slugFrom(filename, title = '') {
  return toSlug(filename.replace(/^[A-C]\d+_/, '').replace(/\.txt$/, '')) || toSlug(title);
}

// txt → 文章 JSON。首行标题，空行分段，无句末标点的短行作小标题，项目符号/编号成列表。
export function parseTxt(text, filename, date) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const title = lines[0].trim();
  if (!title) throw new Error(`${filename}：首行必须是标题`);

  const blocks = [];
  let cur = [];
  for (const l of lines.slice(1)) {
    const t = l.trim();
    if (t) cur.push(t); else { if (cur.length) blocks.push(cur); cur = []; }
  }
  if (cur.length) blocks.push(cur);

  const html = [];
  let first = '';
  for (const b of blocks) {
    const bullets = b.filter(l => /^[-•]\s+/.test(l)).length;
    const numbers = b.filter(l => /^\d+[.)]\s+/.test(l)).length;
    const kv = b.filter(l => /^[A-Z][^:]{0,45}:\s/.test(l)).length;
    const isList = b.length > 1 ? (bullets + numbers + kv >= b.length - 1) : (bullets > 0 || numbers > 0);
    if (isList) {
      const tag = numbers > bullets && numbers >= kv ? 'ol' : 'ul';
      html.push(`<${tag}>\n${b.map(l => `  <li>${esc(l.replace(/^[-•]\s+/, '').replace(/^\d+[.)]\s+/, ''))}</li>`).join('\n')}\n</${tag}>`);
    } else if (b.length === 1 && !/[.!?"]$/.test(b[0]) && b[0].length < 120) {
      html.push(`<h2>${esc(b[0])}</h2>`);
    } else {
      const text = b.join(' ');
      if (!first) first = text;
      html.push(`<p>${esc(text)}</p>`);
    }
  }
  if (!first) throw new Error(`${filename}：正文为空`);

  const clip = limit => {
    const parts = first.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [first];
    let out = '';
    for (const p of parts) { if (out && (out + p).trim().length > limit) break; out += p; if (out.length >= limit * 0.55) break; }
    out = out.trim() || first;
    return out.length > limit ? out.slice(0, limit).replace(/\s+\S*$/, '') + '…' : out;
  };

  return { title, description: clip(158), summary: clip(195),
    category: CATEGORY[filename[0]] ?? 'Practice', bodyHtml: html.join('\n'), date };
}

// 列出某站「待发送」里的 txt
export function pendingInbox(siteId) {
  const dir = join(folderOf(siteId), '待发送');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(n => n.endsWith('.txt') && !n.startsWith('.')).sort().map(file => {
    let title = file, words = 0, error = null, slug = '';
    try {
      const raw = readFileSync(join(dir, file), 'utf8');
      const a = parseTxt(raw, file, '2000-01-01');
      title = a.title;
      words = a.bodyHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
      slug = slugFrom(file, title);
      if (!slug) error = '文件名和标题都无法转成英文网址，请把文件名改成英文';
    } catch (e) { error = e.message; }
    return { file, slug, title, words, error, source: 'inbox' };
  });
}

// 把「待发送」里的 txt 转成 content/<站>/<slug>.json，返回写入的 slug
export function importFromInbox(siteId, files, contentDir, date) {
  const dir = join(folderOf(siteId), '待发送');
  const written = [];
  for (const file of files) {
    const path = join(dir, file);
    if (!existsSync(path)) throw new Error(`文件不存在：${file}`);
    const article = parseTxt(readFileSync(path, 'utf8'), file, date);
    const slug = slugFrom(file, article.title);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`${file}：文件名和标题都无法转成英文网址，请改文件名`);
    mkdirSync(contentDir, { recursive: true });
    writeFileSync(join(contentDir, `${slug}.json`), JSON.stringify(article, null, 2));
    written.push({ slug, file });
  }
  return written;
}

// 发布成功后把原稿移进「已发送」
export function archiveInbox(siteId, files) {
  const base = folderOf(siteId);
  const done = join(base, '已发送');
  mkdirSync(done, { recursive: true });
  for (const file of files) {
    const from = join(base, '待发送', file);
    if (existsSync(from)) renameSync(from, join(done, file));
  }
}
