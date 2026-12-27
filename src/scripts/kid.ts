export {};
// 站在頁面上的小人（首頁介紹句旁、卡片探頭、文章結尾、404）的互動。只有「點擊」才動，沒有任何閒置循環、跟游標、捲動觸發。
// 例外：角色頁（data-hover-play 底下）滑鼠滑過也播一次（平常的循環動作是 global.css 的 CSS 動畫，不歸這支管）；是頁面捲動讓角色跑到游標下的不算，觸控與筆不算。
// 點了加上動畫類別（go／nod／hi／duck，或角色頁的 mv-*，由按鈕的 data-a 決定），動畫播完 animationend 拿掉。
// 點有 data-buddy 的那位（404 頁的珍珠）：150ms 後旁邊一位跟著 nod。
// 首頁載入約 1 秒後，只有 data-first 的那位（介紹句旁的珍珠）揮一次：同一次瀏覽工作階段只揮一次（sessionStorage）、
// 使用者已點過任何角色就取消、它不在可視範圍就跳過。
// prefers-reduced-motion: reduce 時全部不動：不起任何計時器、不建 IntersectionObserver；播到一半切成 reduce 會清掉殘留的類別。
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const CLS = ['go', 'nod', 'hi', 'duck', 'mv-jump', 'mv-sway', 'mv-spin', 'mv-peek', 'mv-float', 'mv-breathe', 'mv-walk', 'mv-blink', 'mv-grow', 'mv-heartup', 'mv-bow', 'mv-door', 'mv-toss', 'mv-wave', 'mv-handstand', 'mv-look', 'mv-beat', 'mv-puff', 'mv-flip', 'mv-tumble', 'mv-roll', 'mv-lift', 'mv-march', 'mv-trot', 'mv-zoom'];
const SEEN_KEY = 'kid-first-hi';
let clicked = false;
let autoTimer = 0;
let io: IntersectionObserver | undefined;

const play = (el: Element | null, cls: string) => {
	if (!el || mq.matches) return;
	// 正在播的才先拿掉再重加（讓動畫重頭來）；沒在播就直接加
	if (CLS.some((c) => el.classList.contains(c))) {
		el.classList.remove(...CLS);
		void (el as HTMLElement).offsetWidth;
	}
	el.classList.add(cls);
};
const clearAll = () => document.querySelectorAll('.kfig').forEach((e) => e.classList.remove(...CLS));
const visible = (el: Element) => (el as HTMLElement).getClientRects().length > 0;

// 滑過正在播的那一個：這時點下去就讓它播完，不從頭重來（不然滑過去再點會頓一下）
let hovered: Element | null = null;

document.addEventListener('animationend', (e) => {
	const b = (e.target as Element).closest?.('.kfig');
	b?.classList.remove(...CLS);
	if (b && b === hovered) hovered = null;
});

const hoverRoot = document.querySelector<HTMLElement>('[data-hover-play]');
if (hoverRoot) {
	let at = '';
	const pos = (e: PointerEvent) => `${e.clientX},${e.clientY}`;
	hoverRoot.addEventListener('pointerover', (e) => {
		if (e.pointerType !== 'mouse') return;
		const moved = at !== '' && at !== pos(e);
		at = pos(e);
		const b = (e.target as Element).closest<HTMLElement>('.kfig');
		if (!moved || !b || mq.matches || b.contains(e.relatedTarget as Node | null) || CLS.some((c) => b.classList.contains(c))) return;
		hovered = b;
		play(b, b.dataset.a || 'go');
	});
	document.addEventListener('pointermove', (e) => (at = pos(e)), { passive: true });
}

document.addEventListener(
	'click',
	(e) => {
		const b = (e.target as Element).closest<HTMLElement>('.kfig');
		if (!b || mq.matches) return;
		clicked = true;
		clearTimeout(autoTimer);
		io?.disconnect();
		io = undefined;
		if (b !== hovered) play(b, b.dataset.a || 'go');
		if (b.dataset.buddy !== undefined) {
			const n = [b.nextElementSibling, b.previousElementSibling].find((x) => x?.classList.contains('kfig') && visible(x)) ?? null;
			if (n) window.setTimeout(() => play(n, 'nod'), 150);
		}
	},
	true,
);

const sessionSeen = () => {
	try {
		return sessionStorage.getItem(SEEN_KEY) === '1';
	} catch {
		return false;
	}
};
const markSeen = () => {
	try {
		sessionStorage.setItem(SEEN_KEY, '1');
	} catch {
		/* 沒有 sessionStorage 就算了：頂多每次進首頁揮一次 */
	}
};

const first = document.querySelector<HTMLElement>('.kfig[data-first]');
const arm = () => {
	if (!first || mq.matches || sessionSeen() || clicked || autoTimer) return;
	autoTimer = window.setTimeout(() => {
		autoTimer = 0;
		if (mq.matches || clicked || sessionSeen() || !('IntersectionObserver' in window)) return;
		io = new IntersectionObserver((es) => {
			io?.disconnect();
			io = undefined;
			if (mq.matches || clicked || !es.some((x) => x.isIntersecting)) return;
			markSeen();
			play(first, 'hi');
		});
		io.observe(first);
	}, 1000);
};

// 切成 reduce：清掉殘留動畫、取消還沒開始的自動揮手、拆觀察者
mq.addEventListener('change', () => {
	if (mq.matches) {
		clearAll();
		hovered = null;
		clearTimeout(autoTimer);
		autoTimer = 0;
		io?.disconnect();
		io = undefined;
	} else arm();
});
arm();
