// 逐篇分享圖檢查（讀 dist/，不需要瀏覽器）：
//   1. 文章頁的 og:image 若是自動產圖（/og/<代號>.png；代號＝文章頁網址 /blog/<代號>/ 的路徑，可含斜線與中文）→ 檔案在、是 PNG、1200×630，og:image:width／height／alt 對（alt＝文章標題）
//   2. 文章有可用分享圖（shareImage）或封面圖時不產自動圖；填了 shareImage 的文章，og:image／結構化資料指到那張圖（內容與原檔相同、1200×630），內文不顯示
//   3. 非文章頁一律是全站預設圖
//   4. 草稿不產圖、不出現在任何輸出；dist/og/ 底下的圖都對得到一篇已發布文章
import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import sharp from 'sharp';

const SITE = 'https://chungyuluo.com';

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
	// 舊網址的轉址頁沒有分享卡片，不算
	.filter((f) => !readFileSync(f, 'utf8').includes('http-equiv="refresh"'))
	.map((f) => ({ file: f, path: '/' + relative('dist', f).replace(/\\/g, '/').replace(/index\.html$/, '').replace(/\.html$/, '') }));
const unescape = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_m, e) => {
	if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
	return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
});
const og = (html, key) => unescape(html.match(new RegExp(`<meta property="${key}" content="([^"]*)"`))?.[1] ?? '');
// 文章頁＝og:type 是 article 的頁面（不推算檔名規則：代號直接取產出的網址，與產圖端同一個來源；巢狀目錄、大寫、空格、點、中文檔名都一致）
const isArticle = (file) => /<meta property="og:type" content="article"/.test(readFileSync(file, 'utf8'));
const postIdOf = (path) => decodeURIComponent(path.replace(/^\/blog\//, '').replace(/\/$/, ''));

// 原始碼端：哪些 md／mdx 是草稿（遞迴找；用 frontmatter 的標題比對輸出，不自己推文章代號）
function sourceDrafts() {
	const out = [];
	for (const f of walk('src/content/blog').filter((f) => /\.mdx?$/.test(f))) {
		const fm = readFileSync(f, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
		if (!/^draft:\s*true\s*$/m.test(fm)) continue;
		const title = fm.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1];
		out.push({ file: f, title });
	}
	return out;
}

test('至少有一篇文章頁', () => {
	expect(pages.some((p) => isArticle(p.file))).toBe(true);
});

for (const { file, path } of pages.filter((p) => isArticle(p.file))) {
	test(`文章頁分享圖 ${path}`, async () => {
		const html = readFileSync(file, 'utf8');
		const img = og(html, 'og:image');
		const id = postIdOf(path);
		if (img.startsWith(`${SITE}/og/`)) {
			expect(img, '自動圖網址＝/og/<代號>.png').toBe(new URL(`/og/${id}.png`, SITE).href);
			const f = `dist/og/${id}.png`;
			expect(existsSync(f), `${f} 存在`).toBe(true);
			const m = await sharp(f).metadata();
			expect([m.format, m.width, m.height]).toEqual(['png', 1200, 630]);
			expect([og(html, 'og:image:width'), og(html, 'og:image:height')]).toEqual(['1200', '630']);
			expect(og(html, 'og:image:alt'), 'alt＝文章標題').toBe(og(html, 'og:title'));
			expect(img).toBe(og(html, 'og:image'));
			expect(html).toContain(`"image":"${img}"`);
			expect(html).toContain(`<meta name="twitter:image:alt" content=`);
		} else {
			// 用了封面圖：不該有多餘的自動圖
			expect(existsSync(`dist/og/${id}.png`), '有封面圖就不產自動圖').toBe(false);
			expect(img).not.toBe(`${SITE}/og-default.png`);
		}
	});
}

for (const { file, path } of pages.filter((p) => !isArticle(p.file))) {
	test(`非文章頁用預設圖 ${path}`, () => {
		const html = readFileSync(file, 'utf8');
		expect(og(html, 'og:image')).toBe(`${SITE}/og-default.png`);
	});
}

// 原始碼端填了 shareImage 的文章（代號＝資料夾名）
const shared = walk('src/content/blog')
	.filter((f) => /[\\/]index\.mdx?$/.test(f))
	.map((f) => ({ file: f.replace(/\\/g, '/'), share: readFileSync(f, 'utf8').match(/^---\r?\n[\s\S]*?^shareImage:\s*(\S+)[\s\S]*?^---/m)?.[1] }))
	.filter((p) => p.share);

test('至少有一篇填了 shareImage', () => {
	expect(shared.length).toBeGreaterThan(0);
});

for (const { file, share } of shared) {
	const id = file.split('/').at(-2);
	test(`shareImage 用在分享、不顯示在內文 /blog/${id}/`, async () => {
		const html = readFileSync(`dist/blog/${id}/index.html`, 'utf8');
		const img = og(html, 'og:image');
		expect(img.startsWith(`${SITE}/_astro/share.`), img).toBe(true);
		const out = readFileSync(join('dist', new URL(img).pathname));
		expect(out.equals(readFileSync(join(file, '..', share))), '輸出的圖與原檔一個位元組都不差').toBe(true);
		const m = await sharp(out).metadata();
		expect([m.format, m.width, m.height]).toEqual(['png', 1200, 630]);
		expect([og(html, 'og:image:width'), og(html, 'og:image:height')]).toEqual(['1200', '630']);
		expect(og(html, 'og:image:alt')).toBe(og(html, 'og:title'));
		expect(html).toContain(`"image":"${img}"`);
		const body = html.slice(html.indexOf('<body'));
		expect(body.replace(/<script type="application\/ld\+json">[^<]*<\/script>/, ''), '內文沒有這張圖').not.toContain('/_astro/share.');
		expect(existsSync(`dist/og/${id}.png`)).toBe(false);
	});
}

test('草稿不產圖、不出現在輸出；dist/og/ 每張圖都對得到已發布文章', () => {
	const published = new Set(pages.filter((p) => isArticle(p.file)).map((p) => postIdOf(p.path)));
	const pngs = existsSync('dist/og') ? walk('dist/og').map((f) => relative('dist/og', f).replace(/\\/g, '/')) : [];
	for (const f of pngs) expect(published.has(f.replace(/\.png$/, '')), `dist/og/${f} 對不到已發布文章`).toBe(true);
	for (const d of sourceDrafts()) {
		if (!d.title) continue;
		const hit = walk('dist').filter((f) => /\.(html|xml|txt|json)$/.test(f)).filter((f) => readFileSync(f, 'utf8').includes(d.title));
		expect(hit, `草稿 ${d.file} 的標題出現在輸出`).toEqual([]);
	}
});
