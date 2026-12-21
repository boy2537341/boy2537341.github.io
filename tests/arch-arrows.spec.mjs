// 互動架構圖的走線檢查（桌機版，第 5 階段元件最多）：
//   箭頭整個落在最後那段直線上（不壓到轉角）、線只走水平和垂直、色線不跟灰線隔一兩個像素貼著走、
//   相鄰兩欄的色線不折小彎、點了元件灰色主幹線不會跳位置。
import { test, expect } from '@playwright/test';

const POST = '/blog/ai-butler-architecture/';
const AH = 7; // 箭頭長
const TIP = 2; // 箭頭尖端比線尾多出去多少
const RAD = 5; // 轉角半徑

// 把 path 的 d 拆成：頂點（起點、每個轉角、終點）＋頭尾兩段直線的長度
function parse(d) {
	const n = d.match(/[MLQ]|-?\d+(?:\.\d+)?/g);
	const pts = [];
	const straight = [];
	let cur = null;
	for (let i = 0; i < n.length; ) {
		const c = n[i++];
		if (c === 'M') {
			cur = [+n[i++], +n[i++]];
			pts.push(cur);
		} else if (c === 'L') {
			const p = [+n[i++], +n[i++]];
			straight.push(Math.hypot(p[0] - cur[0], p[1] - cur[1]));
			cur = p;
		} else if (c === 'Q') {
			pts.push([+n[i++], +n[i++]]);
			cur = [+n[i++], +n[i++]];
		}
	}
	pts.push(cur);
	return { pts, first: straight[0], last: straight[straight.length - 1] };
}
const segs = (pts) => pts.slice(1).map((p, i) => ({ a: pts[i], b: p, vert: Math.abs(p[0] - pts[i][0]) < 0.01, horiz: Math.abs(p[1] - pts[i][1]) < 0.01 }));

async function open(page, w) {
	// 關掉平滑捲動：等第 5 階段的鈕真的亮起來才量
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: w, height: 900 });
	await page.goto(POST);
	await page.evaluate(() => document.fonts.ready);
	await page.locator('#as-figbar button[data-s="4"]').click();
	await expect(page.locator('#as-figbar button[data-s="4"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
	await page.waitForTimeout(300);
}
const read = (page) =>
	page.evaluate(() => ({
		dim: document.querySelector('#as-links .as-g-main').classList.contains('as-dim'),
		main: [...document.querySelectorAll('#as-links .as-g-main path')].map((p) => ({ d: p.getAttribute('d'), end: p.hasAttribute('marker-end'), start: p.hasAttribute('marker-start') })),
		hot: [...document.querySelectorAll('#as-links .as-g-hot path')].map((p) => ({ d: p.getAttribute('d'), end: p.hasAttribute('marker-end'), start: p.hasAttribute('marker-start'), t: p.dataset.t })),
		markers: [...document.querySelectorAll('#as-links marker')].map((m) => ({ w: +m.getAttribute('markerWidth'), h: +m.getAttribute('markerHeight'), units: m.getAttribute('markerUnits') })),
	}));

for (const w of [1280, 1440]) {
	test(`互動架構圖走線 @${w}px：沒選元件時，每個箭頭都落在一段夠長的水平直線上，線只走水平和垂直`, async ({ page }) => {
		await open(page, w);
		const r = await read(page);
		expect(r.main.length).toBeGreaterThan(5);
		expect(r.hot.length).toBe(0);
		expect(r.dim).toBe(false);
		// 兩種箭頭一樣大、固定像素（不跟線寬放大）
		expect(r.markers).toEqual([{ w: AH, h: AH, units: 'userSpaceOnUse' }, { w: AH, h: AH, units: 'userSpaceOnUse' }]);
		for (const p of r.main) {
			const g = parse(p.d);
			const ss = segs(g.pts);
			for (const s of ss) expect(s.vert || s.horiz, `斜線：${p.d}`).toBe(true);
			expect(p.end).toBe(true);
			expect(ss[ss.length - 1].horiz, `箭頭那段不是水平：${p.d}`).toBe(true);
			expect(g.last, `箭頭壓到轉角：${p.d}`).toBeGreaterThanOrEqual(AH - TIP - 0.01);
		}
	});

	test(`互動架構圖走線 @${w}px：逐一點每個元件，色線的箭頭不壓轉角、不貼著灰線走、相鄰兩欄不折小彎，灰線位置不變`, async ({ page }) => {
		await open(page, w);
		const base = await read(page);
		const ids = await page.locator('#as-cols .as-chip:not(.as-off)').evaluateAll((els) => els.map((e) => e.dataset.n));
		expect(ids.length).toBeGreaterThan(30);
		let withHot = 0;
		for (const id of ids) {
			await page.locator(`#as-cols .as-chip[data-n="${id}"]`).click();
			const r = await read(page);
			// 灰線：剩下的每一條都跟沒選的時候一模一樣（只會少，不會動）
			const baseD = new Set(base.main.map((p) => p.d));
			for (const p of r.main) expect(baseD.has(p.d), `${id}：灰線跳位置了`).toBe(true);
			expect(r.dim, `${id}：有色線時灰線要退淡`).toBe(r.hot.length > 0);
			if (r.hot.length) withHot++;
			const greyV = r.main.flatMap((p) => segs(parse(p.d).pts).filter((s) => s.vert));
			const greyH = r.main.flatMap((p) => segs(parse(p.d).pts).filter((s) => s.horiz));
			const overlap = (a0, a1, b0, b1) => Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));
			for (const p of r.hot) {
				const g = parse(p.d);
				const ss = segs(g.pts);
				expect(p.end || p.start, `${id}→${p.t}：色線沒有箭頭`).toBe(true);
				for (const s of ss) expect(s.vert || s.horiz, `${id}→${p.t} 斜線：${p.d}`).toBe(true);
				expect(ss[0].horiz && ss[ss.length - 1].horiz, `${id}→${p.t}：頭尾要是水平`).toBe(true);
				if (p.end) expect(g.last, `${id}→${p.t}：對方那頭的箭頭壓到轉角`).toBeGreaterThanOrEqual(AH - TIP - 0.01);
				if (p.start) expect(g.first, `${id}→${p.t}：自己這頭的箭頭壓到轉角`).toBeGreaterThanOrEqual(AH - TIP - 0.01);
				// 相鄰兩欄（三段式）：中間那段垂直線不是 0 就要比兩個轉角長，不折小彎
				if (ss.length === 3 && Math.sign(ss[0].b[0] - ss[0].a[0]) === Math.sign(ss[2].b[0] - ss[2].a[0])) {
					const jog = Math.abs(ss[1].b[1] - ss[1].a[1]);
					expect(jog, `${id}→${p.t}：折了一個 ${jog}px 的小彎`).toBeGreaterThan(2 * RAD);
				}
				// 色線的垂直段：跟任何一條灰線的垂直段要嘛完全重疊、要嘛隔開 3px 以上
				for (const s of ss.filter((x) => x.vert)) {
					for (const q of greyV) {
						if (overlap(s.a[1], s.b[1], q.a[1], q.b[1]) < 4) continue;
						const dx = Math.abs(s.a[0] - q.a[0]);
						expect(dx < 0.01 || dx >= 3, `${id}→${p.t}：色線貼著灰線走（差 ${dx}px）`).toBe(true);
					}
				}
				// 水平段同理
				for (const s of ss.filter((x) => x.horiz)) {
					for (const q of greyH) {
						if (overlap(s.a[0], s.b[0], q.a[0], q.b[0]) < 4) continue;
						const dy = Math.abs(s.a[1] - q.a[1]);
						expect(dy < 0.01 || dy >= 3, `${id}→${p.t}：色線貼著灰線走（差 ${dy}px）`).toBe(true);
					}
				}
			}
			await page.keyboard.press('Escape');
		}
		expect(withHot, '大部分元件點了都要有色線').toBeGreaterThan(20);
	});
}

test('互動架構圖走線：從同一邊出去的色線共用同一個接點（一條線出去、到了才分岔）', async ({ page }) => {
	await open(page, 1440);
	await page.locator('#as-cols .as-chip[data-n="gateway"]').click();
	const r = await read(page);
	expect(r.hot.length).toBeGreaterThan(3);
	// 起點（自己這頭）的 y：每一邊只有一個
	const bySide = {};
	for (const p of r.hot) {
		const g = parse(p.d);
		const side = g.pts[1][0] > g.pts[0][0] ? 'r' : 'l';
		(bySide[side] = bySide[side] || new Set()).add(g.pts[0][1]);
	}
	for (const k of Object.keys(bySide)) expect(bySide[k].size, `${k} 邊的接點數`).toBe(1);
});
