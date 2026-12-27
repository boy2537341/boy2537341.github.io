// 「小畫家的角色」頁（/characters/）：家裡的小朋友畫的所有角色，分區由 src/data/mascots.ts 的 GALLERY 決定。
//   頁面存在、每區角色數與資料一致、每個角色是真按鈕有名稱有寬高、點了有動畫類別且播完清掉、
//   平常的循環動作是純 CSS（JS 不起計時器、不自己掛類別）、reduce 時全不動、夜間換 night 圖、390 寬不橫向捲動、入口連結點得到、進 sitemap。
// 「不該動」一律立刻量（動作紀錄），不用會自動重試到動畫播完才過的斷言。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { GALLERY, GALLERY_INTRO, GALLERY_MAX_H, GALLERY_MOVES, GALLERY_NOTE, HOME_GALLERY, getMascot } from '../src/data/mascots.ts';
import { freeze, hitRect, log, logInit, overlap, setMode, spy } from './helpers/mascot.mjs';

const PATH = '/characters/';
const MODES = ['paper', 'green', 'night'];
const SECTIONS = GALLERY.filter((s) => s.ids);
const CAP = (id) => getMascot(id).caption;
const sceneGo = (page) => page.evaluate(() => document.querySelectorAll('[data-kid-scene] .go').length);

test('頁面存在：標題、開頭一句、十個角色分區加整張畫（小標與一句話照資料、順序固定）', async ({ page }) => {
	const res = await page.goto(PATH);
	expect(res.status()).toBe(200);
	await expect(page).toHaveTitle(/小畫家的角色/);
	await expect(page.locator('h1')).toHaveText('小畫家的角色');
	await expect(page.locator('.lead')).toHaveText(GALLERY_INTRO);
	expect(GALLERY_INTRO).toBe('這些角色都是家裡的小朋友畫的。點一下，他們會動。');
	expect(await page.locator('.grp h2').allTextContents()).toEqual(['蠟筆家族', '亮粉家族', '白板上的朋友', '兔子們', '新來的朋友', '企鵝和雪人', '小動物們', '花和天空', '愛心城堡', '三角形和機器人', '她的一張畫']);
	expect(await page.locator('.grp .blurb').allTextContents()).toEqual(GALLERY.map((s) => s.blurb));
});

test('每一區的角色數與順序和資料檔一致；整張畫只在「她的一張畫」那一區', async ({ page }) => {
	await page.goto(PATH);
	for (const s of SECTIONS) {
		const sec = page.locator(`[data-section="${s.id}"]`);
		expect(await sec.locator('.kfig').evaluateAll((els) => els.map((e) => e.dataset.mascot)), s.id).toEqual(s.ids);
		expect(await sec.locator('.cap').allTextContents(), s.id).toEqual(s.ids.map(CAP));
	}
	expect(await page.locator('.grp[data-section="scene"] [data-kid-scene]').count()).toBe(1);
	expect(await page.locator('[data-kid-scene]').count(), '全頁只有一張整張畫').toBe(1);
	expect(await page.locator('.kfig').count()).toBe(SECTIONS.reduce((a, s) => a + s.ids.length, 0) + GALLERY_NOTE.ids.length);
});

test('每個角色都是真按鈕、aria-label 是圖說、圖有 width／height 且 alt 為空；首區白天圖不 lazy、其餘 lazy；夜間圖都 lazy', async ({ page }) => {
	await page.goto(PATH);
	for (const s of SECTIONS) {
		const r = await page.locator(`[data-section="${s.id}"] .kfig`).evaluateAll((els) => els.map((e) => ({ tag: e.tagName, layered: !!e.querySelector('.lay'), label: e.getAttribute('aria-label'), imgs: [...e.querySelectorAll('img')].map((i) => ({ c: i.className, w: Number(i.getAttribute('width')), h: Number(i.getAttribute('height')), alt: i.getAttribute('alt'), lazy: i.loading, ok: i.className !== 'kd' || (i.complete && i.naturalWidth > 0) })) })));
		expect(r.map((x) => x.label), s.id).toEqual(s.ids.map(CAP));
		for (const x of r) {
			expect(x.tag).toBe('BUTTON');
			expect(x.imgs.length, x.label).toBe(x.layered ? 4 : 2);
			for (const i of x.imgs) {
				expect(i.w > 0 && i.h > 0, `${x.label} 寬高`).toBe(true);
				expect(i.alt).toBe('');
				if (i.c === 'kn') expect(i.lazy).toBe('lazy');
				else expect(i.lazy, `${s.id}:${x.label}`).toBe(s.id === 'crayon' ? 'eager' : 'lazy');
			}
		}
	}
	const eager = await page.locator('[data-section="crayon"] img.kd').evaluateAll((els) => els.every((i) => i.complete && i.naturalWidth > 0));
	expect(eager, '首區白天圖載入成功').toBe(true);
});

test('點擊：有動畫類別、播完清掉；每個角色都試過', async ({ page }) => {
	await logInit(page);
	await page.goto(PATH);
	const ids = SECTIONS.flatMap((s) => s.ids);
	for (const id of ids) {
		const b = page.locator(`.kfig[data-mascot="${id}"]`);
		await b.scrollIntoViewIfNeeded();
		await b.click();
		const want = GALLERY_MOVES[id];
		expect(await b.evaluate((e, c) => e.classList.contains(c), want), `${id} 點了立刻有 ${want}`).toBe(true);
		expect(await b.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.animationName.startsWith('r-')).length), `${id} 沒有反應動畫`).toBeGreaterThan(0);
	}
	expect((await log(page)).length, '每個角色一筆，沒有人被牽動').toBe(ids.length);
	await expect(page.locator('.kfig:is(.go, .nod, .hi, [class*="mv-"])')).toHaveCount(0, { timeout: 5000 });
});

test('整張畫那一區：點人會動、播完清掉（互動照舊）', async ({ page }) => {
	await page.goto(PATH);
	const b = page.getByRole('button', { name: '橘色的人' }).last();
	await b.scrollIntoViewIfNeeded();
	await b.click();
	expect(await sceneGo(page)).toBeGreaterThanOrEqual(1);
	await expect.poll(() => sceneGo(page), { timeout: 5000 }).toBe(0);
});

test('載入後 JS 不自己掛動作：停住時鐘走兩分鐘也沒有動作類別、沒有 1 秒／150ms 計時器、不盯小人', async ({ page }) => {
	await logInit(page);
	await freeze(page);
	await spy(page);
	await page.goto(PATH);
	await page.waitForTimeout(300);
	await page.clock.runFor(120000);
	await page.waitForTimeout(300);
	expect(await log(page)).toEqual([]);
	expect(await sceneGo(page), '整張畫也沒有閒置動作').toBe(0);
	expect(await page.evaluate(() => window.__t.filter((d) => d === 150 || d === 1000 || (d >= 12000 && d <= 20000)))).toEqual([]);
	expect(await page.evaluate(() => window.__io)).toBe(0);
	expect(await page.evaluate(() => sessionStorage.getItem('kid-first-hi')), '這頁不揮手').toBe(null);
});

test('reduced-motion：點每一個都不動、無計時器、無觀察者、整張畫也不動', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
	const page = await ctx.newPage();
	await logInit(page);
	await freeze(page);
	await spy(page);
	await page.goto(PATH);
	for (const b of await page.locator('.kfig').all()) {
		await b.scrollIntoViewIfNeeded();
		await b.click();
	}
	await page.getByRole('button', { name: '橘色的人' }).last().click();
	await page.clock.runFor(30000);
	expect(await log(page)).toEqual([]);
	expect(await sceneGo(page)).toBe(0);
	expect(await page.evaluate(() => window.__t.filter((d) => d === 150 || d === 1000))).toEqual([]);
	expect(await page.evaluate(() => window.__io)).toBe(0);
	await ctx.close();
});

for (const m of MODES) {
	test(`${m} 模式：顯示的角色圖${m === 'night' ? '是 night 版' : '是白天版'}、沒有濾鏡`, async ({ page }) => {
		await page.addInitScript((m) => localStorage.setItem('readmode', m), m);
		await page.goto(PATH);
		await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((i) => { i.loading = 'eager'; }));
		// 角色變多了，固定等 800ms 偶爾不夠：等顯示中的圖都載完再量（載不到的 complete 也是 true，下面的 ok 照樣抓得到）
		await page.waitForFunction(() => [...document.querySelectorAll('.kfig img')].filter((i) => i.getClientRects().length).every((i) => i.complete));
		const r = await page.evaluate(() => [...document.querySelectorAll('.kfig img')].filter((i) => i.getClientRects().length).map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, f: getComputedStyle(i).filter })));
		expect(r.length).toBe(SECTIONS.reduce((a, s) => a + s.ids.length, 0) + 2 + SECTIONS.flatMap((s) => s.ids).filter((id) => getMascot(id).part).length);
		for (const i of r) {
			expect(i.src.includes('/mascot/night/'), i.src).toBe(m === 'night');
			expect(i.ok, i.src).toBe(true);
			expect(i.f).toBe('none');
		}
	});
}

test('白天這一頁不下載 night 圖；切到夜間才下載', async ({ page }) => {
	const night = [];
	page.on('request', (rq) => rq.url().includes('/mascot/night/') && night.push(rq.url()));
	await page.addInitScript(() => localStorage.setItem('readmode', 'paper'));
	await page.goto(PATH, { waitUntil: 'networkidle' });
	await page.evaluate(() => window.scrollTo(0, 99999));
	await page.waitForTimeout(600);
	expect(night).toEqual([]);
	await setMode(page, 'night');
	await expect.poll(() => night.length, { timeout: 5000 }).toBeGreaterThanOrEqual(4);
});

for (const [name, vw, max] of [['桌機', 1280, GALLERY_MAX_H.desktop], ['手機 390', 390, GALLERY_MAX_H.phone], ['手機 320', 320, GALLERY_MAX_H.phone]]) {
	test(`${name}：不橫向捲動、單一角色高度 ≤${max}px、同一區同一個縮放倍率、腳底在自己那條線上`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		// 量版面用靜止的樣子（循環動作的範圍另在 flow.spec.mjs 逐格量）
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto(PATH);
		for (const m of MODES) {
			await setMode(page, m);
			const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
			expect(o.sw, m).toBeLessThanOrEqual(o.cw);
		}
		await setMode(page, 'paper'); // 量白天那張圖（夜間時它是 display:none）
		for (const s of SECTIONS) {
			const r = await page.locator(`[data-section="${s.id}"] .cell`).evaluateAll((cells) => cells.map((c) => {
				const img = c.querySelector('img.kd').getBoundingClientRect();
				const st = c.querySelector('.stand').getBoundingClientRect();
				return { id: c.querySelector('.kfig').dataset.mascot, h: img.height, nat: Number(c.querySelector('img.kd').getAttribute('height')), feet: img.bottom - st.bottom, standBottom: st.bottom, standTop: st.top };
			}));
			for (const x of r) {
				expect(x.h, `${s.id}:${x.id} 高度`).toBeLessThanOrEqual(max + 1);
				expect(Math.abs(x.feet), `${s.id}:${x.id} 腳底`).toBeLessThanOrEqual(12);
			}
			const k = r.map((x) => x.h / x.nat);
			expect(Math.max(...k) / Math.min(...k), `${s.id} 倍率一致`).toBeLessThan(1.02);
			expect(Math.max(...r.map((x) => x.h)), `${s.id} 最高的剛好到上限`).toBeGreaterThanOrEqual(max - 2);
			// 同一排（腳底線 y 差在 1px 內）的角色腳底確實同高：以排為單位數，至少有一排不只一人
			const rows = new Map();
			for (const x of r) { const key = Math.round(x.standBottom); rows.set(key, (rows.get(key) ?? 0) + 1); }
			if (vw === 1280 && s.id === 'crayon') expect(rows.size, '蠟筆家族一排放得下，腳底在同一條線').toBe(1);
		}
	});
}

test('點擊範圍：每個角色 ≥44×44、彼此不蓋住（桌機與手機）', async ({ page }) => {
	for (const vw of [1280, 390]) {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto(PATH);
		const rects = [];
		for (const b of await page.locator('.kfig').all()) rects.push(await hitRect(b));
		for (const r of rects) expect(Math.min(r.w, r.h), `${vw}:${r.label}`).toBeGreaterThanOrEqual(44);
		for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j]), `${vw}:${rects[i].label} 與 ${rects[j].label}`).toBe(false);
	}
});

// 走、搖、跳會離開原地：窄螢幕最左、最右的角色也不能走出畫面（body 有 overflow-x: clip，走出去不會有捲軸，只會被切掉，所以要量框）
for (const vw of [320, 360, 390, 414]) {
	test(`點到時不走出畫面 ${vw}：每個角色（含每一排最左、最右）反應全程都在畫面內，頁面不變寬`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto(PATH);
		await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((i) => { i.loading = 'eager'; }));
		await page.waitForFunction(() => [...document.querySelectorAll('.kfig img')].filter((i) => i.getClientRects().length).every((i) => i.complete && i.naturalWidth > 0));
		const out = [];
		let n = 0;
		for (const b of await page.locator('.gal .kfig').all()) {
			await b.click();
			// 點下去真的在播的那段動畫，停住後從頭到尾撥 60 個時間點量圖框
			const r = await b.evaluate((k) => {
				const W = document.documentElement.clientWidth;
				const anims = k.getAnimations({ subtree: true });
				anims.forEach((a) => a.pause());
				const imgs = [...k.querySelectorAll('img')].filter((i) => i.getClientRects().length);
				const cs = getComputedStyle(k);
				const kb = k.getBoundingClientRect();
				const mg = parseFloat(cs.overflowClipMargin) || 0;
				let l = Infinity, right = -Infinity, over = 0;
				for (let s = 0; s < 60; s++) {
					anims.forEach((a) => (a.currentTime = (a.effect.getComputedTiming().duration * s) / 60));
					for (const i of imgs) {
						const q = i.getBoundingClientRect();
						// 會裁掉自己超出部分的按鈕（火箭魚）：只算看得到的
						const clip = cs.overflowX === 'clip';
						l = Math.min(l, clip ? Math.max(q.left, kb.left - mg) : q.left);
						right = Math.max(right, clip ? Math.min(q.right, kb.right + mg) : q.right);
					}
					over = Math.max(over, document.documentElement.scrollWidth - W);
				}
				const names = anims.map((a) => a.animationName);
				anims.forEach((a) => a.finish());
				return { id: k.dataset.mascot, names, l, right, over, W };
			});
			n++;
			expect(r.names.filter((x) => !x.startsWith('i-')).length, `${r.id} 點了有反應`).toBeGreaterThan(0);
			if (r.l < 0 || r.right > r.W || r.over > 0) out.push(`${r.id} 左 ${r.l.toFixed(1)} 右 ${(r.W - r.right).toFixed(1)} 變寬 ${r.over}`);
		}
		expect(n).toBe(SECTIONS.reduce((a, s) => a + s.ids.length, 0) + GALLERY_NOTE.ids.length);
		expect(out).toEqual([]);
	});
}

for (const vw of [1280, 390]) {
	test(`頁尾小字那一段 ${vw}：珍珠和酪梨的小圖固定約 52px 高、比最矮的原作矮，站在所有原作下面、說明文字左邊`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto(PATH);
		await expect(page.locator('[data-note]')).toContainText('珍珠和酪梨不是她畫的，是照她的畫法另外畫的。');
		expect(await page.locator('[data-note] .kfig').evaluateAll((els) => els.map((e) => e.dataset.mascot))).toEqual(GALLERY_NOTE.ids);
		const m = await page.evaluate(() => {
			const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height }; };
			const all = (sel) => [...document.querySelectorAll(sel)].map(box);
			return { figs: all('[data-note] img.kd'), orig: all('.row img.kd'), row: all('.row'), text: box(document.querySelector('[data-note] > span:last-child')), next: box(document.querySelector('p[data-next]')), note: box(document.querySelector('[data-note]')) };
		});
		expect(m.figs.length).toBe(2);
		for (const f of m.figs) {
			// 規格 52px（手機、桌機同一個高度），上下各留 4px
			expect(f.h, '小圖高度').toBeGreaterThanOrEqual(48);
			expect(f.h, '小圖高度').toBeLessThanOrEqual(56);
			// 手機整區縮小後，本來就矮的原作（火箭魚、眼鏡、愛心）比 52px 還矮，只在桌機比
			if (vw === 1280) expect(f.h, '比最矮的原作矮').toBeLessThan(Math.min(...m.orig.map((o) => o.h)));
			expect(f.t, '在所有原作下面').toBeGreaterThan(Math.max(...m.row.map((o) => o.b)));
			expect(f.t, '在頁尾小字那一段裡').toBeGreaterThanOrEqual(m.note.t);
			expect(f.b, '在下一篇連結上面').toBeLessThan(m.next.t);
			expect(f.r, '在說明文字左邊').toBeLessThanOrEqual(m.text.l);
			expect(f.l).toBeGreaterThanOrEqual(m.note.l);
		}
		expect(m.figs[0].r, '兩張並排不疊').toBeLessThanOrEqual(m.figs[1].l);
		expect(Math.abs(m.figs[0].b - m.figs[1].b), '腳底同高').toBeLessThanOrEqual(1);
	});
}

test('入口：首頁作品區下面有文字連結（桌機與手機都在、≥44px 高、點得到）；頁尾那句的「家裡的小朋友畫的」連過來；主導覽列沒有它', async ({ page }) => {
	for (const vw of [1280, 390]) {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/');
		const a = page.getByRole('link', { name: '看她全部的作品 →' });
		await expect(a).toBeVisible();
		expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44);
		const line = await page.locator('[data-home-gallery] .works').boundingBox();
		const ab = await a.boundingBox();
		expect(Math.abs(ab.y - (line.y + line.height)), '就在三張作品下面').toBeLessThan(60);
		await a.click();
		await expect(page).toHaveURL(/\/characters\/$/);
	}
	for (const u of ['/', '/blog/ai-butler-architecture/', PATH]) {
		await page.goto(u);
		const f = page.locator('footer .credit a');
		await expect(f).toHaveText('家裡的小朋友畫的');
		await expect(f).toHaveAttribute('href', '/characters/');
		expect(await page.locator('header a[href="/characters/"]').count(), `${u} 導覽列不放`).toBe(0);
	}
	await page.goto('/');
	await page.locator('footer .credit a').click();
	await expect(page).toHaveURL(/\/characters\/$/);
});

test('新角色標出自哪張畫', async ({ page }) => {
	await page.goto(PATH);
	await expect(page.locator('.cell', { has: page.locator('[data-mascot="s01"]') }).locator('.from')).toHaveText('出自《烏龜》');
	await expect(page.locator('.cell', { has: page.locator('[data-mascot="s28"]') }).locator('.from')).toHaveText('出自另一張畫');
	expect(await page.locator('.from').count()).toBe(50);
});

// 輪播：第一張是會動的整張畫，後面 16 張整幅
const car = (page) => page.locator('[data-art-carousel]');
const at = (page) => car(page).locator('[data-track]').evaluate((t) => t.scrollLeft / t.clientWidth);

for (const vw of [1280, 390, 320]) {
	test(`輪播 ${vw}：17 張都有替代文字、上一張／下一張頭尾相接、按鈕 ≥44px、頁面不橫向捲動`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto(PATH);
		const c = car(page);
		await expect(c.locator('.slide')).toHaveCount(17);
		expect(await c.locator('.sheet img').evaluateAll((els) => els.map((i) => i.getAttribute('alt')))).toEqual(HOME_GALLERY.more.map((w) => `${w.name}，${w.medium}`));
		for (const b of await c.locator('[data-bar] button').all()) {
			const r = await b.boundingBox();
			expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
			expect(r.x + r.width).toBeLessThanOrEqual(vw);
		}
		await c.getByRole('button', { name: '下一張' }).click();
		await expect(c.locator('[data-count]')).toHaveText('2／17');
		await expect.poll(() => at(page)).toBeCloseTo(1, 1);
		await expect.poll(() => c.locator('.sheet img').first().evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
		await c.getByRole('button', { name: '上一張' }).click();
		await expect.poll(() => at(page)).toBeCloseTo(0, 1);
		await c.getByRole('button', { name: '上一張' }).click();
		await expect(c.locator('[data-count]')).toHaveText('17／17');
		await expect.poll(() => at(page)).toBeCloseTo(16, 1);
		await c.getByRole('button', { name: '下一張' }).click();
		await expect.poll(() => at(page)).toBeCloseTo(0, 1);
		const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
		expect(o[0]).toBeLessThanOrEqual(o[1]);
	});
}

test('輪播鍵盤：左右鍵換張、End 到最後、Home 回第一張', async ({ page }) => {
	await page.goto(PATH);
	const count = car(page).locator('[data-count]');
	await car(page).locator('[data-track]').focus();
	for (const [k, want] of [['ArrowRight', '2／17'], ['ArrowRight', '3／17'], ['ArrowLeft', '2／17'], ['End', '17／17'], ['Home', '1／17']]) {
		await page.keyboard.press(k);
		await expect(count, k).toHaveText(want);
	}
	await expect.poll(() => at(page)).toBeCloseTo(0, 1);
});

test('輪播連按：上一次捲動晚到的結束事件不會把張數改回去；自己捲的照樣對得上', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto(PATH);
	const count = car(page).locator('[data-count]');
	const track = car(page).locator('[data-track]');
	// 剛按完、畫面還沒動的時候補一個結束事件，重現連按時晚到的那一個
	const seen = await car(page).evaluate((root) => {
		const next = root.querySelector('[data-next]');
		const text = () => root.querySelector('[data-count]').textContent;
		next.click();
		root.querySelector('[data-track]').dispatchEvent(new Event('scrollend'));
		const first = text();
		next.click();
		return [first, text()];
	});
	expect(seen).toEqual(['2／17', '3／17']);
	await expect.poll(() => at(page)).toBeCloseTo(2, 1);
	await expect(count).toHaveText('3／17');
	// 用滑鼠滾輪（觸控板）自己往後捲一張
	await track.hover();
	await page.mouse.wheel(await track.evaluate((t) => t.clientWidth), 0);
	await expect(count).toHaveText('4／17');
	// 按 Home 時本來就在第一張（不會捲、沒有結束事件），之後自己捲仍要對得上
	await track.press('Home');
	await expect.poll(() => at(page)).toBeCloseTo(0, 1);
	await track.press('Home');
	await track.hover();
	await page.mouse.wheel(await track.evaluate((t) => t.clientWidth), 0);
	await expect(count).toHaveText('2／17');
});

test('輪播自動播放：看得到才走、按暫停就停、再按繼續；自己翻過也停', async ({ page }) => {
	await page.clock.install();
	await page.goto(PATH);
	const c = car(page);
	const count = c.locator('[data-count]');
	await page.clock.runFor(20000);
	await expect(count, '還沒捲到就不換').toHaveText('1／17');
	await c.scrollIntoViewIfNeeded();
	await page.mouse.move(0, 0);
	await page.waitForTimeout(300);
	await page.clock.runFor(6500);
	await expect(count).toHaveText('2／17');
	await c.getByRole('button', { name: '暫停' }).click();
	await page.clock.runFor(20000);
	await expect(count, '暫停').toHaveText('2／17');
	await c.getByRole('button', { name: '自動播放' }).click();
	await page.clock.runFor(6500);
	await expect(count, '繼續').toHaveText('3／17');
	await c.getByRole('button', { name: '下一張' }).click();
	await page.clock.runFor(20000);
	await expect(count, '自己翻過就停').toHaveText('4／17');
	await expect(c.getByRole('button', { name: '自動播放' })).toBeVisible();
});

test('輪播減少動態：不自動換、沒有播放鈕，但按鈕照樣能翻', async ({ browser }) => {
	const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
	const page = await ctx.newPage();
	await page.clock.install();
	await page.goto(PATH);
	const c = car(page);
	await c.scrollIntoViewIfNeeded();
	await page.waitForTimeout(300);
	await page.clock.runFor(30000);
	await expect(c.locator('[data-count]')).toHaveText('1／17');
	await expect(c.locator('[data-play]')).toBeHidden();
	await c.getByRole('button', { name: '下一張' }).click();
	expect(await at(page), '直接到位、不滑動').toBeCloseTo(1, 1);
	await ctx.close();
});

test('進 sitemap', async () => {
	const xml = readFileSync('dist/sitemap-0.xml', 'utf8');
	expect(xml).toContain('https://chungyuluo.com/characters/');
});
