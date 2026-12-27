export {};
// 「她的一張畫」輪播：上一張／下一張（頭尾相接）、左右鍵與 Home／End、每 6 秒自動換一張、可暫停。
// 自己翻（按鈕、鍵盤、在畫上按或滑）之後就不再自動換，要再播按「自動播放」。
// prefers-reduced-motion: reduce：不自動播、不顯示播放鈕、換張不滑動。
const STEP_MS = 6000;
const mq = matchMedia('(prefers-reduced-motion: reduce)');

document.querySelectorAll<HTMLElement>('[data-art-carousel]').forEach((root) => {
	const track = root.querySelector<HTMLElement>('[data-track]')!;
	const count = root.querySelector<HTMLElement>('[data-count]')!;
	const play = root.querySelector<HTMLButtonElement>('[data-play]')!;
	const n = track.children.length;
	let at = 0;
	let on = !mq.matches;
	let inView = false;
	let hover = false;
	let timer = 0;
	// 按鈕、鍵盤或自動播放叫的捲動還沒到位（at 是目的地）
	let seeking = false;

	const go = (i: number) => {
		const to = (i + n) % n;
		const near = Math.abs(to - at) === 1;
		at = to;
		seeking = true;
		count.textContent = `${at + 1}／${n}`;
		track.scrollTo({ left: at * track.clientWidth, behavior: near && !mq.matches ? 'smooth' : 'instant' });
	};
	const held = () => hover || document.hidden || track.contains(document.activeElement);
	const sync = () => {
		const run = on && inView && !mq.matches;
		if (run && !timer) timer = window.setInterval(() => held() || go(at + 1), STEP_MS);
		if (!run && timer) {
			clearInterval(timer);
			timer = 0;
		}
		play.hidden = mq.matches;
		play.textContent = on ? '暫停' : '自動播放';
		// 自動換的時候不要一直唸，自己翻才唸第幾張
		count.setAttribute('aria-live', on && !mq.matches ? 'off' : 'polite');
	};
	const stop = () => {
		on = false;
		sync();
	};

	root.querySelector('[data-prev]')!.addEventListener('click', () => {
		stop();
		go(at - 1);
	});
	root.querySelector('[data-next]')!.addEventListener('click', () => {
		stop();
		go(at + 1);
	});
	play.addEventListener('click', () => {
		on = !on;
		sync();
	});
	track.addEventListener('pointerdown', stop);
	track.addEventListener('keydown', (e) => {
		const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: n - 1 }[e.key];
		if (to === undefined) return;
		e.preventDefault();
		stop();
		go(to);
	});
	// 手指滑動或 Tab 進畫裡造成的換張：停下來後把張數對回來
	// 自己動手捲了，就不再認原本的目的地
	for (const type of ['pointerdown', 'touchstart', 'wheel', 'focusin'])
		track.addEventListener(type, () => (seeking = false), { passive: true });
	track.addEventListener('scrollend', () => {
		const here = Math.round(track.scrollLeft / track.clientWidth);
		// 連按時，上一次捲動的結束事件會晚到；還沒到目的地就不能拿現在的位置蓋掉張數
		if (seeking && here !== at) return;
		seeking = false;
		at = here;
		count.textContent = `${at + 1}／${n}`;
	});
	track.addEventListener('pointerenter', (e) => (hover = e.pointerType === 'mouse'));
	track.addEventListener('pointerleave', () => (hover = false));
	// 視窗變寬變窄：留在同一張
	new ResizeObserver(() => track.scrollTo({ left: at * track.clientWidth, behavior: 'instant' })).observe(track);
	new IntersectionObserver((es) => {
		inView = es[es.length - 1].isIntersecting;
		sync();
	}, { threshold: 0.4 }).observe(track);
	mq.addEventListener('change', () => {
		if (mq.matches) on = false;
		sync();
	});
	root.querySelector<HTMLElement>('[data-bar]')!.hidden = false;
	sync();
});
