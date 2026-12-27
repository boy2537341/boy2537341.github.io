// 動線：首頁每一塊只放一點再帶過去、成品頁兩區、關於頁的連結、文章開頭圖、角色頁的小動作（固定、幅度小、滑過與觸控、減少動態）。
import { test, expect } from '@playwright/test';
import { GALLERY, GALLERY_MOVES } from '../src/data/mascots.ts';
import { WORKS } from '../src/data/works.ts';
import { log, logInit } from './helpers/mascot.mjs';

const IDS = GALLERY.flatMap((s) => s.ids ?? []);
const fig = (page, id) => page.locator(`.row .kfig[data-mascot="${id}"]`);
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// 量「畫有沒有蓋到字」：字用 Range 取實際排出來的框；圖只算有畫到的範圍（透明底不算，分層的上層圖大半是透明的），
// 再照每一層（img → .lay → .in）當下的變形矩陣換到畫面上。比外框嚴不了多少，但不會把空白角落當成撞到
const loadAll = async (page) => {
	await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager')));
	await page.waitForFunction(() => [...document.querySelectorAll('.row img')].filter((i) => i.getClientRects().length).every((i) => i.complete && i.naturalWidth > 0));
	await page.evaluate(() => {
		const imgs = [...document.querySelectorAll('.gal .row .kfig img')].filter((i) => i.getClientRects().length);
		const cv = document.createElement('canvas');
		const cx = cv.getContext('2d', { willReadFrequently: true });
		for (const i of imgs) {
			const W = (cv.width = i.naturalWidth), H = (cv.height = i.naturalHeight);
			cx.drawImage(i, 0, 0);
			const d = cx.getImageData(0, 0, W, H).data;
			let l = W, t = H, r = 0, b = 0;
			for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
			i.__ink = [l / W, t / H, r / W, b / H];
		}
		// 靜止時的版面位置
		const nodes = [...document.querySelectorAll('.gal .row .kfig :is(.in, .lay, img)')];
		nodes.forEach((n) => (n.style.animation = 'none'));
		for (const n of nodes) n.__rest = n.getBoundingClientRect();
		nodes.forEach((n) => (n.style.animation = ''));
		window.__box = (k, img) => {
			const [l, t, r, b] = img.__ink, q = img.__rest;
			let pts = [[l, t], [r, t], [l, b], [r, b]].map(([x, y]) => [q.left + x * q.width, q.top + y * q.height]);
			for (let el = img; el !== k; el = el.parentElement) {
				const cs = getComputedStyle(el);
				if (cs.transform === 'none') continue;
				const m = new DOMMatrix(cs.transform);
				const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
				const x0 = el.__rest.left + ox, y0 = el.__rest.top + oy;
				pts = pts.map(([x, y]) => { const p = m.transformPoint(new DOMPoint(x - x0, y - y0)); return [p.x / p.w + x0, p.y / p.w + y0]; });
			}
			const box = { l: Math.min(...pts.map((p) => p[0])), r: Math.max(...pts.map((p) => p[0])), t: Math.min(...pts.map((p) => p[1])), b: Math.max(...pts.map((p) => p[1])) };
			// 會裁掉自己超出部分的按鈕（火箭魚）：超出的看不到
			const st = getComputedStyle(k);
			if (st.overflowX !== 'clip') return box;
			const c = k.getBoundingClientRect(), mg = parseFloat(st.overflowClipMargin) || 0;
			return { l: Math.max(box.l, c.left - mg), r: Math.min(box.r, c.right + mg), t: Math.max(box.t, c.top - mg), b: Math.min(box.b, c.bottom + mg) };
		};
		window.__hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
		window.__texts = () =>
			[...document.querySelectorAll('.gal h1, .gal h2, .gal .lead, .gal .blurb, .gal .cap, .gal .from')].flatMap((e) => {
				const range = document.createRange();
				range.selectNodeContents(e);
				return [...range.getClientRects()].map((q) => ({ id: e.textContent.trim(), l: q.left, r: q.right, t: q.top, b: q.bottom }));
			});
		window.__imgs = () =>
			[...document.querySelectorAll('.gal .row .kfig')].flatMap((k) => [...k.querySelectorAll('img')].filter((i) => i.__ink).map((i) => ({ id: k.dataset.mascot, ...window.__box(k, i) })));
	});
};
for (const vw of [390, 1280]) {
	test(`首頁 ${vw}：文章 ≤3、成品 ≤2、畫 3 張，各有連結帶過去；鐵人賽只剩一個入口、沒有 30 天地圖`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/');
		const posts = await page.locator('main a.post').count();
		expect(posts).toBeGreaterThan(0);
		expect(posts).toBeLessThanOrEqual(3);
		const works = page.locator('[data-home-works] a.work');
		expect(await works.count()).toBe(Math.min(2, WORKS.length));
		expect(WORKS.map((w) => w.url)).toContain(await works.first().getAttribute('href'));
		await expect(page.locator('[data-home-gallery] .works li')).toHaveCount(3);
		await expect(page.locator('[data-home-gallery] details')).toHaveCount(0);
		await expect(page.locator('[data-series-map]')).toHaveCount(0);
		await expect(page.locator('main a[href="/series/"]')).toHaveCount(1);
		for (const [name, url] of [['看全部文章', /\/blog\/$/], ['看全部成品', /\/works\/$/], ['看她全部的作品', /\/characters\/$/], ['鐵人賽', /\/series\/$/]]) {
			await page.goto('/');
			await page.locator('main').getByRole('link', { name }).click();
			await expect(page).toHaveURL(url);
		}
	});

	test(`成品頁 ${vw}：兩區都在，小畫家那區點了到角色頁，角色圖不超出框、不和字疊`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/works/');
		expect(await page.locator('main h2').allTextContents()).toEqual(['用 Claude 做的互動頁', '小畫家的作品']);
		await expect(page.locator('.works a.title')).toHaveCount(WORKS.length);
		const kid = page.locator('a.kid');
		await kid.scrollIntoViewIfNeeded();
		await expect.poll(() => kid.locator('img.kd').evaluateAll((els) => els.length === 4 && els.every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
		const r = await kid.evaluate((k) => {
			const b = (e) => e.getBoundingClientRect();
			const box = b(k), txt = b(k.querySelector('.txt'));
			return [...k.querySelectorAll('img.kd')].map((i) => {
				const q = b(i);
				return { inside: q.left >= box.left && q.right <= box.right && q.top >= box.top && q.bottom <= box.bottom, hit: Math.min(q.right, txt.right) - Math.max(q.left, txt.left) > 0.5 && Math.min(q.bottom, txt.bottom) - Math.max(q.top, txt.top) > 0.5 };
			});
		});
		for (const x of r) expect(x).toEqual({ inside: true, hit: false });
		expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
		await kid.click();
		await expect(page).toHaveURL(/\/characters\/$/);
	});

	test(`文章開頭圖 ${vw}：每篇開頭那張就是列表那張，彼此不重複`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/blog/');
		const rows = await page.locator('ul.posts li a.row').evaluateAll((els) => els.map((a) => [a.getAttribute('href'), a.querySelector('.post-icon').innerHTML]));
		expect(new Set(rows.map((r) => r[1])).size, '列表上有兩篇同一張圖').toBe(rows.length);
		for (const [href, svg] of rows) {
			await page.goto(href);
			const pic = page.locator('.post-head .post-icon');
			await expect(pic, href).toBeVisible();
			expect(await pic.innerHTML(), href).toBe(svg);
		}
	});

	test(`角色動作 ${vw}：每個都有自己的循環、整輪走完不蓋到字也不互蓋、頁面不變寬`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/characters/');
		for (const id of IDS) {
			const b = fig(page, id);
			expect(await b.getAttribute('data-a'), `${id} 固定的動作`).toBe(GALLERY_MOVES[id]);
			const names = await b.evaluate((e) => e.getAnimations({ subtree: true }).map((a) => a.animationName));
			expect(names.length, `${id} 沒有循環`).toBeGreaterThan(0);
			expect(names.every((n) => n.startsWith('i-' + GALLERY_MOVES[id].slice(3))), `${id} ${names}`).toBe(true);
		}
		await loadAll(page);
		// 把所有循環暫停，逐格撥時間（走 12 秒，蓋過最長的 6 秒兩輪）
		const r = await page.evaluate(() => {
			const bad = new Set();
			const anims = [...document.querySelectorAll('.gal .row .kfig')].flatMap((k) => k.getAnimations({ subtree: true }));
			anims.forEach((a) => a.pause());
			const texts = window.__texts();
			let over = 0;
			for (let t = 0; t <= 12000; t += 100) {
				anims.forEach((a) => (a.currentTime = t));
				const imgs = window.__imgs();
				for (const i of imgs) for (const x of texts) if (window.__hit(i, x)) bad.add(`${t}ms ${i.id} 蓋到「${x.id}」`);
				for (let m = 0; m < imgs.length; m++) for (let n = m + 1; n < imgs.length; n++) if (imgs[m].id !== imgs[n].id && window.__hit(imgs[m], imgs[n])) bad.add(`${t}ms ${imgs[m].id} 撞 ${imgs[n].id}`);
				over = Math.max(over, document.documentElement.scrollWidth - document.documentElement.clientWidth);
			}
			return { n: new Set(anims.map((a) => a.effect.target.closest('.kfig'))).size, texts: texts.length, bad: [...bad].slice(0, 20), over };
		});
		expect(r.n).toBe(IDS.length);
		expect(r.texts).toBeGreaterThan(IDS.length);
		expect(r.bad).toEqual([]);
		expect(r.over).toBeLessThanOrEqual(0);
	});

	test(`角色動作 ${vw}：點到時的反應比平常大、不蓋到字`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/characters/');
		await loadAll(page);
		const res = await page.evaluate(() => {
			const all = [...document.querySelectorAll('.gal .row .kfig')];
			const texts = window.__texts();
			return all.map((b) => {
				const imgs = [...b.querySelectorAll('img')].filter((i) => i.__ink);
				const rest = imgs.map((i) => { const a = i.style.animation; const nodes = [...b.querySelectorAll('.in, .lay, img')]; nodes.forEach((n) => (n.style.animation = 'none')); const r = window.__box(b, i); nodes.forEach((n) => (n.style.animation = a)); return r; });
				// 整段走一遍：畫到的範圍離靜止位置最遠多少、有沒有蓋到字
				const sample = () => {
					const anims = b.getAnimations({ subtree: true });
					anims.forEach((a) => { a.pause(); a.effect.updateTiming({ delay: 0 }); });
					let max = 0, tall = 0, over = 0;
					const bad = new Set();
					for (let k = 0; k < 100; k++) {
						anims.forEach((a) => (a.currentTime = (a.effect.getComputedTiming().duration * k) / 100));
						imgs.forEach((img, n) => {
							const box = window.__box(b, img), r = rest[n];
							max = Math.max(max, Math.abs(box.l - r.l) + Math.abs(box.r - r.r) + Math.abs(box.t - r.t) + Math.abs(box.b - r.b));
							tall = Math.max(tall, box.b - box.t);
							over = Math.max(over, document.documentElement.scrollWidth - document.documentElement.clientWidth);
							for (const x of texts) if (window.__hit(box, x)) bad.add(x.id);
						});
					}
					return { max, tall, over, bad: [...bad], names: anims.map((a) => a.animationName) };
				};
				const idle = sample();
				b.classList.add(b.dataset.a);
				const react = sample();
				b.classList.remove(b.dataset.a);
				return { id: b.dataset.mascot, a: b.dataset.a, idle, react };
			});
		});
		expect(res.length).toBe(IDS.length);
		for (const x of res) {
			expect(x.react.names.length, `${x.id} 沒有反應`).toBeGreaterThan(0);
			expect(x.react.names.filter((n) => n.startsWith('i-')), `${x.id} 反應時循環先停`).toEqual([]);
			expect(x.idle.max, `${x.id} 平常有在動`).toBeGreaterThan(1.5);
			// 轉圈兩邊都會轉到側面，差別在反應放大了一點、轉兩圈
			if (x.a === 'mv-spin') expect(x.react.tall, x.id).toBeGreaterThan(x.idle.tall + 2);
			else expect(x.react.max, `${x.id} ${x.a} 反應要比平常大`).toBeGreaterThan(x.idle.max * 1.15);
			expect.soft(x.react.bad, `${x.id} ${x.a} 反應時蓋到字`).toEqual([]);
			expect(Math.max(x.idle.over, x.react.over), `${x.id} 頁面變寬`).toBeLessThanOrEqual(0);
		}
		expect(new Set(res.map((x) => x.a)).size).toBe(25);
	});
}

test('關於頁：內文連到文章和成品', async ({ page }) => {
	for (const [name, url] of [['文章', /\/blog\/$/], ['成品', /\/works\/$/]]) {
		await page.goto('/about/');
		await page.locator('main').getByRole('link', { name, exact: true }).click();
		await expect(page).toHaveURL(url);
	}
});

test('角色頁滑鼠滑過：動一次，滑過時點下去不重來；捲動讓角色跑到游標下不算', async ({ page }) => {
	await logInit(page);
	await page.goto('/characters/');
	const b = fig(page, 'orange');
	await b.scrollIntoViewIfNeeded();
	const q = await b.boundingBox();
	await page.mouse.move(2, 200);
	await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
	expect(await log(page)).toEqual(['橘色的人:mv-jump']);
	await page.mouse.down();
	await page.mouse.up();
	expect(await log(page)).toEqual(['橘色的人:mv-jump']);
	await expect(b).not.toHaveClass(/mv-/, { timeout: 3000 });
	await page.mouse.down();
	await page.mouse.up();
	expect(await log(page), '播完再點會再動').toEqual(['橘色的人:mv-jump', '橘色的人:mv-jump']);
	await expect(b).not.toHaveClass(/mv-/, { timeout: 3000 });
	// 游標不動、只捲動頁面，讓下一區的角色經過游標
	const before = (await log(page)).length;
	for (let i = 0; i < 12; i++) {
		await page.mouse.wheel(0, 60);
		await page.waitForTimeout(60);
	}
	expect(await page.evaluate(() => window.scrollY), '真的有捲').toBeGreaterThan(300);
	expect((await log(page)).length, '捲動不觸發').toBe(before);
});

test('別的頁面滑過不動（只有角色頁有）', async ({ page }) => {
	await logInit(page);
	await page.goto('/blog/ai-butler-architecture/');
	const b = page.locator('.end .kfig');
	await b.scrollIntoViewIfNeeded();
	await page.mouse.move(2, 2);
	await b.hover();
	expect(await log(page)).toEqual([]);
});

test('手機觸控：點一下會動一次；從角色身上往上滑照樣捲頁面、不會觸發', async ({ browser }) => {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
	const page = await ctx.newPage();
	await logInit(page);
	await page.goto('/characters/');
	const b = fig(page, 'm1');
	await b.scrollIntoViewIfNeeded();
	await b.tap();
	expect(await log(page)).toEqual(['長頭髮張開手的人:mv-jump']);
	const y0 = await page.evaluate(() => window.scrollY);
	const q = await b.boundingBox();
	const cdp = await ctx.newCDPSession(page);
	const [x, y] = [q.x + q.width / 2, q.y + q.height / 2];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
	for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 25 * i }] });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y0 + 150);
	expect((await log(page)).length, '滑動不算點').toBe(1);
	await ctx.close();
});

test('減少動態：角色頁沒有循環、滑過、點、觸控都不動', async ({ browser }) => {
	for (const opt of [{ viewport: { width: 1280, height: 900 } }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]) {
		const ctx = await browser.newContext({ ...opt, reducedMotion: 'reduce' });
		const page = await ctx.newPage();
		await logInit(page);
		await page.goto('/characters/');
		const b = fig(page, 'orange');
		await b.scrollIntoViewIfNeeded();
		if (opt.hasTouch) await b.tap();
		else {
			await page.mouse.move(2, 200);
			await b.hover();
			await b.click();
		}
		expect(await log(page)).toEqual([]);
		expect(await b.locator('.in').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
		expect(await page.evaluate(() => document.getAnimations().length), '整頁沒有任何動畫').toBe(0);
		expect(await page.locator('.gal img').evaluateAll((els) => els.every((i) => getComputedStyle(i).animationName === 'none'))).toBe(true);
		await ctx.close();
	}
});
