// 吉祥物（站長女兒的畫）互動檢查：
//   首頁四顆按鈕（三個人＋房子）點得到、點了加上動畫狀態 .go 並在結束後拿掉、Tab 與 Enter 可用、圖都載入成功；
//   prefers-reduced-motion: reduce 時點了不播、閒置計時器也不起；分頁不在前景時計時器停；
//   文章結尾捲到才揮一次、只自動揮一次、點了再揮；390 寬不橫向溢出。
import { test, expect } from '@playwright/test';

const POST = '/blog/ai-butler-architecture/';
const FIGS = ['小房子', '橘色的人', '粉紅色的人', '綠色的人'];
const MODES = ['paper', 'green', 'night'];
// 立刻量、不重試：toHaveCount(0)／not.toHaveClass 會自動重試到動畫播完才過，抓不到「不該有卻有」
const goCount = (page, sel) => page.locator(sel).evaluateAll((els) => els.filter((e) => e.classList.contains('go')).length);
// 記下 6～10 秒的計時器（閒置扭一下用的），以及有沒有拿 IntersectionObserver 去盯揮手的按鈕
const spy = (page) =>
	page.addInitScript(() => {
		window.__idle = 0;
		window.__io = 0;
		const st = window.setTimeout;
		window.setTimeout = (f, d, ...a) => {
			if (d >= 6000 && d <= 10000) window.__idle++;
			return st(f, d, ...a);
		};
		const ob = IntersectionObserver.prototype.observe;
		IntersectionObserver.prototype.observe = function (el) {
			if (el.hasAttribute?.('data-wave')) window.__io++;
			return ob.call(this, el);
		};
	});

test('首頁：四顆真按鈕、有朗讀名稱、圖都載入成功且帶寬高', async ({ page }) => {
	await page.goto('/');
	const btns = page.locator('.hero button.fig');
	await expect(btns).toHaveCount(4);
	for (const name of FIGS) {
		const b = page.getByRole('button', { name, exact: true });
		await expect(b).toBeVisible();
		const box = await b.boundingBox();
		expect(box.width, name).toBeGreaterThanOrEqual(40);
		expect(box.height, name).toBeGreaterThanOrEqual(40);
	}
	const imgs = await page.locator('.hero .paper img').evaluateAll((els) => els.map((i) => ({ src: i.src, ok: i.complete && i.naturalWidth > 0, w: i.getAttribute('width'), h: i.getAttribute('height'), lazy: i.loading, alt: i.getAttribute('alt') })));
	expect(imgs.length).toBe(8);
	for (const i of imgs) {
		expect(i.ok, i.src).toBe(true);
		expect(Number(i.w) > 0 && Number(i.h) > 0, i.src).toBe(true);
		expect(i.lazy, `${i.src} 首屏不 lazy`).not.toBe('lazy');
		expect(i.alt).toBe('');
	}
	await expect(page.locator('.hero figcaption')).toHaveText('圖：家裡的小畫家');
});

test('首頁：點人會加上 .go、動畫結束後拿掉；氣球一起晃', async ({ page }) => {
	await page.goto('/');
	const b = page.getByRole('button', { name: '橘色的人' });
	await expect(b).not.toHaveClass(/\bgo\b/);
	await b.click();
	await expect(b).toHaveClass(/\bgo\b/);
	await expect(page.locator('.hero .bal.go')).toHaveCount(2);
	await expect(b).not.toHaveClass(/\bgo\b/, { timeout: 3000 });
	await expect(page.locator('.hero .bal.go')).toHaveCount(0, { timeout: 4000 });
});

test('首頁：鍵盤 Tab 得到、Enter 觸發、聚焦看得見', async ({ page }) => {
	await page.goto('/');
	const b = page.getByRole('button', { name: '粉紅色的人' });
	await b.focus();
	await expect(b).toBeFocused();
	const outline = await b.evaluate((e) => getComputedStyle(e).outlineStyle + ' ' + getComputedStyle(e).outlineWidth);
	expect(outline).not.toMatch(/^none/);
	await page.keyboard.press('Enter');
	await expect(b).toHaveClass(/\bgo\b/);
	// 從頁面頂端一路 Tab 下去，四顆都碰得到
	await page.goto('/');
	const seen = new Set();
	for (let i = 0; i < 80 && seen.size < 4; i++) {
		await page.keyboard.press('Tab');
		const n = await page.evaluate(() => (document.activeElement?.matches('.hero button.fig') ? document.activeElement.getAttribute('aria-label') : null));
		if (n) seen.add(n);
	}
	expect([...seen].sort()).toEqual([...FIGS].sort());
});

test('首頁：放著不動時每 6～10 秒有一個人自己扭一下（只選人、不選房子）', async ({ page }) => {
	await page.clock.install();
	await page.goto('/');
	await page.clock.runFor(5000);
	expect(await goCount(page, '.hero *')).toBe(0);
	await page.clock.runFor(5500); // 累計 10.5 秒，必過一輪
	const label = await page.locator('.hero button.go').first().getAttribute('aria-label');
	expect(['橘色的人', '粉紅色的人', '綠色的人']).toContain(label);
});

test('reduced-motion：點了不播動畫、閒置計時器不起', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce' });
	const page = await ctx.newPage();
	await spy(page);
	await page.clock.install();
	await page.goto('/');
	const b = page.getByRole('button', { name: '綠色的人' });
	await b.click();
	expect(await goCount(page, '.hero *')).toBe(0);
	expect(await b.evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
	await page.clock.runFor(30000);
	expect(await goCount(page, '.hero *')).toBe(0);
	expect(await page.evaluate(() => window.__idle), '不起閒置計時器').toBe(0);
	await ctx.close();
});

test('分頁不在前景時計時器停；回到前景才再起', async ({ page }) => {
	await page.clock.install();
	await page.goto('/');
	await page.evaluate(() => {
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await page.clock.runFor(30000);
	expect(await goCount(page, '.hero *')).toBe(0);
	await page.evaluate(() => {
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await page.clock.runFor(10500);
	await expect(page.locator('.hero button.go')).toHaveCount(1);
});

test('頁首小圖：三種閱讀模式都在、有尺寸、載入成功', async ({ page }) => {
	await page.goto('/');
	for (const m of MODES) {
		await page.evaluate((m) => window.__readmode.set(m), m);
		await expect(page.locator('html')).toHaveAttribute('data-read', m);
		const r = await page.locator('header .mascot').evaluate((e) => {
			const i = e.querySelector('img');
			const b = e.getBoundingClientRect();
			return { w: b.width, h: b.height, ok: i.complete && i.naturalWidth > 0, bg: getComputedStyle(e).backgroundColor };
		});
		expect(r.w, m).toBeGreaterThanOrEqual(28);
		expect(r.h, m).toBeGreaterThanOrEqual(28);
		expect(r.ok, m).toBe(true);
		expect(r.bg, `${m} 貼紙底是紙色`).toBe('rgb(246, 241, 232)');
	}
});

test('其他頁的圖 lazy、首頁頁首小圖不 lazy', async ({ page }) => {
	await page.goto('/');
	expect(await page.locator('header .mascot img').getAttribute('loading')).toBe('eager');
	await page.goto(POST);
	expect(await page.locator('header .mascot img').getAttribute('loading')).toBe('lazy');
	expect(await page.locator('.end .mascot img').getAttribute('loading')).toBe('lazy');
});

test('文章結尾：捲到才揮手，自動只揮一次；點它再揮', async ({ page }) => {
	await page.setViewportSize({ width: 1000, height: 700 });
	await page.goto(POST);
	const w = page.locator('.end button[data-wave]');
	await page.waitForTimeout(500);
	expect(await goCount(page, '.end button'), '不該在揮').toBe(0);
	await w.scrollIntoViewIfNeeded();
	await expect(w).toHaveClass(/\bgo\b/);
	await expect(w).not.toHaveClass(/\bgo\b/, { timeout: 3000 });
	// 捲走再捲回來：不再自動揮
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(300);
	await w.scrollIntoViewIfNeeded();
	await page.waitForTimeout(400);
	expect(await goCount(page, '.end button'), '不該在揮').toBe(0);
	await w.click();
	await expect(w).toHaveClass(/\bgo\b/);
	await expect(w).toHaveAccessibleName(/揮手/);
});

test('文章結尾：reduced-motion 時捲到也不揮、點了也不揮', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1000, height: 700 } });
	const page = await ctx.newPage();
	await spy(page);
	await page.goto(POST);
	const w = page.locator('.end button[data-wave]');
	await w.scrollIntoViewIfNeeded();
	await page.waitForTimeout(500);
	expect(await goCount(page, '.end button'), '不該在揮').toBe(0);
	await w.click();
	expect(await goCount(page, '.end button'), '不該在揮').toBe(0);
	expect(await page.evaluate(() => window.__io), '不觀察捲動').toBe(0);
	await ctx.close();
});

test('手機 390 寬：首頁不橫向溢出、整張畫在視窗內', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto('/');
	for (const m of MODES) {
		await page.evaluate((m) => window.__readmode.set(m), m);
		const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
		expect(o.sw, m).toBeLessThanOrEqual(o.cw);
		const b = await page.locator('.hero .paper').boundingBox();
		expect(b.x).toBeGreaterThanOrEqual(0);
		expect(b.x + b.width).toBeLessThanOrEqual(390);
	}
});
