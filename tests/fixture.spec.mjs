// 用「臨時文章」證明：沒有 summary 時「三句話看懂」整塊不出現、沒有 series 就沒有系列 chip；
// 順便驗 Note（小管家補充，think 表情）在 MDX 裡能用。
// 另外一組臨時文章（zz-as-*：雙日期、草稿、一般、帶時間的日期、slug 覆寫、檔名大寫、巢狀目錄、標題與摘要含特殊字元）
// 跟同一次建置一起產出，用來驗 llms.txt／sitemap／結構化資料：草稿不漏、日期優先序、每篇已發布文章都列、不標而不是標錯。
// 順便驗 Note（小管家補充，think 表情）在 MDX 裡能用，以及「角色資料驅動」：臨時在 src/data/mascots.ts 加一筆假角色（並放進首頁 HOME_GALLERY 的作品），
// 臨時文章用 <Mascot character="zz-fake">，建置後首頁作品區與文章都要畫出它；測完把 mascots.ts 原樣寫回。
// 做法：寫一篇臨時文章到 src/content/blog，建置到另一個目錄（不動 dist），測完（成功或失敗）都把臨時文章刪掉。
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { oneLine } from '../src/lib/llms-text.mjs';

const DIR = 'src/content/blog/zz-fixture-no-summary';
const OUT = '.fixture-dist';
const BLOG = 'src/content/blog';
const SITE = 'https://chungyuluo.com';
// 無意義的測試字；自己建、自己刪（entries 是 src/content/blog 底下的檔名或目錄名）
const AS_ENTRIES = ['zz-as-both.md', 'zz-as-draft', 'zz-as-plain', 'zz-as-spacetime.md', 'zz-as-notz.md', 'zz-as-slugged.md', 'ZZ-As-Upper.md', 'zz-as-nest', 'zz-as-life.md', 'zz-as-eval.md'];
const q = (v) => JSON.stringify(v); // JSON 字串也是合法的 YAML 雙引號字串
const post = (fm) => `---\n${Object.entries({ description: q('測試用說明'), tags: "['測試']", draft: 'false', ...fm }).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n\n測試內文。\n`;
const TRICKY_TITLE = 'ZZ [括號] 測試 <b> "引" & 符號';
const TRICKY_DESC = '說明第一行\n說明第二行 <i> & "引"';
const TRICKY_SUMMARY = ['第一句帶\n換行。', '第二句有 <b> 與 "引" 與 &。', '第三句。'];
function writeAsPosts() {
	const w = (rel, text) => {
		mkdirSync(join(BLOG, rel, '..'), { recursive: true });
		writeFileSync(join(BLOG, rel), text);
	};
	w('zz-as-both.md', post({ title: q(TRICKY_TITLE), description: q(TRICKY_DESC), pubDate: '2026-12-01', updatedDate: '2026-12-15T23:30:00+08:00', summary: JSON.stringify(TRICKY_SUMMARY) }));
	w('zz-as-draft/index.md', post({ title: q('ZZDRAFTMARK 草稿標題'), description: q('ZZDRAFTMARK 草稿說明'), pubDate: '2026-12-03', draft: 'true', summary: JSON.stringify(['ZZDRAFTMARK 一。', 'ZZDRAFTMARK 二。', 'ZZDRAFTMARK 三。']) }));
	w('zz-as-plain/index.md', post({ title: q('ZZ 一般文章'), pubDate: '2026-12-02' }));
	w('zz-as-spacetime.md', post({ title: q('ZZ 空白分隔時間'), pubDate: '2026-12-10 23:30:00' }));
	w('zz-as-notz.md', post({ title: q('ZZ 無時區時間'), pubDate: '2026-12-10T23:30:00' }));
	w('zz-as-slugged.md', post({ title: q('ZZ slug 覆寫'), pubDate: '2026-12-04', slug: 'zz-as-custom' }));
	w('ZZ-As-Upper.md', post({ title: q('ZZ 檔名大寫'), pubDate: '2026-12-05' }));
	// 首頁只放最新 2 篇：這兩篇的日期要比任何真實文章都新，才一定會出現在首頁
	w('zz-as-life.md', post({ title: q('ZZ 生活類'), pubDate: '2099-01-02', series: 'life', conclusion: 'adopt' }));
	w('zz-as-eval.md', post({ title: q('ZZ 評估類'), pubDate: '2099-01-01', conclusion: 'adopt' }));
	w('zz-as-nest/sub/index.md', post({ title: q('ZZ 巢狀目錄'), pubDate: '2026-12-06' }));
}
function removeAsPosts() {
	for (const n of AS_ENTRIES) rmSync(join(BLOG, n), { recursive: true, force: true });
}
const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const ldOfOut = (id) => {
	const m = readFileSync(join(OUT, 'blog', id, 'index.html'), 'utf8').match(/<script type="application\/ld\+json">([^<]*)<\/script>/);
	return m ? JSON.parse(m[1]) : null;
};
const DATA = 'src/data/mascots.ts';
const FAKE = "\t{ id: 'zz-fake', family: 'glitter', origin: 'imitation', src: '/mascot/p1.webp', night: '/mascot/night/p1.webp', w: 486, h: 400, label: '假角色' },\n";
const FAKE_WORK = "\t\t{ id: 'zz-fake', name: '假作品', medium: '測試' },\n";
const WORK_ANCHOR = '\tworks: [\n';
const ANCHOR = '\t// 亮粉家：';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
let server, base;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
	const dataOrig = readFileSync(DATA, 'utf8');
	if (!dataOrig.includes(ANCHOR) || dataOrig.split(WORK_ANCHOR).length !== 2 || dataOrig.includes('zz-fake')) throw new Error('mascots.ts 的樣子不對，測試不動它');
	mkdirSync(DIR, { recursive: true });
	writeFileSync(
		join(DIR, 'index.mdx'),
		`---
title: 臨時測試文章
description: 版面測試用，測完就刪。
pubDate: 2026-12-20
draft: false
tags: ['測試']
---

import Note from '../../../components/Note.astro';
import Mascot from '../../../components/Mascot.astro';

## 第一節

內文一句話，帶一個[連結](https://example.com)。

<Note>這是補充。</Note>

<Mascot character="zz-fake" label="假角色" />
`,
	);
	writeAsPosts();
	try {
		writeFileSync(DATA, dataOrig.replace(ANCHOR, FAKE + ANCHOR).replace(WORK_ANCHOR, WORK_ANCHOR + FAKE_WORK));
		execFileSync('npx', ['astro', 'build', '--outDir', OUT], { stdio: 'pipe', shell: true });
	} finally {
		writeFileSync(DATA, dataOrig);
		rmSync(DIR, { recursive: true, force: true });
		removeAsPosts();
	}
	server = createServer((req, res) => {
		let p = join(OUT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
		if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
		if (!existsSync(p)) return res.writeHead(404).end();
		res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
	});
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	base = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
	rmSync(DIR, { recursive: true, force: true });
	removeAsPosts();
	rmSync(OUT, { recursive: true, force: true });
	await new Promise((r) => (server ? server.close(r) : r()));
});

test('臨時文章已刪、沒有 summary 時整塊不出現', async ({ page }) => {
	expect(existsSync(DIR), '臨時文章要已刪除').toBe(false);
	for (const n of AS_ENTRIES) expect(existsSync(join(BLOG, n)), `${n} 要已刪除`).toBe(false);
	await page.goto(`${base}/blog/zz-fixture-no-summary/`);
	await expect(page.locator('h1')).toHaveText('臨時測試文章');
	await expect(page.locator('.tldr')).toHaveCount(0);
	await expect(page.getByText('三句話看懂')).toHaveCount(0);
	await expect(page.locator('.chip')).toHaveCount(0);
});

test('結論那一行：生活類填了也不顯示（文章頁、文章列表、首頁），其他類照舊', async ({ page }) => {
	for (const [id, n] of [['zz-as-life', 0], ['zz-as-eval', 1]]) {
		await page.goto(`${base}/blog/${id}/`);
		await expect(page.locator('.conclusion'), `${id} 文章頁`).toHaveCount(n);
		await page.goto(`${base}/blog/`);
		await expect(page.locator('ul.posts li').filter({ has: page.locator(`a[href="/blog/${id}/"]`) }).locator('.conclusion'), `${id} 文章列表`).toHaveCount(n);
		await page.goto(`${base}/`);
		await expect(page.locator(`a.post[href="/blog/${id}/"]`), `${id} 在首頁`).toHaveCount(1);
		await expect(page.locator(`a.post[href="/blog/${id}/"] .conclusion`), `${id} 首頁`).toHaveCount(n);
	}
});

test('Note 的小畫家貼紙畫得出來、有替代文字', async ({ page }) => {
	await page.goto(`${base}/blog/zz-fixture-no-summary/`);
	const m = page.locator('aside.note .mascot');
	await expect(m).toBeVisible();
	await expect(m).toHaveAttribute('role', 'img');
	await expect(page.locator('aside.note')).toContainText('小管家補充');
});

// ───── 以下驗 llms.txt／sitemap／結構化資料（用 zz-as-* 臨時文章，跟真實內容無關）─────
const asIds = () => walk(join(OUT, 'blog')).filter((f) => f.endsWith('index.html')).map((f) => f.slice(join(OUT, 'blog').length + 1, -'/index.html'.length).replaceAll('\\', '/')).filter(Boolean);
const sitemapUrls = () =>
	readdirSync(OUT)
		.filter((n) => /^sitemap-\d+\.xml$/.test(n))
		.flatMap((n) => [...readFileSync(join(OUT, n), 'utf8').matchAll(/<url>(.*?)<\/url>/gs)].map((m) => ({ loc: (m[1].match(/<loc>([^<]+)<\/loc>/) || [])[1], lastmod: (m[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] })));
const llmsLines = () => readFileSync(join(OUT, 'llms.txt'), 'utf8').split('\n');
const lineOf = (id) => llmsLines().filter((l) => l.includes(`](${SITE}/blog/${id}/)`));

test('草稿不漏：任何輸出檔都沒有草稿的字樣、也沒有草稿頁', () => {
	expect(existsSync(join(OUT, 'blog/zz-as-draft')), '草稿頁不產出').toBe(false);
	const hits = walk(OUT).filter((f) => /\.(html|xml|txt|json|js)$/.test(f) && readFileSync(f, 'utf8').includes('ZZDRAFTMARK'));
	expect(hits, '沒有任何輸出檔含草稿字樣').toEqual([]);
	for (const f of ['llms.txt', 'rss.xml']) expect(readFileSync(join(OUT, f), 'utf8'), f).not.toContain('zz-as-draft');
	expect(sitemapUrls().some((u) => u.loc.includes('zz-as-draft'))).toBe(false);
});

test('llms.txt 列出全部已發布文章（含巢狀、slug 覆寫、檔名大寫），每篇一行', () => {
	const ids = asIds();
	for (const id of ['zz-as-both', 'zz-as-plain', 'zz-as-spacetime', 'zz-as-notz', 'zz-as-custom', 'zz-as-upper', 'zz-as-nest/sub', 'zz-fixture-no-summary']) expect(ids, `${id} 有頁`).toContain(id);
	expect(ids.length, '還有真實文章').toBeGreaterThan(8);
	const lines = llmsLines();
	for (const id of ids) expect(lineOf(id).length, `${id} 在 llms.txt 剛好一行`).toBe(1);
	const from = lines.indexOf('## 文章');
	const to = lines.indexOf('## 其他頁面');
	expect(lines.slice(from + 1, to).filter((l) => l.startsWith('- ')).length, '文章節行數＝已發布文章數').toBe(ids.length);
	for (const l of lines.slice(from + 1, to).filter((x) => x.startsWith('- '))) expect(l, '分隔是半形冒號加空白').toMatch(/^- \[.+\]\(https:\/\/[^)\s]+\): .+（\d{4}-\d{2}-\d{2} 發布(、\d{4}-\d{2}-\d{2} 更新)?）$/);
});

test('特殊字元：標題方括號被換掉、摘要換行收成空白，其他字元原樣', () => {
	const [l] = lineOf('zz-as-both');
	expect(l.startsWith('- [ZZ ［括號］ 測試 <b> "引" & 符號](')).toBe(true);
	expect(l).toContain('): ' + oneLine(TRICKY_SUMMARY.join('')));
	expect(l).not.toMatch(/\n/);
	// 沒有三句摘要的用說明文字（同樣收成一行）
	const [d] = lineOf('zz-as-plain');
	expect(d).toContain('): 測試用說明（2026-12-02 發布）');
	// 結構化資料的摘要換行保留，llms.txt 這邊收成一行
	expect(ldOfOut('zz-as-both').abstract).toBe(TRICKY_SUMMARY.join(''));
});

test('日期：updatedDate 優先；llms.txt 與 sitemap、結構化資料用同一個瞬間', () => {
	const [l] = lineOf('zz-as-both');
	expect(l).toContain('（2026-12-01 發布、2026-12-15 更新）');
	const u = sitemapUrls().find((x) => x.loc === `${SITE}/blog/zz-as-both/`);
	expect(u?.lastmod, 'lastmod 用 updatedDate').toBe('2026-12-15T15:30:00.000Z');
	expect(ldOfOut('zz-as-both').dateModified).toBe('2026-12-15T15:30:00.000Z');
	expect(ldOfOut('zz-as-both').datePublished).toBe('2026-12-01T00:00:00.000Z');
	// 帶時間的寫法：lastmod 與結構化資料必須一致（不管建置機器在哪個時區）
	for (const id of ['zz-as-spacetime', 'zz-as-notz']) {
		const x = sitemapUrls().find((y) => y.loc === `${SITE}/blog/${id}/`);
		const ld = ldOfOut(id);
		expect(x?.lastmod, `${id} 有 lastmod`).toBeTruthy();
		expect(Date.parse(x.lastmod), id).toBe(Date.parse(ld.dateModified || ld.datePublished));
	}
	expect(sitemapUrls().find((y) => y.loc === `${SITE}/blog/zz-as-spacetime/`)?.lastmod).toBe('2026-12-10T23:30:00.000Z');
});

test('對不上代號的文章不標 lastmod（不標，而不是標錯）：slug 覆寫、檔名大寫、巢狀目錄', () => {
	for (const id of ['zz-as-custom', 'zz-as-upper', 'zz-as-nest/sub']) {
		const x = sitemapUrls().find((y) => y.loc === `${SITE}/blog/${id}/`);
		expect(x, `${id} 在 sitemap 裡`).toBeTruthy();
		expect(x.lastmod, `${id} 不標`).toBeUndefined();
	}
});

test('沒填 shareImage 的文章照舊用自動產的分享圖', () => {
	for (const id of ['zz-as-plain', 'zz-as-both', 'zz-fixture-no-summary']) {
		const html = readFileSync(join(OUT, 'blog', id, 'index.html'), 'utf8');
		expect(html).toContain(`<meta property="og:image" content="${SITE}/og/${id}.png">`);
		expect(ldOfOut(id).image).toBe(`${SITE}/og/${id}.png`);
		expect(existsSync(join(OUT, 'og', `${id}.png`)), `${id} 有產圖`).toBe(true);
	}
});

test('角色資料驅動：資料加一筆就渲染出來（首頁作品區、<Mascot character>），測完資料檔已還原', async ({ page }) => {
	expect(readFileSync(DATA, 'utf8'), 'mascots.ts 要已還原').not.toContain('zz-fake');
	await page.goto(`${base}/`);
	const li = page.locator('[data-home-gallery] .works li');
	await expect(li).toHaveCount(4);
	await expect(li.first().locator('b')).toHaveText('假作品');
	await expect(li.first().locator('img')).toHaveAttribute('src', '/mascot/p1.webp');
	await page.goto(`${base}/blog/zz-fixture-no-summary/`);
	const m = page.locator('[data-mascot="zz-fake"]');
	await expect(m).toHaveCount(1);
	await expect(m).toHaveAttribute('aria-label', '假角色');
	await expect(m.locator('img.kd')).toHaveAttribute('src', '/mascot/p1.webp');
	await expect(m.locator('img.kn')).toHaveAttribute('src', '/mascot/night/p1.webp');
});
