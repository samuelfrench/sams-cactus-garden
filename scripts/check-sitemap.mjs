import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The garden is one static page served from the Fly hostname (no custom domain, no router).
const origin = 'https://sams-cactus-garden.fly.dev';
const routes = ['/'];
const root = new URL('../', import.meta.url);
const read = (name) => readFile(new URL(name, root), 'utf8');

const html = await read('index.html');
assert.doesNotMatch(html, /<meta\s+name=["']robots["'][^>]*noindex/i, 'the home page must not be noindex');
const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (canonical) assert.equal(canonical, `${origin}/`, 'a canonical, if present, must match the sitemap origin');

function assertWellFormed(xml, label) {
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, '');
  const stack = [];
  for (const [, close, name, selfClose] of body.matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (selfClose) continue;
    if (close) assert.equal(stack.pop(), name, `${label}: unbalanced </${name}>`);
    else stack.push(name);
  }
  assert.deepEqual(stack, [], `${label}: unclosed elements ${stack.join(', ')}`);
}

const xml = await read('sitemap.xml');
assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n/, 'sitemap.xml must start with the XML declaration');
assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/, 'sitemap.xml must use the sitemaps.org 0.9 namespace');
assertWellFormed(xml, 'sitemap.xml');
const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
assert.deepEqual(locs, routes.map((r) => origin + r), 'sitemap.xml must list exactly the indexable routes');
assert.equal((xml.match(/<url>/g) ?? []).length, routes.length, 'sitemap.xml must have one <url> per route');

const robots = await read('robots.txt');
const sitemapLines = robots.split('\n').filter((line) => /^sitemap:/i.test(line));
assert.deepEqual(sitemapLines, [`Sitemap: ${origin}/sitemap.xml`], 'robots.txt must name the sitemap once');
assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/m, 'robots.txt must not block the site');

const dockerfile = await read('Dockerfile');
const copyLine = dockerfile.split('\n').find((line) => line.startsWith('COPY ') && line.includes('/usr/share/nginx/html'));
for (const file of ['index.html', 'robots.txt', 'sitemap.xml']) {
  assert.ok(copyLine?.split(/\s+/).includes(file), `Dockerfile must copy ${file} into the nginx root`);
}

console.log(`Sitemap valid for ${origin}: ${routes.length} URL(s)`);
