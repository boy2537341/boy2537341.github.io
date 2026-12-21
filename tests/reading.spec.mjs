// 護眼閱讀模式、新版面的檢查：
//   對比（三種模式各自實際算出 WCAG 對比 ≥4.5）、預設跟系統深淺色、選過會記住、第一次繪製前就設好、
//   沒有 JavaScript 也能用夜間配色、360px 不橫捲、目錄連結都指得到、四種表情的小管家都畫得出來、切換鈕可及性。
import { test, expect } from '@playwright/test';

const MODES = ['paper', 'green', 'night'];
const POST = '/blog/ai-butler-architecture/';

const lum = ([r, g, b]) => {
	const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
	const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
};
const rgb = (s) => {
	s = s.trim();
	if (s.startsWith('#')) {
		const h = s.length === 4 ? [...s.slice(1)].map((c) => c + c).join('') : s.slice(1);
		return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
	}
	return s.match(/[\d.]+/g).slice(0, 3).map(Number);
};

async function setMode(page, m) {
	await page.evaluate((m) => window.__readmode.set(m), m);
	await expect(page.locator('html')).toHaveAttribute('data-read', m);
}

for (const m of MODES) {
	test(`對比 ${m}：內文、次要文字、連結（螢光筆＋底色）都 ≥4.5`, async ({ page }) => {
		// 關掉顏色轉場，才不會量到轉到一半的顏色
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto(POST);
		await setMode(page, m);
		const c = await page.evaluate(() => {
			const cs = (el) => getComputedStyle(el);
			const v = (n) => cs(document.documentElement).getPropertyValue(n);
			const a = document.querySelector('.prose p a');
			return {
				body: cs(document.body).color,
				bg: cs(document.body).backgroundColor,
				soft: cs(document.querySelector('.post-head .meta')).color,
				linkColor: cs(a).color,
				linkImage: cs(a).backgroundImage,
				mark: v('--mark'),
			};
		});
		const bg = rgb(c.bg);
		expect(ratio(rgb(c.body), bg), '內文對底色').toBeGreaterThanOrEqual(4.5);
		expect(ratio(rgb(c.soft), bg), '次要文字對底色').toBeGreaterThanOrEqual(4.5);
		expect(c.linkImage, '連結要有螢光筆底').toContain('gradient');
		expect(ratio(rgb(c.linkColor), rgb(c.mark)), '連結文字對螢光筆').toBeGreaterThanOrEqual(4.5);
		expect(ratio(rgb(c.linkColor), bg), '連結文字對底色').toBeGreaterThanOrEqual(4.5);
	});
}

test.describe('預設跟系統深色', () => {
	test.use({ colorScheme: 'dark' });
	test('深色 → 夜間', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('data-read', 'night');
	});
	test('沒有 JavaScript 也是夜間配色', async ({ browser }) => {
		const ctx = await browser.newContext({ colorScheme: 'dark', javaScriptEnabled: false });
		const page = await ctx.newPage();
		await page.goto('/');
		expect(await page.evaluate(() => document.documentElement.hasAttribute('data-read'))).toBe(false);
		const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
		expect(rgb(bg)).toEqual(rgb('#1c1a17'));
		await ctx.close();
	});
});

test.describe('預設跟系統淺色', () => {
	test.use({ colorScheme: 'light' });
	test('淺色 → 紙張', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('data-read', 'paper');
	});
	test('沒選過時系統深淺色改變會跟著換', async ({ page }) => {
		await page.goto('/');
		await page.emulateMedia({ colorScheme: 'dark' });
		await expect(page.locator('html')).toHaveAttribute('data-read', 'night');
		await page.emulateMedia({ colorScheme: 'light' });
		await expect(page.locator('html')).toHaveAttribute('data-read', 'paper');
	});
	test('選豆沙綠後重新載入還是豆沙綠；只存 localStorage readmode、沒有 cookie', async ({ page, context }) => {
		await page.goto('/');
		await page.getByRole('button', { name: '豆沙綠' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-read', 'green');
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-read', 'green');
		await expect(page.getByRole('button', { name: '豆沙綠' })).toHaveAttribute('aria-pressed', 'true');
		expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['readmode']);
		expect(await page.evaluate(() => localStorage.getItem('readmode'))).toBe('green');
		const own = (await context.cookies()).filter((c) => c.domain.includes('127.0.0.1'));
		expect(own).toEqual([]);
		// 選過之後系統深淺色改變不再影響
		await page.emulateMedia({ colorScheme: 'dark' });
		await expect(page.locator('html')).toHaveAttribute('data-read', 'green');
	});
	test('第一次繪製前（body 還沒解析）data-read 就設好了', async ({ page }) => {
		await page.addInitScript(() => {
			window.__probe = { at: null };
			new MutationObserver(() => {
				if (window.__probe.at === null && document.documentElement.hasAttribute('data-read')) {
					window.__probe.at = { bodyExists: !!document.body, state: document.readyState };
				}
			}).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-read'] });
		});
		await page.goto('/');
		const at = await page.evaluate(() => window.__probe.at);
		expect(at, '有觀察到 data-read 被設定').not.toBeNull();
		expect(at.bodyExists, '設定時 body 還不存在＝還在解析 head').toBe(false);
	});
	test('切換鈕：aria-pressed 正確、觸控目標 ≥44px、有 focus-visible 樣式', async ({ page }) => {
		await page.goto('/');
		const btns = page.locator('.modes button');
		await expect(btns).toHaveCount(3);
		for (let i = 0; i < 3; i++) {
			const box = await btns.nth(i).boundingBox();
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.width).toBeGreaterThanOrEqual(44);
		}
		await expect(page.getByRole('button', { name: '紙張' })).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: '夜間' }).focus();
		await page.keyboard.press('Tab');
		await page.keyboard.press('Shift+Tab');
		const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
		expect(outline).not.toBe('none');
		await page.keyboard.press('Enter');
		await expect(page.locator('html')).toHaveAttribute('data-read', 'night');
		await expect(page.getByRole('button', { name: '夜間' })).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByRole('button', { name: '紙張' })).toHaveAttribute('aria-pressed', 'false');
	});
});

for (const m of MODES) {
	for (const path of ['/', POST]) {
		test(`360px 不橫捲：${m} ${path}`, async ({ page }) => {
			await page.setViewportSize({ width: 360, height: 800 });
			await page.goto(path);
			await setMode(page, m);
			await page.evaluate(() => document.fonts.ready);
			const w = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: innerWidth }));
			expect(w.s).toBeLessThanOrEqual(w.i + 1);
		});
	}
}

for (const [name, width] of [['桌機', 1280], ['手機', 390]]) {
	test(`目錄連結都指到存在的 id（${name}）`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(POST, { waitUntil: 'networkidle' });
		const info = await page.evaluate(() => {
			const links = [...document.querySelectorAll('[data-toc-list] a')];
			return {
				hrefs: links.map((a) => a.getAttribute('href')),
				missing: links.filter((a) => !document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))).map((a) => a.getAttribute('href')),
			};
		});
		expect(info.hrefs.length).toBeGreaterThan(5);
		expect(info.missing).toEqual([]);
		// 有 JavaScript 時五個階段標題也收進來
		for (let i = 0; i < 5; i++) expect(info.hrefs).toContain(`#as-h${i}`);
		const visible = await page.locator(width >= 1000 ? 'aside.toc' : 'details.toc-m').isVisible();
		expect(visible).toBe(true);
	});
}

test('捲動時目錄標出目前段落', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto(POST, { waitUntil: 'networkidle' });
	await page.evaluate(() => document.getElementById('as-h2').scrollIntoView());
	await expect(page.locator('aside.toc a.on')).toHaveAttribute('href', '#as-h2');
});

test('「三句話看懂」有 summary 時剛好 3 句', async ({ page }) => {
	await page.goto(POST);
	await expect(page.locator('.tldr li')).toHaveCount(3);
});

test('小管家：hi／happy／night 在首頁畫得出來（night 只在夜間模式可見）', async ({ page }) => {
	await page.goto('/');
	await setMode(page, 'paper');
	for (const mood of ['hi', 'happy']) {
		const box = await page.locator(`svg.mascot[data-mood="${mood}"]`).first().boundingBox();
		expect(box.width, mood).toBeGreaterThan(20);
		expect(box.height, mood).toBeGreaterThan(20);
	}
	await expect(page.locator('.hero svg[data-mood="night"]')).toBeHidden();
	await setMode(page, 'night');
	const nb = await page.locator('.hero svg[data-mood="night"]').boundingBox();
	expect(nb.width).toBeGreaterThan(100);
	await expect(page.locator('.hero svg[data-mood="happy"]')).toBeHidden();
	// 頁首、色塊上的小管家都是裝飾（旁邊已有名字或文字）：螢幕閱讀器略過，頁首連結的名稱只有名字
	const deco = await page.locator('header svg.mascot, .hero svg.mascot').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-hidden'), e.getAttribute('role'), e.getAttribute('aria-label')]));
	expect(deco.length).toBeGreaterThanOrEqual(3);
	for (const d of deco) expect(d).toEqual(['true', null, null]);
	await expect(page.locator('header a.name, header a.logo, header a[href="/"]').first()).toHaveAccessibleName('駱忠宇');
});

test('文章結尾有小管家 happy', async ({ page }) => {
	await page.goto(POST);
	await expect(page.locator('.end svg.mascot[data-mood="happy"]')).toBeVisible();
});

test('架構總覽圖跟著閱讀模式換色：三種模式下底色各不相同、都不是寫死的白底，字對底對比 ≥4.5', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto(POST);
	const seen = new Set();
	for (const m of MODES) {
		await setMode(page, m);
		const c = await page.evaluate(() => {
			const svg = document.querySelector('.overview-figure svg');
			const bg = getComputedStyle(svg.querySelector('rect')).fill;
			const ink = getComputedStyle(svg.querySelector('text')).fill;
			const hard = [...svg.querySelectorAll('[fill],[stroke]')].filter((el) =>
				/^#/.test(el.getAttribute('fill') || '') || /^#/.test(el.getAttribute('stroke') || ''),
			).length;
			return { bg, ink, hard };
		});
		expect(c.hard, `${m}：不該還有寫死的色碼`).toBe(0);
		expect(ratio(rgb(c.ink), rgb(c.bg)), `${m}：總覽圖標題字對底`).toBeGreaterThanOrEqual(4.5);
		seen.add(c.bg);
	}
	expect(seen.size).toBe(MODES.length);
	expect([...seen]).not.toContain('rgb(255, 255, 255)');
});

for (const m of MODES) {
	test(`鐵人賽地圖 ${m}：寫完的格子整格上色、選中格換色，數字對格子底色對比都 ≥4.5`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/');
		await setMode(page, m);
		const c = await page.evaluate(() => {
			const cs = (el) => getComputedStyle(el);
			const done = document.querySelector('[data-series-map] a.cell:not(.on)');
			const on = document.querySelector('[data-series-map] a.cell.on');
			return {
				done: [cs(done).color, cs(done).backgroundColor],
				on: [cs(on).color, cs(on).backgroundColor],
				page: cs(document.body).backgroundColor,
			};
		});
		expect(ratio(rgb(c.done[0]), rgb(c.done[1])), '寫完的格子').toBeGreaterThanOrEqual(4.5);
		expect(ratio(rgb(c.on[0]), rgb(c.on[1])), '選中的格子').toBeGreaterThanOrEqual(4.5);
		expect(c.done[1]).not.toBe(c.on[1]);
		expect(c.done[1]).not.toBe(c.page);
	});
}

// 從元素往上找第一個不透明的底色，算文字對實際底色的對比
const scanContrast = (page, selector) =>
	page.evaluate((selector) => {
		const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
		const bgOf = (el) => {
			for (let e = el; e; e = e.parentElement) {
				const c = parse(getComputedStyle(e).backgroundColor);
				if (c.length >= 3 && (c.length === 3 || c[3] >= 0.99)) return c.slice(0, 3);
			}
			return [255, 255, 255];
		};
		return [...document.querySelectorAll(selector)]
			.filter((el) => el.getClientRects().length > 0 && el.textContent.trim())
			.map((el) => ({ fg: parse(getComputedStyle(el).color).slice(0, 3), bg: bgOf(el), t: el.textContent.trim().slice(0, 12) }));
	}, selector);

for (const m of MODES) {
	test(`互動架構圖 ${m}：切到第 3 階段後，舊元件、新元件、點開的說明面板，字對底色都 ≥4.5`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(POST);
		await setMode(page, m);
		await page.locator('#as-figbar button[data-s="2"]').click();
		// 切階段會捲動頁面、圖跟著換：等到圖上真的出現「舊元件」再量
		await expect.poll(() => page.locator('.arch-story .as-blk .as-chip.as-old').count(), { timeout: 5000 }).toBeGreaterThan(3);
		await page.waitForTimeout(300);
		const chips = await scanContrast(page, '.arch-story .as-blk .as-chip');
		expect(chips.length).toBeGreaterThan(10);
		const old = await scanContrast(page, '.arch-story .as-blk .as-chip.as-old');
		expect(old.length).toBeGreaterThan(3);
		for (const c of chips) expect(ratio(c.fg, c.bg), `${m} 元件「${c.t}」`).toBeGreaterThanOrEqual(4.5);
		await page.locator('.arch-story .as-blk .as-chip.as-old').first().click();
		const panel = await scanContrast(page, '.arch-story .as-fig p, .arch-story .as-fig h4, .arch-story .as-fig dd, .arch-story .as-fig dt, .arch-story .as-fig span');
		expect(panel.length).toBeGreaterThan(3);
		for (const c of panel) expect(ratio(c.fg, c.bg), `${m} 面板「${c.t}」`).toBeGreaterThanOrEqual(4.5);
	});

	test(`互動架構圖（手機）${m}：點開區塊後的說明與元件，字對底色都 ≥4.5`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(POST);
		await setMode(page, m);
		await page.locator('.arch-story .as-lb[data-b]').first().click();
		const open = await scanContrast(page, '.arch-story .as-open p, .arch-story .as-open h4, .arch-story .as-open .as-chip');
		expect(open.length).toBeGreaterThan(2);
		for (const c of open) expect(ratio(c.fg, c.bg), `${m} 展開「${c.t}」`).toBeGreaterThanOrEqual(4.5);
	});
}

test.describe('存了不認得的值', () => {
	test.use({ colorScheme: 'dark' });
	test('localStorage 的 readmode 不是三種之一時，當作沒選過、跟系統深淺色', async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem('readmode', 'old'));
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('data-read', 'night');
		expect(errors).toEqual([]);
	});
});

test('閱讀時間把架構圖底下列出來的元件名稱與一句說明也算進去（內文約 1,200 字，不會只顯示 2 分鐘）', async ({ page }) => {
	await page.goto(POST);
	const t = await page.locator('.meta').first().innerText();
	const n = Number((t.match(/約\s*(\d+)\s*分鐘/) || [])[1]);
	expect(n).toBeGreaterThanOrEqual(3);
	expect(n).toBeLessThanOrEqual(6);
});

test('鐵人賽地圖在 360 寬每格至少 44×44', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto('/');
	const sizes = await page.locator('[data-series-map] a.cell').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
	expect(sizes.length).toBeGreaterThanOrEqual(30);
	for (const [w, h] of sizes) { expect(w).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
});

for (const w of [1280, 1440]) {
	test(`互動架構圖 @${w}px：第 5 階段（元件最多）圖上的名稱幾乎不換行，換行只發生在有括號或空格的名稱，字不小於 13px`, async ({ page }) => {
		// 關掉平滑捲動：點階段鈕會捲到那一節，圖在捲動途中會先經過前面幾個階段；要等到第 5 階段的鈕真的亮起來才量
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: w, height: 900 });
		await page.goto(POST);
		await page.evaluate(() => document.fonts.ready);
		await page.locator('#as-figbar button[data-s="4"]').click();
		await expect(page.locator('#as-figbar button[data-s="4"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
		await page.waitForTimeout(300);
		const r = await page.evaluate(() => {
			const els = [...document.querySelectorAll('.arch-story .as-blk > b, .arch-story .as-blk .as-chip')].filter((e) => e.getClientRects().length);
			const lines = (e) => {
				const range = document.createRange();
				range.selectNodeContents(e);
				return new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size;
			};
			return {
				total: els.length,
				multi: els.filter((e) => lines(e) > 1).map((e) => e.textContent),
				over: els.filter((e) => e.scrollWidth > e.clientWidth + 1).length,
				fs: parseFloat(getComputedStyle(document.querySelector('.arch-story .as-blk .as-chip')).fontSize),
				sw: document.documentElement.scrollWidth,
			};
		});
		expect(r.total).toBeGreaterThan(45);
		expect(r.multi.length, `換行的名稱：${r.multi.join('、')}`).toBeLessThanOrEqual(2);
		for (const t of r.multi) expect(t, '只有帶括號或空格的名稱可以換行').toMatch(/[（ ]/);
		expect(r.over).toBe(0);
		expect(r.fs).toBeGreaterThanOrEqual(13);
		expect(r.sw).toBeLessThanOrEqual(w);
	});
}

for (const [w, h] of [[1280, 900], [1440, 900], [1366, 768]]) {
	test(`互動架構圖 @${w}×${h}：捲到中間的階段時，圖停在頁首下面，階段切換鈕沒被頁首蓋住、點得到`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: w, height: h });
		await page.goto(POST);
		await page.evaluate(() => document.fonts.ready);
		await page.locator('#as-figbar button[data-s="2"]').click();
		await expect(page.locator('#as-figbar button[data-s="2"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
		await page.waitForTimeout(300);
		const r = await page.evaluate(() => {
			const header = document.querySelector('header .bar, header.bar, .bar').getBoundingClientRect();
			const fig = document.querySelector('.arch-story .as-fig').getBoundingClientRect();
			const hits = [...document.querySelectorAll('#as-figbar button')].map((b) => {
				const q = b.getBoundingClientRect();
				return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === b;
			});
			return { headerBottom: header.bottom, figTop: fig.top, hits };
		});
		expect(r.figTop).toBeGreaterThanOrEqual(r.headerBottom);
		expect(r.hits).toEqual([true, true, true, true, true]);
		// 真的點得到：不經程式捲動，直接點第 4 階段
		await page.locator('#as-figbar button[data-s="3"]').click({ trial: true, timeout: 3000 });
	});
}
