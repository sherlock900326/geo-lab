import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pendingInbox, importFromInbox, archiveInbox } from './inbox.mjs';

// 第二个仓库承载的站点；其余都在主仓库。与 build-site.mjs 的划分保持一致。
const SECONDARY_SITES = ['blog', 'journal', 'archive', 'folio', 'studio', 'type', 'terminal'];

export const repoOf = (siteId, root, secondary) => (SECONDARY_SITES.includes(siteId) ? secondary : root);

// 已推送到远端的文件视为「已发布」；只在本地的视为「待发布」。
function pushedFiles(repo, siteId) {
  try {
    const out = execFileSync('git', ['ls-tree', '-r', '--name-only', 'origin/main', `content/${siteId}/`],
      { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return new Set(out.split('\n').filter(Boolean).map(p => p.split('/').pop()));
  } catch {
    return null; // 取不到远端信息时不猜测，调用方按 unknown 处理
  }
}

function readArticle(folder, name) {
  try {
    const a = JSON.parse(readFileSync(join(folder, name), 'utf8'));
    return { title: a.title ?? '(无标题)', category: a.category ?? '', date: a.date ?? '', words: (a.bodyHtml ?? '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length };
  } catch {
    return { title: '(无法读取)', category: '', date: '', words: 0, broken: true };
  }
}

// 单站库存：已发布 / 待发布，以及每篇的标题和网址
export function siteLibrary(siteId, domain, root, secondary) {
  const repo = repoOf(siteId, root, secondary);
  const folder = join(repo, 'content', siteId);
  const pushed = pushedFiles(repo, siteId);
  const articles = [];

  if (existsSync(folder)) {
    for (const name of readdirSync(folder).filter(n => n.endsWith('.json')).sort()) {
      const slug = name.slice(0, -5);
      articles.push({
        slug, file: name,
        ...readArticle(folder, name),
        url: `https://${domain}/posts/${slug}`,
        state: pushed === null ? 'unknown' : pushed.has(name) ? 'published' : 'pending',
      });
    }
  }

  // home 和 blog 另有一批直接放在 posts/ 的历史文章，它们不经 content/ 管理
  // 只统计已推送到远端的文件，本地草稿不计入
  let legacy = 0;
  if (siteId === 'home' || siteId === 'blog') {
    try {
      const out = execFileSync('git', ['ls-tree', '-r', '--name-only', 'origin/main', 'posts/'],
        { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      legacy = out.split('\n').filter(n => n.endsWith('.html')).length;
    } catch {
      // 取不到远端信息时回退到本地计数
      const posts = join(repo, 'posts');
      if (existsSync(posts)) legacy = readdirSync(posts).filter(n => n.endsWith('.html')).length;
    }
  }

  const inbox = pendingInbox(siteId);

  return {
    site: siteId, domain, repo,
    inbox,
    articles,
    published: articles.filter(a => a.state === 'published').length,
    pending: articles.filter(a => a.state === 'pending').length,
    legacy,
    inboxCount: inbox.length,
    total: articles.filter(a => a.state === 'published').length + legacy,
  };
}

export function allLibraries(sites, root, secondary) {
  return sites.map(s => siteLibrary(s.id, s.domain, root, secondary));
}

// 只提交指定站的指定文章；不碰该站以外、也不碰 content/ 以外的任何改动。
export function publishPending(siteId, slugs, root, secondary, inboxFiles = []) {
  const repo = repoOf(siteId, root, secondary);
  if (inboxFiles.length) {
    const date = new Date().toISOString().slice(0, 10);
    const written = importFromInbox(siteId, inboxFiles, join(repo, 'content', siteId), date);
    for (const w of written) if (!slugs.includes(w.slug)) slugs.push(w.slug);
  }
  const paths = slugs.map(slug => `content/${siteId}/${slug}.json`);
  for (const rel of paths) if (!existsSync(join(repo, rel))) throw new Error(`文件不存在：${rel}`);

  const git = (args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();

  git(['add', '--', ...paths]);
  const staged = git(['diff', '--cached', '--name-only']).split('\n').filter(Boolean);
  // 防呆：暂存区若混入计划外文件，撤销后报错，避免误提交
  const unexpected = staged.filter(f => !paths.includes(f));
  if (unexpected.length) {
    git(['reset', 'HEAD', '--', ...staged]);
    throw new Error(`暂存区混入计划外文件，已撤销：${unexpected.join(', ')}`);
  }
  if (!staged.length) return { committed: false, pushed: false, message: '没有需要提交的改动' };

  git(['-c', 'user.name=sherlock900326', '-c', 'user.email=sherlock900326@users.noreply.github.com',
       'commit', '-m', `Publish ${slugs.length} article(s) to ${siteId}`]);
  git(['push', 'origin', 'main']);
  if (inboxFiles.length) archiveInbox(siteId, inboxFiles);
  return { committed: true, pushed: true, count: slugs.length, repo };
}
