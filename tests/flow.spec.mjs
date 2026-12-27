// 動線：首頁區塊順序與每一塊只放一點再帶過去、成品頁兩區、關於併進首頁與舊網址、鐵人賽分段、各頁導流、文章開頭圖、角色頁的小動作（固定、幅度小、滑過與觸控、減少動態）。
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { IRONMAN } from '../src/data/ironman.ts';
import { HOME_ORDER, HOME_POSTS, HOME_WORKS, SHOW_POST_HEAD_ICON, WORKS_ORDER } from '../src/data/layout.ts';
import { GALLERY, GALLERY_MOVES } from '../src/data/mascots.ts';
import { WORKS } from '../src/data/works.ts';
import { log, logInit } from './helpers/mascot.mjs';

// 已發布的文章數（dist/blog 底下有幾個目錄）
const PUBLISHED = readdirSync('dist/blog', { withFileTypes: true }).filter((e) => e.isDirectory()).length;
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
	test(`首頁 ${vw}：區塊順序照 HOME_ORDER，文章、成品、畫各放幾個再帶過去，鐵人賽只有一個入口`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/');
		const blocks = await page.locator('[data-home-block]').evaluateAll((els) => els.map((e) => ({ k: e.dataset.homeBlock, t: e.getBoundingClientRect().top, h: e.getBoundingClientRect().height })));
		expect(blocks.map((b) => b.k)).toEqual([...HOME_ORDER]);
		for (let i = 0; i < blocks.length; i++) {
			expect(blocks[i].h, `${blocks[i].k} 有東西`).toBeGreaterThan(80);
			if (i) expect(blocks[i].t, `${blocks[i].k} 在 ${blocks[i - 1].k} 下面`).toBeGreaterThanOrEqual(blocks[i - 1].t + blocks[i - 1].h - 0.5);
		}
		const posts = page.locator('[data-home-block="posts"] a.post');
		expect(await posts.count()).toBe(Math.min(HOME_POSTS, PUBLISHED));
		// 同一篇文章在首頁只連一次
		const hrefs = await page.locator('main a[href^="/blog/"]').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
		expect(new Set(hrefs).size, hrefs.join(' ')).toBe(hrefs.length);
		const works = page.locator('[data-home-works] a.work');
		expect(await works.count()).toBe(Math.min(HOME_WORKS, WORKS.length));
		expect(WORKS.map((w) => w.url)).toContain(await works.first().getAttribute('href'));
		await expect(page.locator('[data-home-gallery] .works li')).toHaveCount(3);
		await expect(page.locator('main a[href="/series/"]')).toHaveCount(1);
		expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
		for (const [name, url] of [['看全部文章', /\/blog\/$/], ['看全部成品', /\/works\/$/], ['看她全部的作品', /\/characters\/$/], ['鐵人賽', /\/series\/$/]]) {
			await page.goto('/');
			await page.locator('main').getByRole('link', { name }).click();
			await expect(page).toHaveURL(url);
		}
	});

	test(`關於 ${vw}：舊網址 /about/ 和首頁按鈕都落在首頁「關於我」，標題沒被頁首蓋住`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		const landed = async () => {
			await expect(page).toHaveURL(/^http:\/\/[^/]+\/#about$/);
			const h = page.locator('#about h2');
			await expect(h).toHaveText('關於我');
			await expect(h).toBeInViewport({ ratio: 1 });
			await expect.poll(() => h.evaluate((e) => { const q = e.getBoundingClientRect(); return document.elementFromPoint(q.left + 5, q.top + q.height / 2) === e; }), '標題上面沒有東西蓋著').toBe(true);
		};
		await page.goto('/about/');
		await landed();
		await expect(page.locator('#about p')).toHaveCount(4);
		await page.goto('/');
		await page.locator('.hero').getByRole('link', { name: '關於我' }).click();
		await landed();
	});

	test(`鐵人賽頁 ${vw}：33 篇各列一次、分四段、天數對，上面的跳轉到得了每一段，底下帶到文章`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/series/');
		const want = IRONMAN.filter((d) => d.title && d.url);
		expect(await page.locator('main ol li').evaluateAll((els) => els.map((e) => [e.value, e.querySelector('a').getAttribute('href'), e.querySelector('a').textContent.trim()]))).toEqual(want.map((d) => [d.day, d.url, d.title]));
		const parts = await page.locator('main section:not([data-series-map])').evaluateAll((els) => els.map((e) => [e.querySelector('h2').textContent, e.querySelectorAll('li').length]));
		expect(parts).toEqual([['Day 1–10', 10], ['Day 11–20', 10], ['Day 21–30', 10], ['番外', want.filter((d) => d.bonus).length]]);
		const jump = page.getByRole('navigation', { name: '跳到哪一段' }).getByRole('link');
		expect(await jump.allTextContents()).toEqual(parts.map((p) => p[0]));
		for (const a of await jump.all()) {
			const name = await a.textContent();
			expect((await a.boundingBox()).height, name).toBeGreaterThanOrEqual(44);
			await a.click();
			await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeInViewport({ ratio: 1 });
		}
		expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
		await page.locator('main').getByRole('link', { name: '完賽後的新文章' }).click();
		await expect(page).toHaveURL(/\/blog\/$/);
	});

	test(`鐵人賽地圖 ${vw}：每篇一格、數字和下面清單對得上，在介紹文字下面，每格至少 44 高，沒有橫向捲軸`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/series/');
		const want = IRONMAN.filter((d) => d.title && d.url);
		const map = page.locator('[data-series-map]');
		await expect(map).toHaveCount(1);
		await expect(map.getByRole('heading', { level: 2 })).toHaveText('鐵人賽 30 天地圖');
		const cells = await map.locator('a.cell').evaluateAll((els) => els.map((e) => [Number(e.textContent.trim()), e.getAttribute('href'), e.dataset.title]));
		expect(cells).toEqual(want.map((d) => [d.day, d.url, d.title]));
		expect(cells.map((c) => c[0])).toEqual(await page.locator('main ol li').evaluateAll((els) => els.map((e) => e.value)));
		// 前一組是連載、後一組是番外
		expect(await map.locator('.grid').evaluateAll((els) => els.map((g) => g.children.length))).toEqual([IRONMAN.filter((d) => !d.bonus).length, want.filter((d) => d.bonus).length]);
		const y = async (sel) => (await page.locator(sel).first().boundingBox()).y;
		expect(await y('main h1 + p')).toBeLessThan(await y('[data-series-map]'));
		expect(await y('[data-series-map]')).toBeLessThan(await y('nav.jump'));
		expect(await y('nav.jump')).toBeLessThan(await y('#day-1'));
		for (const [w, h] of await map.locator('a.cell').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }))) {
			expect(w).toBeGreaterThanOrEqual(44);
			expect(h).toBeGreaterThanOrEqual(44);
		}
		expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
	});

	test(`成品頁 ${vw}：兩區都在，小畫家那區點了到角色頁，角色圖不超出框、不和字疊`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 900 });
		await page.goto('/works/');
		expect(await page.locator('main h2').allTextContents()).toEqual(WORKS_ORDER.map((k) => ({ interactive: '互動頁', characters: '小畫家的角色' })[k]));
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
			// 設定關掉時：標題旁沒有圖，版面也回到沒有圖的樣子
			if (!SHOW_POST_HEAD_ICON) {
				await expect(page.locator('.post-head h1'), href).toBeVisible();
				await expect(page.locator('.post-head :is(.post-icon, .has-pic)'), href).toHaveCount(0);
				continue;
			}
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

test('換順序的設定：每個區塊剛好出現一次，沒有重複、沒有漏掉', () => {
	expect([...HOME_ORDER].sort()).toEqual(['about', 'art', 'ironman', 'posts', 'works']);
	expect([...WORKS_ORDER].sort()).toEqual(['characters', 'interactive']);
});

test('選單只有文章、成品、鐵人賽；沒有任何頁面還連到 /about/', async ({ page }) => {
	for (const u of ['/', '/blog/', '/series/', '/works/', '/characters/', '/rights/', '/zz-not-here/']) {
		await page.goto(u);
		expect(await page.getByRole('navigation', { name: '主選單' }).getByRole('link').evaluateAll((els) => els.map((a) => [a.textContent.trim(), a.getAttribute('href')])), u).toEqual([['文章', '/blog/'], ['成品', '/works/'], ['鐵人賽', '/series/']]);
		await expect(page.locator('a[href*="/about/"]'), u).toHaveCount(0);
	}
});

test('導流：文章列表底下到鐵人賽；404 到首頁和文章各一次', async ({ page }) => {
	await page.goto('/blog/');
	await page.locator('main').getByRole('link', { name: '更早的在鐵人賽連載' }).click();
	await expect(page).toHaveURL(/\/series\/$/);
	await page.goto('/zz-not-here/');
	expect(await page.locator('main a').evaluateAll((els) => els.map((a) => a.getAttribute('href')))).toEqual(['/', '/blog/']);
});

test('轉址頁：/about/ 指到 /#about、不讓搜尋收錄；sitemap 與 llms.txt 沒有它', () => {
	const html = readFileSync('dist/about/index.html', 'utf8');
	expect(html).toMatch(/<meta http-equiv="refresh" content="0;url=\/#about">/);
	expect(html).toContain('name="robots" content="noindex"');
	expect(html, '不會自動跳的瀏覽器還有連結可點').toContain('<a href="/#about">');
	for (const f of [...readdirSync('dist').filter((n) => /^sitemap.*\.xml$/.test(n)), 'llms.txt']) expect(readFileSync(`dist/${f}`, 'utf8'), f).not.toContain('/about');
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

for (const vw of [320, 360, 430]) {
	test(`鐵人賽頁 ${vw}：沒有橫向捲軸，地圖每格至少 44×44`, async ({ page }) => {
		await page.setViewportSize({ width: vw, height: 800 });
		await page.goto('/series/');
		const small = await page.locator('[data-series-map] a.cell').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }).filter(([w, h]) => w < 44 || h < 44));
		expect(small).toEqual([]);
		expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
	});
}

test('鐵人賽地圖：點一格先在下面顯示標題、同一格再點才開文章；鍵盤按 Enter 也一樣；減少動態時沒有動畫', async ({ page, context }) => {
	await context.route(/ithelp\.ithome\.com\.tw/, (r) => r.fulfill({ body: 'ok' }));
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/series/');
	const map = page.locator('[data-series-map]');
	const pick = map.locator('[data-pick-link]');
	const of = (n) => IRONMAN.find((d) => d.day === n);
	const cell = (n) => map.locator(`a.cell[data-day="${n}"]`);
	const shows = async (n, label) => {
		await expect(map.locator('a.cell.on')).toHaveText(String(n));
		await expect(pick).toHaveText(`${label}：${of(n).title}`);
		await expect(pick).toHaveAttribute('href', of(n).url);
	};
	await shows(1, 'Day 1');
	await cell(17).click();
	await shows(17, 'Day 17');
	await cell(32).focus();
	await page.keyboard.press('Enter');
	await shows(32, 'Day 32（番外）');
	expect(context.pages()).toHaveLength(1);
	const [popup] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Enter')]);
	await popup.waitForURL(of(32).url);
	expect(await map.evaluate((m) => m.getAnimations({ subtree: true }).length)).toBe(0);
});

test('沒有 JavaScript 時，鐵人賽地圖每格就是連到文章的一般連結', async ({ browser, baseURL }) => {
	const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL });
	const page = await ctx.newPage();
	await page.goto('/series/');
	const want = IRONMAN.filter((d) => d.title && d.url);
	expect(await page.locator('[data-series-map] a.cell').evaluateAll((els) => els.map((e) => e.getAttribute('href')))).toEqual(want.map((d) => d.url));
	await ctx.close();
});
