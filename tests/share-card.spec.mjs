// 分享卡片檢查（LinkedIn、Telegram、Facebook、X 貼網址時讀的 <head> 標記）：
//   1. 每一頁都有 og:image（絕對網址、指到真的存在且是 1200×630 的 PNG 或文章自己的圖）、寬高、替代文字、og:site_name，X 用大圖卡
//   2. 文章頁 og:type＝article、有發布日期、結構化資料（BlogPosting）讀得懂且日期一致；其他頁＝website、沒有 article 標記
//   3. 文章頁 <title> 帶站名，分享卡片標題（og:title）只放文章標題
//   4. robots.txt 指到 sitemap
// 頁面清單從 dist/ 自動產生，新文章不用另外登記。

import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SITE = 'https://chungyuluo.com';
const SITE_TITLE = '駱忠宇 Chung-Yu Luo';

function walk(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) out.push(...walk(p));
		else out.push(p);
	}
	return out;
}

const pages = walk('dist')
	.filter((f) => f.endsWith('.html'))
	// 舊網址的轉址頁（只有自動跳轉，沒有版面也沒有分享卡片）不算
	.filter((f) => !readFileSync(f, 'utf8').includes('http-equiv="refresh"'))
	.map((f) => ({ file: f, path: '/' + relative('dist', f).replace(/\\/g, '/').replace(/index\.html$/, '').replace(/\.html$/, '') }));

// 從原始 HTML 取出的字串要還原實體（標題含 ' 或 & 時 Astro 會輸出 &#39;、&amp;）
const unescape = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e) => {
	if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
	return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
});
const meta = (html, attr, key) => {
	const re = new RegExp(`<meta ${attr}="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content="([^"]*)"`, 'g');
	return [...html.matchAll(re)].map((m) => unescape(m[1]));
};
const one = (html, attr, key) => {
	const v = meta(html, attr, key);
	expect(v, `${key} 剛好一個`).toHaveLength(1);
	return v[0];
};
const pngSize = (buf) => ({ sig: buf.subarray(1, 4).toString('latin1'), w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
const isPost = (path) => /^\/blog\/[^/]+\/$/.test(path);

test('至少檢查到首頁、鐵人賽、成品與一篇文章', () => {
	const paths = pages.map((p) => p.path);
	expect(paths).toContain('/');
	expect(paths).toContain('/series/');
	expect(paths).toContain('/works/');
	expect(paths, '轉址頁不算').not.toContain('/about/');
	expect(paths.some(isPost)).toBe(true);
});

test('預設分享圖是 1200×630 的 PNG', () => {
	const s = pngSize(readFileSync('dist/og-default.png'));
	expect(s).toEqual({ sig: 'PNG', w: 1200, h: 630 });
});

test('robots.txt 指到 sitemap', () => {
	const t = readFileSync('dist/robots.txt', 'utf8');
	expect(t).toMatch(/^User-agent: \*$/m);
	expect(t).toContain(`Sitemap: ${SITE}/sitemap-index.xml`);
	expect(statSync('dist/sitemap-index.xml').isFile()).toBe(true);
});

for (const { file, path } of pages) {
	test(`分享卡片 ${path}`, async ({ request }) => {
		const html = readFileSync(file, 'utf8');
		const img = one(html, 'property', 'og:image');
		expect(img.startsWith(`${SITE}/`), 'og:image 是正式網域的絕對網址').toBe(true);
		// 圖真的在：用本機預覽伺服器抓同一路徑
		const res = await request.get(new URL(img).pathname);
		expect(res.status(), `${img} 抓得到`).toBe(200);
		const s = pngSize(await res.body());
		const [w, h] = [Number(one(html, 'property', 'og:image:width')), Number(one(html, 'property', 'og:image:height'))];
		if (img === `${SITE}/og-default.png`) expect([s.w, s.h]).toEqual([1200, 630]);
		if (s.sig === 'PNG') expect([w, h], '宣告的寬高與圖檔一致').toEqual([s.w, s.h]);
		expect(one(html, 'property', 'og:image:alt').length).toBeGreaterThan(0);
		expect(one(html, 'property', 'og:site_name')).toBe(SITE_TITLE);
		// 404 頁的檔名是 404.html、標準網址是 /404/：比對時不計結尾斜線
		expect(one(html, 'property', 'og:url').replace(/\/$/, '')).toBe(`${SITE}${path}`.replace(/\/$/, ''));
		expect(one(html, 'name', 'twitter:card')).toBe('summary_large_image');

		const ogTitle = one(html, 'property', 'og:title');
		const title = unescape(html.match(/<title>([^<]*)<\/title>/)[1]);
		const ld = [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)];
		if (isPost(path)) {
			expect(one(html, 'property', 'og:type')).toBe('article');
			const published = one(html, 'property', 'article:published_time');
			expect(Number.isNaN(Date.parse(published))).toBe(false);
			expect(title).toBe(`${ogTitle}｜${SITE_TITLE}`);
			expect(ld).toHaveLength(1);
			expect(ld[0][1].includes('<'), 'JSON-LD 原文不含 <（防 </script> 跳出；BaseHead 以 \\u003c 跳脫）').toBe(false);
			const j = JSON.parse(ld[0][1]);
			expect(j['@type']).toBe('BlogPosting');
			expect(j.headline).toBe(ogTitle);
			expect(j.datePublished).toBe(published);
			expect(j.url).toBe(`${SITE}${path}`);
			expect(j.image).toBe(img);
		} else {
			expect(one(html, 'property', 'og:type')).toBe('website');
			// 一般頁：卡片標題不重複站名（站名由 og:site_name 帶）；首頁標題本身就是站名
			if (path !== '/') expect(ogTitle.includes(SITE_TITLE), `${path} 的 og:title 不該再帶站名：${ogTitle}`).toBe(false);
			expect(meta(html, 'property', 'article:published_time')).toHaveLength(0);
			expect(ld).toHaveLength(0);
		}
	});
}
