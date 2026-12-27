// 吉祥物 playwright 測試共用的小工具（動作紀錄、計時器／觀察者 spy、停住的時鐘、點擊範圍矩形）
// 記下每一次「加上動畫類別」：['酪梨:hi', ...]（kid.ts 沒有動畫在跑時不碰 classList.remove，所以一次 add 只會有一筆變動紀錄）
export const logInit = (page) =>
	page.addInitScript(() => {
		window.__log = [];
		const CLS = ['go', 'nod', 'hi', 'duck', 'mv-jump', 'mv-sway', 'mv-spin', 'mv-peek', 'mv-float', 'mv-breathe', 'mv-walk', 'mv-blink', 'mv-grow', 'mv-heartup', 'mv-bow', 'mv-door', 'mv-toss', 'mv-wave', 'mv-handstand', 'mv-look', 'mv-beat', 'mv-puff', 'mv-flip', 'mv-tumble', 'mv-roll', 'mv-lift', 'mv-march', 'mv-trot', 'mv-zoom'];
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
export const freeze = async (page) => {
	await page.clock.install({ time: 0 });
	await page.clock.pauseAt(1000);
};
export const log = (page) => page.evaluate(() => window.__log);
// 記下所有 setTimeout 的延遲與 IntersectionObserver 盯著小人（.kfig）的次數（別的功能用觀察者盯別的東西不算）。🔴 要在 page.clock.install() 之後才呼叫（時鐘會換掉 setTimeout，先裝的 spy 會被蓋掉變恆真）；
// 正向對照見「spy 量得到」那支
export const spy = (page) =>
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
// 點擊範圍（::before 的透明墊）在畫面上的矩形
export const hitRect = (b) =>
	b.evaluate((e) => {
		const r = e.getBoundingClientRect();
		const q = getComputedStyle(e, '::before');
		const w = parseFloat(q.width), h = parseFloat(q.height);
		const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
		return { label: e.getAttribute('aria-label'), l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2, w, h };
	});
export const overlap = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
export const setMode = (page, m) => page.evaluate((m) => window.__readmode.set(m), m);
