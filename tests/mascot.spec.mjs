// 吉祥物（家裡小朋友的畫）檢查：首頁站著她的 Q 版（平常在主視覺，畫排第一時在畫那一區的介紹句旁；src/data/layout.ts 的 HOST_IN_HERO）、「小畫家的作品」三張作品；卡片右上角有人探頭；文章結尾、404 各放角色。
//   版面：Q 版只有一位、腳底在地面線附近、旁邊標明 AI 畫的、點擊範圍 ≥44px；三張作品都載入、不變形、有名稱與媒材
//   互動：只有點擊才動；404 點珍珠旁邊一位 150ms 後跟著點頭；首頁載入 1 秒後只有珍珠揮一次、同一次瀏覽工作階段只揮一次
//   reduced-motion：不起計時器、不建觀察者、點了也不動
//   夜間：換 night 圖（白天不下載 night 圖）、不套濾鏡
// 斷言一律「立刻量」：動作記在 MutationObserver 的紀錄裡（window.__log），不靠 toHaveCount(0)／not.toHaveClass 這類會自動重試的寫法抓「不該動」。
import { test, expect } from '@playwright/test';
import { HOST_IN_HERO } from '../src/data/layout.ts';
import { freeze, hitRect, log, logInit, overlap, setMode, spy } from './helpers/mascot.mjs';

const POST = '/blog/ai-butler-architecture/';
const MODES = ['paper', 'green', 'night'];
const HOME_FIGS = ['珍珠', '卡片上探頭的人'];
const NOT_FOUND = '/zz-not-here/';
const gallery = (page) => page.locator('[data-home-gallery]');
// 探頭的只露出上半身，下半身被卡片遮住：點露出來的地方（真人也只點得到那裡）
const SEEN = { position: { x: 20, y: 14 } };
const host = (page) => page.locator('[data-home-host]');
const hostFig = (page) => host(page).locator('.kfig');
const contrast = (a, b) => {
	const lum = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => ((v = Number(v) / 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
	const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
};
const labels = (loc) => loc.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
test('首頁招呼小人：全頁只有一位（Q 版珍珠）、位置跟著區塊順序、是真按鈕、旁邊標明 AI 畫的；白天圖不 lazy、夜間圖 lazy', async ({ page }) => {
	await page.goto('/');
	const g = gallery(page);
	await expect(g).toHaveCount(1);
	await expect(g.getByRole('heading', { level: 2 })).toHaveText('小畫家的作品');
	await expect(g.locator('.intro')).toHaveText('這些小人，都是我女兒珍珠畫的。');
	await expect(host(page)).toHaveCount(1);
	await expect(page.locator('.kfig[data-mascot="p1"]'), '全頁恰好一個').toHaveCount(1);
	await expect(page.locator(HOST_IN_HERO ? '.hero [data-home-host]' : '[data-home-gallery] [data-home-host]')).toHaveCount(1);
	await expect(page.getByText('AI 照她的畫法畫的'), '說明跟著小人走，只有一句').toHaveCount(1);
	await expect(host(page).locator('.note')).toHaveText('旁邊這位是珍珠的 Q 版，AI 照她的畫法畫的。');
	await expect(host(page).locator('.kfig')).toHaveCount(1);
	const b = hostFig(page);
	await expect(b).toBeVisible();
	expect(await b.evaluate((e) => [e.tagName, e.dataset.mascot, e.dataset.origin, e.getAttribute('aria-label')])).toEqual(['BUTTON', 'p1', 'imitation', '珍珠']);
	const day = await b.locator('img.kd').evaluate((i) => ({ lazy: i.loading, ok: i.complete && i.naturalWidth > 0, shown: i.getClientRects().length > 0, alt: i.getAttribute('alt') }));
	expect(day).toEqual({ lazy: 'eager', ok: true, shown: true, alt: '' });
	const night = await b.locator('img.kn').evaluate((i) => ({ lazy: i.loading, shown: i.getClientRects().length > 0, src: i.getAttribute('src') }));
	expect(night).toEqual({ lazy: 'lazy', shown: false, src: '/mascot/night/p1.webp' });
});

for (const vw of [1440, 1280, 760, 390, 320]) {
	test(`首頁作品區 ${vw} 寬：Q 版在說明左邊、腳底貼線、站在看得清楚的底色上，三張作品同一排且載入不變形、文字不重疊、不橫向溢出`, async ({ page }) => {
		// 關掉換模式時的底色漸變，才不會量到轉到一半的顏色
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/');
		await gallery(page).locator('.works').scrollIntoViewIfNeeded();
		for (const m of MODES) {
			await setMode(page, m);
			await expect.poll(() => gallery(page).locator('.works img').evaluateAll((els) => els.length === 10 && els.every((i) => i.complete && i.naturalWidth > 0)), { timeout: 5000 }).toBe(true);
			const r = await page.evaluate(() => {
				const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
				const g = document.querySelector('[data-home-gallery]');
				const ho = document.querySelector('[data-home-host]');
				const img = [...ho.querySelectorAll('.kfig img')].find((i) => i.getClientRects().length);
				const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/^rgba\(.*, 0\)$/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
				const gr = ho.querySelector('.ground'), cs = getComputedStyle(gr);
				return {
					sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
					img: box(img), ground: box(gr), bs: cs.borderBottomStyle, bw: parseFloat(cs.borderBottomWidth),
					intro: box(g.querySelector('.intro')), note: box(ho.querySelector('.note')),
					host: box(ho), hero: box(document.querySelector('.hero')), btn: box(document.querySelector('.hero .btn')), lead: box(document.querySelector('.hero .lead')),
					src: img.getAttribute('src'), noteColor: getComputedStyle(ho.querySelector('.note')).color, hostBg: bgOf(ho),
					works: [...g.querySelectorAll('.works li')].map((li) => ({ li: box(li), paper: box(li.querySelector('.paper')), name: box(li.querySelector('b')), med: box(li.querySelector('small')), bg: getComputedStyle(li.querySelector('.paper')).backgroundColor, clip: li.querySelector('b').scrollWidth > li.querySelector('b').clientWidth + 1 })),
					scene: [...g.querySelectorAll('.scene img')].map((i) => { const b = i.getBoundingClientRect(); return (b.width / b.height) / (i.naturalWidth / i.naturalHeight); }),
					sceneBox: box(g.querySelector('.scene')),
				};
			});
			const tag = `${vw} ${m}`;
			expect(r.sw, tag + ' 橫向溢出').toBeLessThanOrEqual(r.cw);
			expect(r.img.h, tag + ' Q 版高度').toBeGreaterThanOrEqual(HOST_IN_HERO ? 70 : 80);
			expect(Math.abs(r.img.b - r.ground.b), tag + ' 腳底離線').toBeLessThanOrEqual(12);
			expect(r.bs).toBe('solid');
			expect(r.bw).toBeGreaterThanOrEqual(1);
			for (const x of HOST_IN_HERO ? [r.note] : [r.intro, r.note]) expect(x.l, tag + ' 文字在 Q 版右邊').toBeGreaterThanOrEqual(r.img.r);
			expect(contrast(r.noteColor, r.hostBg), tag + ' 說明對底色').toBeGreaterThanOrEqual(4.5);
			if (HOST_IN_HERO) {
				expect(Math.min(...r.hostBg.match(/\d+/g).slice(0, 3).map(Number)), tag + ' 深綠底上要墊淺色紙').toBeGreaterThanOrEqual(150);
				expect(r.src, tag + ' 淺色紙上用深色筆畫那張').toBe('/mascot/p1.webp');
				expect(r.host.b, tag + ' 在主視覺裡').toBeLessThanOrEqual(r.hero.b);
				if (vw > 760) expect(r.host.l, tag + ' 桌機在文字右邊').toBeGreaterThanOrEqual(r.lead.r);
				else expect(r.host.t, tag + ' 手機在按鈕下面').toBeGreaterThanOrEqual(r.btn.b);
			} else expect(r.note.t, tag + ' 說明在介紹句下面').toBeGreaterThanOrEqual(r.intro.b - 0.5);
			expect(r.works.length).toBe(3);
			for (const w of r.works) {
				expect(Math.abs(w.paper.t - r.works[0].paper.t), tag + ' 同一排').toBeLessThanOrEqual(1);
				expect(w.name.t, tag + ' 名稱在圖下面').toBeGreaterThanOrEqual(w.paper.b);
				expect(w.med.t, tag + ' 媒材在名稱下面').toBeGreaterThanOrEqual(w.name.b - 0.5);
				expect(w.clip, tag + ' 名稱被切掉').toBe(false);
				const [cr, cg, cb] = w.bg.match(/\d+/g).map(Number);
				expect(Math.min(cr, cg, cb), tag + ' 紙底要夠亮，黑色筆跡才看得到').toBeGreaterThanOrEqual(150);
			}
			for (const k of r.scene) expect(Math.abs(k - 1), tag + ' 整張畫的圖層變形').toBeLessThan(0.03);
			expect(r.sceneBox.b, tag + ' 整張畫沒超出紙').toBeLessThanOrEqual(r.works[0].paper.b + 0.5);
			expect(r.sceneBox.t).toBeGreaterThanOrEqual(r.works[0].paper.t - 0.5);
		}
	});
}

test('首頁三張作品：名稱與媒材照資料、每張都有朗讀名稱、整張畫是 8 層；作品裡沒有 AI 畫的', async ({ page }) => {
	await page.goto('/');
	const li = gallery(page).locator('.works li');
	expect(await li.evaluateAll((els) => els.map((e) => [e.querySelector('b').textContent, e.querySelector('small').textContent]))).toEqual([['雲、草、房子和人', '蠟筆'], ['戴尖帽的企鵝一家', '白板'], ['彩虹兔子', '素描本']]);
	await expect(gallery(page).getByRole('img', { name: '雲、草、房子和人，蠟筆' })).toHaveCount(1);
	await expect(gallery(page).getByRole('img', { name: '戴尖帽的企鵝一家，白板' })).toHaveCount(1);
	await expect(gallery(page).getByRole('img', { name: '彩虹兔子，素描本' })).toHaveCount(1);
	await expect(gallery(page).locator('.scene img')).toHaveCount(8);
	expect(await gallery(page).locator('.works img').evaluateAll((els) => els.filter((i) => /\/(p1|p2|a1)\.webp$/.test(i.getAttribute('src'))).length)).toBe(0);
});

for (const [name, vw, want] of [['桌機', 1280, HOME_FIGS], ['手機', 390, ['珍珠']]]) {
	test(`${name}：首頁每個可點角色點擊範圍 ≥44×44、不互相蓋住、範圍內點到的是它自己`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/');
		const figs = page.locator('main .kfig:visible, .peek .kfig:visible');
		expect(await labels(figs)).toEqual(want);
		const rects = [];
		for (const b of await figs.all()) {
			await b.scrollIntoViewIfNeeded();
			const r = await hitRect(b);
			rects.push(r);
			expect(r.w, `${r.label} 寬`).toBeGreaterThanOrEqual(44);
			expect(r.h, `${r.label} 高`).toBeGreaterThanOrEqual(44);
			// 探頭的下半身本來就被卡片遮住：從露出的上緣往下 10px 點
			const mid = await b.evaluate((e) => { const q = e.getBoundingClientRect(); return document.elementFromPoint(q.left + q.width / 2, e.closest('.peek') ? q.top + 10 : q.top + q.height / 2)?.closest('button')?.getAttribute('aria-label'); });
			expect(mid).toBe(r.label);
		}
		const h = await hitRect(hostFig(page));
		await hostFig(page).scrollIntoViewIfNeeded();
		const corners = await page.evaluate(({ l, t, r: rr, b }) => [[l + 2, t + 2], [rr - 2, t + 2], [l + 2, b - 2], [rr - 2, b - 2]].map(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label')), await hitRect(hostFig(page)));
		expect(corners, `${h.label} 範圍內四角`).toEqual(Array(4).fill('珍珠'));
	});
}

test('點擊：加上動畫類別、播完會清掉；動畫是分格（steps），時間照規格，定位在外層、動畫只在內層', async ({ page }) => {
	await logInit(page);
	const SPEC = [['/', 'p1', 'hi', '0.8s'], ['/', 'm3', 'duck', '1.6s'], [NOT_FOUND, 'm5', 'go', '0.54s'], [NOT_FOUND, 'p2', 'go', '0.54s']];
	for (const [url, id, cls, dur] of SPEC) {
		await page.goto(url);
		const b = page.locator(`button.kfig[data-mascot="${id}"]`);
		await b.click(id === 'm3' ? SEEN : {});
		expect(await b.evaluate((e, c) => e.classList.contains(c), cls), `${id} 點了立刻有 ${cls}`).toBe(true);
		const q = await b.evaluate((e) => { const g = (x) => { const c = getComputedStyle(x); return [c.animationName, c.animationDuration, c.animationTimingFunction]; }; return { out: g(e), inn: g(e.querySelector('.in')) }; });
		expect(q.out[0], '外層不放動畫').toBe('none');
		expect(q.inn[0]).not.toBe('none');
		expect(q.inn[1]).toBe(dur);
		expect(q.inn[2]).toMatch(/^steps\(1(, (end|jump-end))?\)$/);
		await expect(b).not.toHaveClass(/\b(go|nod|hi|duck)\b/, { timeout: 3000 });
	}
});

test('404 點珍珠：150ms 後旁邊一位跟著點頭；點別人不會牽動鄰居；鄰居看不見就不動它', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto(NOT_FOUND);
	const [m5, p2] = ['m5', 'p2'].map((id) => page.locator(`main .kfig[data-mascot="${id}"]`));
	await p2.click();
	expect(await log(page), '剛點完只有自己').toEqual(['嚇一跳的珍珠:go']);
	await page.clock.runFor(100);
	expect(await log(page), '100ms 還沒').toEqual(['嚇一跳的珍珠:go']);
	await page.clock.runFor(60);
	expect(await log(page), '150ms 後旁邊那位點頭').toEqual(['嚇一跳的珍珠:go', '另一個生氣的人:nod']);
	await page.goto(NOT_FOUND);
	await m5.click();
	await page.clock.runFor(500);
	expect(await log(page), '點別人不牽動珍珠').toEqual(['另一個生氣的人:go']);
	await page.goto(NOT_FOUND);
	await m5.evaluate((e) => { e.style.display = 'none'; });
	await p2.click();
	await page.clock.runFor(500);
	expect(await log(page), '隱藏的鄰居不動').toEqual(['嚇一跳的珍珠:go']);
});

test('載入約 1 秒後只有珍珠揮一次；之後沒有任何自己動的東西；第二次進首頁（同一次瀏覽）不再揮', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto('/');
	await page.clock.runFor(900);
	expect(await log(page), '1 秒前不動').toEqual([]);
	await page.clock.runFor(200);
	await expect.poll(() => log(page), { timeout: 3000 }).toEqual(['珍珠:hi']);
	await page.clock.runFor(120000);
	expect(await log(page), '之後兩分鐘沒有任何閒置動作').toEqual(['珍珠:hi']);
	await page.goto(POST);
	await page.goto('/');
	await page.clock.runFor(5000);
	await page.waitForTimeout(400);
	expect(await log(page), '第二次進首頁不揮').toEqual([]);
	expect(await page.evaluate(() => sessionStorage.getItem('kid-first-hi'))).toBe('1');
});

test('自動揮手：使用者先點了任何角色就取消；珍珠不在可視範圍就跳過', async ({ browser }) => {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
	const p = await ctx.newPage();
	await logInit(p);
	await freeze(p);
	await p.goto('/');
	await p.locator('.peek .kfig').click(SEEN);
	await p.evaluate(() => window.scrollTo(0, 0));
	await p.clock.runFor(3000);
	await p.waitForTimeout(400);
	expect(await log(p), '點過就不自動揮').toEqual(['卡片上探頭的人:duck']);
	await ctx.close();
	const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 300 } });
	const q = await ctx2.newPage();
	await logInit(q);
	await freeze(q);
	await q.goto('/');
	// 小人在主視覺時一開頁就看得到，所以先捲到最底再等
	await q.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await expect(q.getByRole('button', { name: '珍珠', exact: true }), '珍珠在視窗外').not.toBeInViewport();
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
	for (const [url, ids] of [['/', ['p1', 'm3']], [NOT_FOUND, ['p2', 'm5']]]) {
		await page.goto(url);
		await page.waitForTimeout(300);
		for (const id of ids) await page.locator(`button.kfig[data-mascot="${id}"]`).click(id === 'm3' ? SEEN : {});
		await page.clock.runFor(30000);
		expect(await log(page), url + ' 沒有任何動畫類別').toEqual([]);
		expect(await page.evaluate(() => window.__t.filter((d) => d === 150 || d === 1000)), url + ' 沒起 150／1000ms 計時器').toEqual([]);
		expect(await page.evaluate(() => window.__io), url + ' 沒建觀察者').toBe(0);
		expect(await page.locator(`button.kfig[data-mascot="${ids[0]}"] .in`).evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
	}
	await ctx.close();
});

// 正向對照：同一套 spy 在沒開 reduced-motion 時一定量得到；量不到就代表 spy 壞了（上面那支會變成恆真）
test('spy 量得到：沒開 reduced-motion 時首頁載入後起 1 秒計時器與觀察者、404 點珍珠起 150ms 計時器', async ({ page }) => {
	await freeze(page);
	await spy(page);
	await page.goto('/');
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => window.__t)).toContain(1000);
	await page.clock.runFor(1200);
	await expect.poll(() => page.evaluate(() => window.__io), { timeout: 3000 }).toBeGreaterThanOrEqual(1);
	await page.goto(NOT_FOUND);
	await page.locator('main .kfig[data-mascot="p2"]').click();
	expect(await page.evaluate(() => window.__t)).toContain(150);
});

test('動畫播到一半切成 reduced-motion：殘留的類別立刻清掉，之後點了不動', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await page.goto('/');
	await page.getByRole('button', { name: '珍珠', exact: true }).click();
	expect(await page.evaluate(() => document.querySelectorAll('.kfig.hi').length), '先播起來').toBe(1);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect.poll(() => page.evaluate(() => document.querySelectorAll('.kfig.hi').length), { timeout: 800 }).toBe(0);
	await page.locator('.peek .kfig').click(SEEN);
	await page.clock.runFor(3000);
	await page.waitForTimeout(300);
	expect(await log(page), '之後什麼都沒動').toEqual(['珍珠:hi']);
});

test('鍵盤：Tab 碰得到首頁每一個角色、Enter 與 Space 都能觸發、聚焦看得見', async ({ page }) => {
	await logInit(page);
	await page.goto('/');
	const b = page.getByRole('button', { name: '珍珠', exact: true });
	await b.focus();
	await expect(b).toBeFocused();
	const o = await b.evaluate((e) => getComputedStyle(e).outlineStyle + ' ' + getComputedStyle(e).outlineWidth);
	expect(o).not.toMatch(/^none/);
	await page.keyboard.press('Enter');
	expect(await log(page)).toContain('珍珠:hi');
	await page.locator('.peek .kfig').focus();
	await page.keyboard.press('Space');
	expect(await log(page)).toContain('卡片上探頭的人:duck');
	await page.goto('/');
	const seen = new Set();
	for (let i = 0; i < 80 && seen.size < HOME_FIGS.length; i++) {
		await page.keyboard.press('Tab');
		const n = await page.evaluate(() => (document.activeElement?.matches('.kfig') ? document.activeElement.getAttribute('aria-label') : null));
		if (n) seen.add(n);
	}
	expect([...seen].sort()).toEqual([...HOME_FIGS].sort());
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
	await peek.click(SEEN);
	expect(page.url(), '沒有跳頁').toMatch(/\/$/);
	expect(await log(page)).toContain('卡片上探頭的人:duck');
	const top = await page.evaluate(() => { const r = document.querySelector('.peek .kfig').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + 10); return [e.closest('a') ? 'a' : '', e.closest('button')?.getAttribute('aria-label')]; });
	expect(top).toEqual(['', '卡片上探頭的人']);
	expect(await peek.locator('.in').evaluate((e) => getComputedStyle(e).animationDuration)).toBe('1.6s');
});

test('卡片探頭：Tab 走到它、捲動把它帶進畫面，框裡都不會被推走（小人不會浮起來）', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 700 });
	await page.goto('/');
	for (const how of ['focus', 'center', 'nearest']) {
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.locator('.peek .kfig').evaluate((e, h) => (h === 'focus' ? e.focus() : e.scrollIntoView({ block: h })), how);
		const d = await page.locator('.peek').evaluate((p) => ({ st: p.scrollTop, gap: p.querySelector('.kfig').getBoundingClientRect().top - p.getBoundingClientRect().top }));
		expect(d.st, how).toBe(0);
		expect(Math.abs(d.gap), how).toBeLessThanOrEqual(1);
	}
});

test('卡片探頭：手機不顯示', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto('/');
	await expect(page.locator('.peek')).toBeHidden();
	await expect(page.locator('.peek .kfig')).toBeHidden();
});

for (const m of MODES) {
	test(`${m} 模式：顯示的圖是${m === 'night' ? ' night 版（站在主視覺紙底上的那位除外）' : '白天版'}，沒有濾鏡、沒有白底框`, async ({ page }) => {
		await page.addInitScript((m) => localStorage.setItem('readmode', m), m);
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('data-read', m);
		await page.locator('.peek .kfig').scrollIntoViewIfNeeded();   // 首頁變長，探頭那位在第一個畫面外，圖要捲到才載
		await expect.poll(() => page.locator('.peek .kfig img:visible').evaluate((i) => i.complete && i.naturalWidth > 0), { timeout: 5000 }).toBe(true);
		await page.waitForTimeout(400);
		const r = await page.evaluate(() => {
			const vis = [...document.querySelectorAll('.kfig img, header .mascot img')].filter((i) => i.getClientRects().length);
			return vis.map((i) => ({ paper: !!i.closest('.hero [data-home-host]'), src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, f: getComputedStyle(i).filter, bg: getComputedStyle(i.parentElement).backgroundColor, bf: getComputedStyle(i).boxShadow }));
		});
		expect(r.length).toBe(3);
		for (const i of r) {
			expect(i.src.includes('/mascot/night/'), `${i.src}`).toBe(m === 'night' && !i.paper);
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
	await expect.poll(() => new Set(night).size, { timeout: 5000 }).toBeGreaterThanOrEqual(HOST_IN_HERO ? 2 : 3);
});

test('頁尾有一句小字說明站上的小人來源（首頁與文章都有）', async ({ page }) => {
	for (const u of ['/', POST]) {
		await page.goto(u);
		await expect(page.locator('footer .credit')).toHaveText('站上的小人是家裡的小朋友畫的；Q 版的珍珠和酪梨是照她的畫法另外畫的。');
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
	for (const u of ['/', POST, '/blog/', '/series/', '/works/']) {
		await page.goto(u);
		expect(await page.locator('header .mascot img.kd').getAttribute('loading'), u).toBe('eager');
	}
});

test('舊的向量吉祥物不再出現在任何頁面', async ({ page }) => {
	for (const u of ['/', POST, '/blog/', '/series/', '/works/']) {
		await page.goto(u);
		expect(await page.locator('svg.mascot, [data-mood]').count(), u).toBe(0);
	}
});

test('舊的「地面線」那一排不再出現在首頁', async ({ page }) => {
	await page.goto('/');
	expect(await page.locator('[data-line], .stage').count()).toBe(0);
});
