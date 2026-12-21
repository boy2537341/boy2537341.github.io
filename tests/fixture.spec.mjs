// 用「臨時文章」證明：沒有 summary 時「三句話看懂」整塊不出現、沒有 series 就沒有系列 chip；
// 順便驗 Note（小管家補充，think 表情）在 MDX 裡能用，以及「角色資料驅動」：臨時在 src/data/mascots.ts 加一筆假角色（並放進 HOME_LINE 站位），
// 臨時文章用 <Mascot character="zz-fake">，建置後首頁那條線與文章都要畫出它；測完把 mascots.ts 原樣寫回。
// 做法：寫一篇臨時文章到 src/content/blog，建置到另一個目錄（不動 dist），測完（成功或失敗）都把臨時文章刪掉。
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const DIR = 'src/content/blog/zz-fixture-no-summary';
const OUT = '.fixture-dist';
const DATA = 'src/data/mascots.ts';
const FAKE = "\t{ id: 'zz-fake', family: 'glitter', origin: 'imitation', src: '/mascot/p1.webp', night: '/mascot/night/p1.webp', w: 486, h: 400, label: '假角色' },\n";
const FAKE_LINE = "\t{ id: 'zz-fake', h: 50, foot: -1 },\n";
const LINE_ANCHOR = 'export const HOME_LINE: LineSlot[] = [\n';
const ANCHOR = '\t// 亮粉家：';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
let server, base;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
	const dataOrig = readFileSync(DATA, 'utf8');
	if (!dataOrig.includes(ANCHOR) || !dataOrig.includes(LINE_ANCHOR) || dataOrig.includes('zz-fake')) throw new Error('mascots.ts 的樣子不對，測試不動它');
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
	try {
		writeFileSync(DATA, dataOrig.replace(ANCHOR, FAKE + ANCHOR).replace(LINE_ANCHOR, LINE_ANCHOR + FAKE_LINE));
		execFileSync('npx', ['astro', 'build', '--outDir', OUT], { stdio: 'pipe', shell: true });
	} finally {
		writeFileSync(DATA, dataOrig);
		rmSync(DIR, { recursive: true, force: true });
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
	rmSync(OUT, { recursive: true, force: true });
	await new Promise((r) => (server ? server.close(r) : r()));
});

test('臨時文章已刪、沒有 summary 時整塊不出現', async ({ page }) => {
	expect(existsSync(DIR), '臨時文章要已刪除').toBe(false);
	await page.goto(`${base}/blog/zz-fixture-no-summary/`);
	await expect(page.locator('h1')).toHaveText('臨時測試文章');
	await expect(page.locator('.tldr')).toHaveCount(0);
	await expect(page.getByText('三句話看懂')).toHaveCount(0);
	await expect(page.locator('.chip')).toHaveCount(0);
});

test('Note 的小畫家貼紙畫得出來、有替代文字', async ({ page }) => {
	await page.goto(`${base}/blog/zz-fixture-no-summary/`);
	const m = page.locator('aside.note .mascot');
	await expect(m).toBeVisible();
	await expect(m).toHaveAttribute('role', 'img');
	await expect(page.locator('aside.note')).toContainText('小管家補充');
});

test('角色資料驅動：資料加一筆就渲染出來（首頁那條線、<Mascot character>），測完資料檔已還原', async ({ page }) => {
	expect(readFileSync(DATA, 'utf8'), 'mascots.ts 要已還原').not.toContain('zz-fake');
	await page.goto(`${base}/`);
	const fig = page.locator('.line button.kfig[data-mascot="zz-fake"]');
	await expect(fig).toHaveCount(1);
	await expect(fig).toHaveAttribute('aria-label', '假角色');
	await expect(fig).toHaveAttribute('data-origin', 'imitation');
	await expect(page.locator('.line button.kfig')).toHaveCount(6);
	await page.goto(`${base}/blog/zz-fixture-no-summary/`);
	const m = page.locator('[data-mascot="zz-fake"]');
	await expect(m).toHaveCount(1);
	await expect(m).toHaveAttribute('aria-label', '假角色');
	await expect(m.locator('img.kd')).toHaveAttribute('src', '/mascot/p1.webp');
	await expect(m.locator('img.kn')).toHaveAttribute('src', '/mascot/night/p1.webp');
});
