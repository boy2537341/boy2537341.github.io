// 吉祥物（家裡小朋友的畫）檢查：首頁介紹文字下面那條線上站著角色；卡片右上角有人探頭；文章結尾、404 各放角色。
//   版面：桌機線上 5 個、手機 3 個（珍珠高度不低於 40px）、每個腳底在線附近、地面線留一段空白、點擊範圍 ≥44px 且彼此不蓋住
//   互動：只有點擊才動；點珍珠或酪梨旁邊一位 150ms 後跟著點頭；載入 1 秒後只有酪梨揮一次、同一次瀏覽工作階段只揮一次
//   reduced-motion：不起計時器、不建觀察者、點了也不動
//   夜間：換 night 圖（白天不下載 night 圖）、不套濾鏡
// 斷言一律「立刻量」：動作記在 MutationObserver 的紀錄裡（window.__log），不靠 toHaveCount(0)／not.toHaveClass 這類會自動重試的寫法抓「不該動」。
import { test, expect } from '@playwright/test';

const POST = '/blog/ai-butler-architecture/';
const MODES = ['paper', 'green', 'night'];
const DESK = ['生氣的人', '藍色大頭的人', '珍珠', '酪梨', '笑咪咪的人'];
const PHONE = ['藍色大頭的人', '珍珠', '酪梨'];

// 記下每一次「加上動畫類別」：['酪梨:hi', ...]（kid.ts 沒有動畫在跑時不碰 classList.remove，所以一次 add 只會有一筆變動紀錄）
const logInit = (page) =>
	page.addInitScript(() => {
		window.__log = [];
		const CLS = ['go', 'nod', 'hi', 'duck'];
		new MutationObserver((ms) => {
			for (const m of ms) {
				const t = m.target;
				if (!t.classList?.contains('kfig')) continue;
				const was = (m.oldValue || '').split(/\s+/);
				const c = CLS.find((x) => t.classList.contains(x) && !was.includes(x));
				if (c) window.__log.push(t.getAttribute('aria-label') + ':' + c);
			}
		}).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
	});
// 時鐘停在 1000ms：載入花多久都不影響「約 1 秒後」的計時，只有 runFor 才讓時間前進（否則慢機器上載入就吃掉那 1 秒）
const freeze = async (page) => {
	await page.clock.install({ time: 0 });
	await page.clock.pauseAt(1000);
};
const log = (page) => page.evaluate(() => window.__log);
// 記下所有 setTimeout 的延遲與 IntersectionObserver 盯著小人（.kfig）的次數（別的功能用觀察者盯別的東西不算）。🔴 要在 page.clock.install() 之後才呼叫（時鐘會換掉 setTimeout，先裝的 spy 會被蓋掉變恆真）；
// 正向對照見「spy 量得到」那支
const spy = (page) =>
	page.addInitScript(() => {
		window.__t = [];
		window.__io = 0;
		const st = window.setTimeout;
		window.setTimeout = (f, d, ...a) => {
			window.__t.push(d);
			return st(f, d, ...a);
		};
		const ob = IntersectionObserver.prototype.observe;
		IntersectionObserver.prototype.observe = function (el) {
			if (el.closest?.('.kfig')) window.__io++;
			return ob.call(this, el);
		};
	});
const lineFigs = (page) => page.locator('.line .kfig:visible');
const labels = (loc) => loc.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
// 點擊範圍（::before 的透明墊）在畫面上的矩形
const hitRect = (b) =>
	b.evaluate((e) => {
		const r = e.getBoundingClientRect();
		const q = getComputedStyle(e, '::before');
		const w = parseFloat(q.width), h = parseFloat(q.height);
		const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
		return { label: e.getAttribute('aria-label'), l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2, w, h };
	});
const overlap = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
const setMode = (page, m) => page.evaluate((m) => window.__readmode.set(m), m);

test('桌機：線上 5 個真按鈕、有朗讀名稱、圖都載入、首屏白天圖不 lazy、夜間圖 lazy', async ({ page }) => {
	await page.goto('/');
	const figs = lineFigs(page);
	await expect(figs).toHaveCount(5);
	expect(await labels(figs)).toEqual(DESK);
	expect(await figs.evaluateAll((els) => els.map((e) => e.tagName))).toEqual(Array(5).fill('BUTTON'));
	const imgs = await page.locator('.line .kfig img').evaluateAll((els) => els.map((i) => ({ cls: i.className, src: i.getAttribute('src'), lazy: i.loading, alt: i.getAttribute('alt'), w: i.getAttribute('width'), h: i.getAttribute('height'), shown: i.getClientRects().length > 0, ok: i.complete && i.naturalWidth > 0 })));
	expect(imgs.length).toBe(10);
	for (const i of imgs) {
		expect(i.alt).toBe('');
		expect(Number(i.w) > 0 && Number(i.h) > 0, i.src).toBe(true);
		if (i.cls === 'kd') {
			expect(i.shown && i.ok, `${i.src} 白天圖顯示且載入`).toBe(true);
			expect(i.lazy, `${i.src} 首屏不 lazy`).not.toBe('lazy');
		} else {
			expect(i.src).toContain('/mascot/night/');
			expect(i.lazy, `${i.src} 夜間圖 lazy`).toBe('lazy');
			expect(i.shown, `${i.src} 白天不顯示`).toBe(false);
		}
	}
});

for (const vw of [390, 320]) {
	test(`手機 ${vw} 寬：只留 3 個、珍珠不低於 40px、整群靠右左邊留空白、不橫向溢出`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 800 });
		await page.goto('/');
		for (const m of MODES) {
			await setMode(page, m);
			const figs = lineFigs(page);
			await expect(figs).toHaveCount(3);
			expect(await labels(figs)).toEqual(PHONE);
			const pearl = await page.getByRole('button', { name: '珍珠', exact: true }).locator('img:visible').boundingBox();
			expect(pearl.height, '珍珠顯示高度').toBeGreaterThanOrEqual(40);
			const first = await figs.first().boundingBox();
			expect(first.x, '整群靠右、左邊留空白').toBeGreaterThan(vw * 0.1);
			const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
			expect(o.sw, m).toBeLessThanOrEqual(o.cw);
		}
		await expect(page.locator('.line .kfig.d-only').first()).toBeHidden();
	});
}

for (const [name, vw] of [['桌機', 1280], ['手機', 390]]) {
	test(`${name}：每個角色腳底在地面線附近（±12px）、落腳位置不全一樣、高度不等`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 800 });
		await page.goto('/');
		const r = await page.evaluate(() => {
			const line = document.querySelector('.line').getBoundingClientRect();
			return [...document.querySelectorAll('.line .kfig')]
				.filter((e) => e.getClientRects().length)
				.map((e) => { const b = e.querySelector('img.kd').getBoundingClientRect(); return { label: e.getAttribute('aria-label'), feet: b.bottom - line.bottom, h: b.height }; });
		});
		expect(r.length).toBe(vw > 760 ? 5 : 3);
		for (const x of r) expect(Math.abs(x.feet), `${x.label} 腳底離線 ${x.feet}px`).toBeLessThanOrEqual(12);
		expect(new Set(r.map((x) => Math.round(x.feet))).size, '落腳位置不全一樣').toBeGreaterThanOrEqual(2);
		expect(new Set(r.map((x) => Math.round(x.h))).size, '高度不等').toBe(r.length);
		if (vw > 760) {
			const big = r.reduce((a, x) => (x.h > a.h ? x : a));
			expect(big.label, '最大的是原作').toBe('藍色大頭的人');
		}
	});
}

test('桌機：落單的人離右邊那群有一段連續空白、地面線是頁面上的一條線', async ({ page }) => {
	await page.goto('/');
	const m = await page.evaluate(() => {
		const g = (l) => document.querySelector(`.line .kfig[aria-label="${l}"]`).getBoundingClientRect();
		const cs = getComputedStyle(document.querySelector('.line'));
		return { lone: g('生氣的人'), big: g('藍色大頭的人'), bw: cs.borderBottomWidth, bs: cs.borderBottomStyle };
	});
	expect(m.big.left - m.lone.right, '空白寬度').toBeGreaterThanOrEqual(80);
	expect(m.bs).toBe('solid');
	expect(parseFloat(m.bw)).toBeGreaterThanOrEqual(1);
});

for (const [name, vw] of [['桌機', 1280], ['手機', 390]]) {
	test(`${name}：每個可點角色點擊範圍 ≥44×44、相鄰不互相蓋住、範圍內點到的是它自己`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 800 });
		await page.goto('/');
		const rects = [];
		for (const b of await lineFigs(page).all()) rects.push(await hitRect(b));
		for (const r of rects) {
			expect(r.w, `${r.label} 寬`).toBeGreaterThanOrEqual(44);
			expect(r.h, `${r.label} 高`).toBeGreaterThanOrEqual(44);
		}
		for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j]), `${rects[i].label} 與 ${rects[j].label} 的點擊範圍互蓋`).toBe(false);
		for (const r of rects) {
			const hits = await page.evaluate(({ l, t, r: rr, b }) => [[l + 2, t + 2], [rr - 2, t + 2], [l + 2, b - 2], [rr - 2, b - 2], [(l + rr) / 2, (t + b) / 2]].map(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label')), r);
			expect(hits, `${r.label} 範圍內四角與中心`).toEqual(Array(5).fill(r.label));
		}
	});
}

test('點擊：加上動畫類別、播完會清掉；動畫是分格（steps），時間照規格，定位在外層、動畫只在內層', async ({ page }) => {
	await logInit(page);
	await page.goto('/');
	const SPEC = { 藍色大頭的人: ['go', '0.54s'], 珍珠: ['hi', '0.8s'], 酪梨: ['hi', '0.8s'], 生氣的人: ['go', '0.54s'] };
	for (const [name, [cls, dur]] of Object.entries(SPEC)) {
		const b = page.getByRole('button', { name, exact: true });
		await b.click();
		expect(await b.evaluate((e, c) => e.classList.contains(c), cls), `${name} 點了立刻有 ${cls}`).toBe(true);
		const q = await b.evaluate((e) => { const g = (x) => { const c = getComputedStyle(x); return [c.animationName, c.animationDuration, c.animationTimingFunction]; }; return { out: g(e), inn: g(e.querySelector('.in')) }; });
		expect(q.out[0], '外層不放動畫').toBe('none');
		expect(q.inn[0]).not.toBe('none');
		expect(q.inn[1]).toBe(dur);
		expect(q.inn[2]).toMatch(/^steps\(1(, (end|jump-end))?\)$/);
		await expect(b).not.toHaveClass(/\b(go|nod|hi|duck)\b/, { timeout: 3000 });
	}
	expect(await log(page)).toContain('笑咪咪的人:nod');
});

test('點珍珠或酪梨：150ms 後旁邊一位跟著點頭；點別人不會牽動鄰居', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto('/');
	await page.getByRole('button', { name: '珍珠', exact: true }).click();
	expect(await log(page), '剛點完只有珍珠自己').toEqual(['珍珠:hi']);
	await page.clock.runFor(100);
	expect(await log(page), '100ms 還沒').toEqual(['珍珠:hi']);
	await page.clock.runFor(60);
	expect(await log(page), '150ms 後旁邊的酪梨點頭').toEqual(['珍珠:hi', '酪梨:nod']);
	await page.getByRole('button', { name: '藍色大頭的人', exact: true }).click();
	await page.clock.runFor(500);
	expect(await log(page)).toEqual(['珍珠:hi', '酪梨:nod', '藍色大頭的人:go']);
});

test('手機：點酪梨時旁邊隱藏的人不動，改由看得見的珍珠點頭', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await logInit(page);
	await freeze(page);
	await page.goto('/');
	await page.getByRole('button', { name: '酪梨', exact: true }).click();
	await page.clock.runFor(200);
	expect(await log(page)).toEqual(['酪梨:hi', '珍珠:nod']);
});

test('載入約 1 秒後只有酪梨揮一次；之後沒有任何自己動的東西；第二次進首頁（同一次瀏覽）不再揮', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto('/');
	await page.clock.runFor(900);
	expect(await log(page), '1 秒前不動').toEqual([]);
	await page.clock.runFor(200);
	await expect.poll(() => log(page), { timeout: 3000 }).toEqual(['酪梨:hi']);
	await page.clock.runFor(120000);
	expect(await log(page), '之後兩分鐘沒有任何閒置動作').toEqual(['酪梨:hi']);
	await page.goto(POST);
	await page.goto('/');
	await page.clock.runFor(5000);
	await page.waitForTimeout(400);
	expect(await log(page), '第二次進首頁不揮').toEqual([]);
	expect(await page.evaluate(() => sessionStorage.getItem('kid-first-hi'))).toBe('1');
});

test('自動揮手：使用者先點了任何角色就取消；酪梨不在可視範圍就跳過', async ({ browser }) => {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
	const p = await ctx.newPage();
	await logInit(p);
	await freeze(p);
	await p.goto('/');
	await p.getByRole('button', { name: '藍色大頭的人', exact: true }).click();
	await p.clock.runFor(3000);
	await p.waitForTimeout(400);
	expect(await log(p), '點過就不自動揮').toEqual(['藍色大頭的人:go']);
	await ctx.close();
	const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 300 } });
	const q = await ctx2.newPage();
	await logInit(q);
	await freeze(q);
	await q.goto('/');
	const y = await q.getByRole('button', { name: '酪梨', exact: true }).evaluate((e) => e.getBoundingClientRect().top);
	expect(y, '酪梨在視窗外').toBeGreaterThan(300);
	await q.clock.runFor(3000);
	await q.waitForTimeout(400);
	expect(await log(q), '看不到就不揮').toEqual([]);
	await ctx2.close();
});

test('reduced-motion：不起計時器、不建觀察者、點了也不動', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce' });
	const page = await ctx.newPage();
	await logInit(page);
	await freeze(page);
	await spy(page);
	await page.goto('/');
	await page.waitForTimeout(300);
	for (const n of ['珍珠', '酪梨', '藍色大頭的人']) await page.getByRole('button', { name: n, exact: true }).click();
	await page.clock.runFor(30000);
	expect(await log(page), '沒有任何動畫類別').toEqual([]);
	expect(await page.evaluate(() => window.__t.filter((d) => d === 150 || d === 1000)), '沒起 150／1000ms 計時器').toEqual([]);
	expect(await page.evaluate(() => window.__io), '沒建觀察者').toBe(0);
	expect(await page.getByRole('button', { name: '珍珠', exact: true }).locator('.in').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
	await ctx.close();
});

// 正向對照：同一套 spy 在沒開 reduced-motion 時一定量得到；量不到就代表 spy 壞了（上面那支會變成恆真）
test('spy 量得到：沒開 reduced-motion 時載入後起 1 秒計時器與觀察者、點珍珠起 150ms 計時器', async ({ page }) => {
	await freeze(page);
	await spy(page);
	await page.goto('/');
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => window.__t)).toContain(1000);
	await page.clock.runFor(1200);
	await expect.poll(() => page.evaluate(() => window.__io), { timeout: 3000 }).toBeGreaterThanOrEqual(1);
	await page.getByRole('button', { name: '珍珠', exact: true }).click();
	expect(await page.evaluate(() => window.__t)).toContain(150);
});

test('動畫播到一半切成 reduced-motion：殘留的類別立刻清掉，之後點了不動', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto('/');
	await page.getByRole('button', { name: '藍色大頭的人', exact: true }).click();
	expect(await page.evaluate(() => document.querySelectorAll('.kfig.go').length), '先播起來').toBe(1);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect.poll(() => page.evaluate(() => document.querySelectorAll('.kfig.go').length), { timeout: 800 }).toBe(0);
	await page.getByRole('button', { name: '珍珠', exact: true }).click();
	await page.clock.runFor(3000);
	await page.waitForTimeout(300);
	expect(await log(page), '之後什麼都沒動').toEqual(['藍色大頭的人:go']);
});

test('鍵盤：Tab 碰得到線上每一個、Enter 與 Space 都能觸發、聚焦看得見', async ({ page }) => {
	await logInit(page);
	await page.goto('/');
	const b = page.getByRole('button', { name: '珍珠', exact: true });
	await b.focus();
	await expect(b).toBeFocused();
	const o = await b.evaluate((e) => getComputedStyle(e).outlineStyle + ' ' + getComputedStyle(e).outlineWidth);
	expect(o).not.toMatch(/^none/);
	await page.keyboard.press('Enter');
	expect(await log(page)).toContain('珍珠:hi');
	await page.getByRole('button', { name: '酪梨', exact: true }).focus();
	await page.keyboard.press('Space');
	expect(await log(page)).toContain('酪梨:hi');
	await page.goto('/');
	const seen = new Set();
	for (let i = 0; i < 80 && seen.size < 5; i++) {
		await page.keyboard.press('Tab');
		const n = await page.evaluate(() => (document.activeElement?.matches('.line .kfig') ? document.activeElement.getAttribute('aria-label') : null));
		if (n) seen.add(n);
	}
	expect([...seen].sort()).toEqual([...DESK].sort());
});

test('卡片探頭：桌機只有一張卡的右上角有 m3、被卡片上緣遮住、點它躲下去再出來、不會跳進文章', async ({ page }) => {
	await logInit(page);
	await page.goto('/');
	const peek = page.locator('.peek .kfig');
	await expect(peek).toHaveCount(1);
	await expect(peek).toBeVisible();
	await expect(peek).toHaveAttribute('data-mascot', 'm3');
	const g = await page.evaluate(() => {
		const p = document.querySelector('.peek').getBoundingClientRect();
		const card = document.querySelector('.peek').parentElement.querySelector('a.post').getBoundingClientRect();
		const links = [...document.querySelectorAll('a')].map((a) => a.getBoundingClientRect()).filter((r) => r.width && r.height);
		return { p, card, hitLinks: links.filter((r) => Math.min(r.right, p.right) > Math.max(r.left, p.left) && Math.min(r.bottom, p.bottom) > Math.max(r.top, p.top)).length, imgH: document.querySelector('.peek .kd').getBoundingClientRect().height };
	});
	expect(g.hitLinks, '探頭範圍不蓋到任何連結').toBe(0);
	expect(g.p.bottom, '探頭整個在卡片上緣之上（下半身被卡片遮住）').toBeLessThanOrEqual(g.card.top + 0.5);
	expect(g.p.height, '只露出上半身').toBeLessThan(g.imgH);
	expect(g.p.right, '在卡片右上角').toBeGreaterThan(g.card.right - 60);
	expect(g.p.right).toBeLessThanOrEqual(g.card.right);
	expect(await page.locator('.cards .peek').count(), '只有一張卡').toBe(1);
	await peek.click();
	expect(page.url(), '沒有跳頁').toMatch(/\/$/);
	expect(await log(page)).toContain('卡片上探頭的人:duck');
	const top = await page.evaluate(() => { const r = document.querySelector('.peek .kfig').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + 10); return [e.closest('a') ? 'a' : '', e.closest('button')?.getAttribute('aria-label')]; });
	expect(top).toEqual(['', '卡片上探頭的人']);
	expect(await peek.locator('.in').evaluate((e) => getComputedStyle(e).animationDuration)).toBe('1.6s');
});

test('卡片探頭：手機不顯示', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto('/');
	await expect(page.locator('.peek')).toBeHidden();
	await expect(page.locator('.peek .kfig')).toBeHidden();
});

for (const m of MODES) {
	test(`${m} 模式：顯示的圖是${m === 'night' ? ' night 版' : '白天版'}，沒有濾鏡、沒有白底框`, async ({ page }) => {
		await page.addInitScript((m) => localStorage.setItem('readmode', m), m);
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('data-read', m);
		await page.waitForTimeout(400);
		const r = await page.evaluate(() => {
			const vis = [...document.querySelectorAll('.kfig img, header .mascot img')].filter((i) => i.getClientRects().length);
			return vis.map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, f: getComputedStyle(i).filter, bg: getComputedStyle(i.parentElement).backgroundColor, bf: getComputedStyle(i).boxShadow }));
		});
		expect(r.length).toBeGreaterThanOrEqual(7);
		for (const i of r) {
			expect(i.src.includes('/mascot/night/'), `${i.src}`).toBe(m === 'night');
			expect(i.ok, i.src + ' 載入成功').toBe(true);
			expect(i.f).toBe('none');
			expect(i.bf).toBe('none');
			expect(i.bg).toBe('rgba(0, 0, 0, 0)');
		}
	});
}

test('白天（紙張）整頁不下載任何 night 圖；切到夜間才下載', async ({ page }) => {
	const night = [];
	page.on('request', (rq) => rq.url().includes('/mascot/night/') && night.push(rq.url()));
	await page.addInitScript(() => localStorage.setItem('readmode', 'paper'));
	await page.goto('/', { waitUntil: 'networkidle' });
	await page.evaluate(() => window.scrollTo(0, 99999));
	await page.waitForTimeout(600);
	expect(night, '白天沒有 night 請求').toEqual([]);
	await setMode(page, 'night');
	await expect.poll(() => night.length, { timeout: 5000 }).toBeGreaterThanOrEqual(5);
});

test('頁尾有一句小字說明站上的小人來源（首頁與文章都有）', async ({ page }) => {
	for (const u of ['/', POST]) {
		await page.goto(u);
		await expect(page.locator('footer .credit')).toHaveText('站上的小人是家裡的小朋友畫的；珍珠和酪梨是照她的畫法另外畫的。');
		expect(parseFloat(await page.locator('footer .credit').evaluate((e) => getComputedStyle(e).fontSize)), u).toBeLessThanOrEqual(14);
	}
});

test('文章：結尾只有一個珍珠（點了才揮）、內文完全沒有角色、捲到結尾也不自己動', async ({ page }) => {
	await page.setViewportSize({ width: 1000, height: 700 });
	await logInit(page);
	await freeze(page);
	await page.goto(POST);
	await expect(page.locator('[data-prose] .kfig, [data-prose] .mascot, [data-prose] img[src*="/mascot/"]')).toHaveCount(0);
	const w = page.locator('.end .kfig');
	await expect(w).toHaveCount(1);
	expect(await w.evaluate((e) => [e.tagName, e.dataset.mascot, e.getAttribute('aria-label')])).toEqual(['BUTTON', 'p1', '珍珠揮手，點一下會再揮一次']);
	await w.scrollIntoViewIfNeeded();
	await page.clock.runFor(60000);
	await page.waitForTimeout(400);
	expect(await log(page), '捲到也不動、沒有閒置動作').toEqual([]);
	await w.click();
	expect(await log(page)).toEqual(['珍珠揮手，點一下會再揮一次:hi']);
	const r = await hitRect(w);
	expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(44);
});

test('文章結尾：reduced-motion 時點了也不揮、不起計時器、不建觀察者', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1000, height: 700 } });
	const page = await ctx.newPage();
	await logInit(page);
	await freeze(page);
	await spy(page);
	await page.goto(POST);
	const w = page.locator('.end .kfig');
	await w.scrollIntoViewIfNeeded();
	await w.click();
	await page.clock.runFor(5000);
	expect(await log(page)).toEqual([]);
	expect(await page.evaluate(() => window.__t.filter((d) => d === 150 || d === 1000))).toEqual([]);
	expect(await page.evaluate(() => window.__io), '不觀察捲動').toBe(0);
	await ctx.close();
});

test('404：m5 加珍珠（嚇一跳）站在線上，點珍珠旁邊的人跟著動；點擊範圍 ≥44 且不互蓋', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto('/zz-not-here/');
	const figs = page.locator('main .kfig');
	await expect(figs).toHaveCount(2);
	expect(await labels(figs)).toEqual(['另一個生氣的人', '嚇一跳的珍珠']);
	const [a, b] = [await hitRect(figs.nth(0)), await hitRect(figs.nth(1))];
	for (const r of [a, b]) expect(Math.min(r.w, r.h), r.label).toBeGreaterThanOrEqual(44);
	expect(overlap(a, b)).toBe(false);
	await figs.nth(1).click();
	await page.clock.runFor(200);
	expect(await log(page)).toEqual(['嚇一跳的珍珠:go', '另一個生氣的人:nod']);
});

test('每個站在頁面上的角色都是真按鈕、有朗讀名稱、圖的替代文字為空；頁首小圖仍是裝飾', async ({ page }) => {
	for (const u of ['/', POST, '/zz-not-here/']) {
		await page.goto(u);
		const r = await page.locator('.kfig').evaluateAll((els) => els.map((e) => [e.tagName, (e.getAttribute('aria-label') || '').length > 0, [...e.querySelectorAll('img')].every((i) => i.getAttribute('alt') === '')]));
		expect(r.length, u).toBeGreaterThanOrEqual(1);
		for (const x of r) expect(x, u).toEqual(['BUTTON', true, true]);
		expect(await page.locator('header .mascot').getAttribute('aria-hidden')).toBe('true');
	}
});

test('頁首小圖：三種閱讀模式都在、有尺寸、載入成功、不墊底；每一頁都 eager', async ({ page }) => {
	await page.goto('/');
	for (const m of MODES) {
		await setMode(page, m);
		const r = await page.locator('header .mascot').evaluate((e) => {
			const i = e.querySelector('img.kd'), n = e.querySelector('img.kn'), b = e.getBoundingClientRect();
			return { w: b.width, ih: [...e.querySelectorAll('img')].find((x) => x.getClientRects().length).getBoundingClientRect().height, ok: i.complete && i.naturalWidth > 0, bg: getComputedStyle(e).backgroundColor, day: i.loading, night: n.loading };
		});
		expect(r.w, m).toBeGreaterThanOrEqual(28);
		expect(r.ih, m).toBeGreaterThanOrEqual(24);
		expect(r.ok, m).toBe(true);
		expect(r.bg, m).toBe('rgba(0, 0, 0, 0)');
		expect(r.day).toBe('eager');
		expect(r.night).toBe('lazy');
	}
	for (const u of ['/', POST, '/blog/', '/about/', '/series/', '/works/']) {
		await page.goto(u);
		expect(await page.locator('header .mascot img.kd').getAttribute('loading'), u).toBe('eager');
	}
});

test('舊的向量吉祥物不再出現在任何頁面', async ({ page }) => {
	for (const u of ['/', POST, '/blog/', '/about/', '/series/', '/works/']) {
		await page.goto(u);
		expect(await page.locator('svg.mascot, [data-mood]').count(), u).toBe(0);
	}
});

test('首頁不再放整張畫：沒有場景容器、沒有雲草房子氣球的圖', async ({ page }) => {
	await page.goto('/');
	expect(await page.locator('[data-kid-scene], .paper').count()).toBe(0);
	expect(await page.locator('img[src*="cloud"], img[src*="grass"], img[src*="house"], img[src*="balloon"]').count()).toBe(0);
});
