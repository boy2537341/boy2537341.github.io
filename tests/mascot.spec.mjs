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
// 記下 12～20 秒的計時器（閒置扭一下用的），以及有沒有拿 IntersectionObserver 去盯揮手的按鈕
const spy = (page) =>
	page.addInitScript(() => {
		window.__idle = 0;
		window.__io = 0;
		const st = window.setTimeout;
		window.setTimeout = (f, d, ...a) => {
			if (d >= 12000 && d <= 20000) window.__idle++;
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

test('首頁：放著不動時每 12～20 秒最多一個人自己扭一下（只選人、不選房子）', async ({ page }) => {
	await page.clock.install();
	await page.goto('/');
	await page.clock.runFor(11000);
	expect(await goCount(page, '.hero *'), '12 秒前不動').toBe(0);
	await page.clock.runFor(9500); // 累計 20.5 秒，必過一輪
	expect(await goCount(page, '.hero button.fig'), '最多一個人').toBe(1);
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
	await page.clock.runFor(20500);
	expect(await goCount(page, '.hero button.fig')).toBe(1);
});

test('頁首小圖：三種閱讀模式都在、有尺寸、載入成功', async ({ page }) => {
	await page.goto('/');
	for (const m of MODES) {
		await page.evaluate((m) => window.__readmode.set(m), m);
		await expect(page.locator('html')).toHaveAttribute('data-read', m);
		const r = await page.locator('header .mascot').evaluate((e) => {
			const i = e.querySelector('img');
			const b = e.getBoundingClientRect();
			const ib = i.getBoundingClientRect();
			return { w: b.width, h: b.height, ih: ib.height, ok: i.complete && i.naturalWidth > 0, bg: getComputedStyle(e).backgroundColor };
		});
		expect(r.w, m).toBeGreaterThanOrEqual(28);
		expect(r.h, m).toBeGreaterThanOrEqual(28);
		expect(r.ok, m).toBe(true);
		expect(r.bg, `${m} 不墊貼紙底`).toBe('rgba(0, 0, 0, 0)');
		expect(r.ih, `${m} 圖本身有尺寸`).toBeGreaterThanOrEqual(24);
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

test('頁首／補充框／文章結尾完全不自己動：只有首頁整張畫有閒置計時器', async ({ page }) => {
	await spy(page);
	await page.clock.install();
	await page.goto(POST);
	await page.clock.runFor(60000);
	expect(await page.evaluate(() => window.__idle), '文章頁沒有 12～20 秒計時器').toBe(0);
	expect(await goCount(page, 'header .mascot, .end button, .mascot'), '沒有東西在動').toBe(0);
});

test('首頁：畫離開視窗就停計時器，捲回來才再起', async ({ page }) => {
	await page.clock.install();
	await page.goto('/');
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await page.waitForTimeout(300);
	await page.clock.runFor(60000);
	expect(await goCount(page, '.hero button.fig'), '看不到時不動').toBe(0);
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(300);
	await page.clock.runFor(20500);
	expect(await goCount(page, '.hero button.fig')).toBe(1);
});

// 構圖：各層照原畫座標（百分比，來自切圖時量到的 meta）等比放回，不對齊、不等高、不置中
const ORIG = {
	cloud: [0, 2.69, 100], balloonL: [6.02, 24.68, 12], balloonR: [91.03, 12.67, 7.76], grass: [0, 77.65, 95.03],
	house: [76.28, 53.34, 11.02], orange: [18.01, 45.32, 22.01], pink: [38.28, 42.01, 17.74], green: [51.28, 39.99, 27.02],
};
test('首頁整張畫：每一層都在原畫座標上（動畫全關）', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
	const page = await ctx.newPage();
	await page.goto('/');
	const r = await page.locator('.hero .paper').evaluate((p) => {
		const pb = p.getBoundingClientRect();
		const L = pb.left + p.clientLeft, T = pb.top + p.clientTop;
		return [...p.querySelectorAll('img')].map((i) => {
			const b = i.getBoundingClientRect();
			return { src: i.getAttribute('src'), left: ((b.left - L) / p.clientWidth) * 100, top: ((b.top - T) / p.clientHeight) * 100, width: (b.width / p.clientWidth) * 100 };
		});
	});
	expect(r.length).toBe(8);
	for (const x of r) {
		const k = x.src.match(/\/(\w+)\.webp/)[1];
		const [l, t, w] = ORIG[k];
		expect(Math.abs(x.left - l), k + ' left').toBeLessThan(0.3);
		expect(Math.abs(x.top - t), k + ' top').toBeLessThan(0.3);
		expect(Math.abs(x.width - w), k + ' width').toBeLessThan(0.3);
	}
	await ctx.close();
});

test('紙偶動畫：分格（steps）、時間照規格；定位在外層、動畫只在內層', async ({ page }) => {
	await page.goto('/');
	const b = page.getByRole('button', { name: '橘色的人' });
	await b.click();
	const q = await page.evaluate(() => {
		const g = (e) => { const c = getComputedStyle(e); return { name: c.animationName, dur: c.animationDuration, fn: c.animationTimingFunction }; };
		const fig = document.querySelector('.hero button.fig.go');
		const bal = document.querySelector('.hero .bal.go');
		return { fig: g(fig), figIn: g(fig.querySelector('.m')), bal: g(bal), balIn: g(bal.querySelector('.m')) };
	});
	expect(q.fig.name, '外層（定位）不放動畫').toBe('none');
	expect(q.bal.name).toBe('none');
	expect(q.figIn.dur).toBe('0.54s');
	expect(q.balIn.dur).toBe('1.5s');
	for (const k of ['figIn', 'balIn']) {
		expect(q[k].name).not.toBe('none');
		expect(q[k].fn, k + ' 分格').toMatch(/^steps\(1(, (end|jump-end))?\)$/);
	}
	await page.goto(POST);
	const w = page.locator('.end button[data-wave]');
	await w.scrollIntoViewIfNeeded();
	await w.click();
	const wv = await w.locator('img').evaluate((i) => { const c = getComputedStyle(i); return [c.animationDuration, c.animationTimingFunction]; });
	expect(wv[0]).toBe('0.8s');
	expect(wv[1]).toMatch(/^steps\(1(, (end|jump-end))?\)$/);
});

test('舊的向量吉祥物不再出現在任何頁面', async ({ page }) => {
	for (const u of ['/', POST, '/blog/', '/about/', '/series/', '/works/']) {
		await page.goto(u);
		expect(await page.locator('svg.mascot, [data-mood]').count(), u).toBe(0);
	}
});

test('夜間的整張畫改用降明度的紙色，不對圖套濾鏡；紙張與豆沙綠同一張紙', async ({ page }) => {
	await page.goto('/');
	const bg = {};
	for (const m of MODES) {
		await page.evaluate((m) => window.__readmode.set(m), m);
		bg[m] = await page.locator('.hero .paper').evaluate((p) => ({ bg: getComputedStyle(p).backgroundColor, f: [...p.querySelectorAll('*')].map((e) => getComputedStyle(e).filter).filter((x) => x !== 'none') }));
		expect(bg[m].f, m + ' 沒有濾鏡').toEqual([]);
	}
	expect(bg.paper.bg).toBe('rgb(246, 241, 232)');
	expect(bg.green.bg).toBe(bg.paper.bg);
	expect(bg.night.bg).toBe('rgb(216, 207, 188)');
});
