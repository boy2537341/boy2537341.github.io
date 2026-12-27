// 版面檢查：每一頁在手機（360、390）與桌機（1280）寬度下
//   1. 不會左右捲（整頁寬度不超過視窗）
//   2. 圖片都載得出來
//   3. 主控台沒有錯誤
// 頁面清單從 dist/ 的 HTML 檔自動產生，新文章不用另外登記。

import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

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
	.map((f) => '/' + relative('dist', f).replace(/\\/g, '/').replace(/index\.html$/, '').replace(/\.html$/, ''));

const WIDTHS = [360, 390, 1280];

for (const path of pages) {
	for (const width of WIDTHS) {
		test(`${path} @${width}px`, async ({ page }) => {
			const errors = [];
			page.on('console', (msg) => {
				if (msg.type() === 'error') errors.push(msg.text());
			});
			page.on('pageerror', (err) => errors.push(err.message));
			await page.setViewportSize({ width, height: 900 });
			await page.goto(path, { waitUntil: 'networkidle' });
			await page.evaluate(() => document.fonts.ready);

			const { scrollWidth, innerWidth } = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
			}));
			expect(scrollWidth, '整頁比視窗寬（手機會左右捲）').toBeLessThanOrEqual(innerWidth + 1);

			const broken = await page.evaluate(() =>
				[...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src),
			);
			expect(broken, '有圖片載不出來').toEqual([]);

			const realErrors = path === '/404' ? errors.filter((e) => !/404/.test(e)) : errors;
			expect(realErrors, '主控台有錯誤').toEqual([]);
		});
	}
}
