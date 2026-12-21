// 小畫家互動（首頁整張畫、文章結尾揮手共用）：點了加上 .go 播一次動畫，animationend 拿掉。
// prefers-reduced-motion: reduce 時完全不播、不起計時器、不觀察捲動；分頁不在前景時計時器停。
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const play = (el: Element | null) => {
	if (!el || mq.matches) return;
	el.classList.remove('go');
	void (el as HTMLElement).offsetWidth;
	el.classList.add('go');
};
document.addEventListener('animationend', (e) => (e.target as Element).closest?.('.go')?.classList.remove('go'));

document.querySelectorAll<HTMLElement>('[data-kid-scene]').forEach((scene) => {
	const all = (q: string) => [...scene.querySelectorAll<HTMLElement>(q)];
	scene.addEventListener('click', (e) => {
		const b = (e.target as Element).closest<HTMLElement>('[data-fig]');
		if (!b) return;
		play(b);
		all('[data-bal]').forEach(play);
	});
	let t = 0;
	const stop = () => clearTimeout(t);
	const start = () => {
		stop();
		if (mq.matches || document.hidden) return;
		t = window.setTimeout(() => {
			const p = all('[data-person]');
			play(p[Math.floor(Math.random() * p.length)]);
			start();
		}, 6000 + Math.random() * 4000);
	};
	document.addEventListener('visibilitychange', start);
	mq.addEventListener('change', start);
	start();
});

document.querySelectorAll<HTMLElement>('[data-wave]').forEach((el) => {
	el.addEventListener('click', () => play(el));
	if (mq.matches || !('IntersectionObserver' in window)) return;
	const io = new IntersectionObserver((es) => {
		if (es.some((x) => x.isIntersecting)) {
			play(el);
			io.disconnect();
		}
	});
	io.observe(el);
});
