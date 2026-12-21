// 小畫家互動（首頁整張畫、文章結尾揮手共用）：點了加上 .go 播一次動畫，animationend 拿掉。
// prefers-reduced-motion: reduce 時：不播動畫、不起計時器、不建立任何 IntersectionObserver（不觀察捲動）；
// 動畫播到一半切成 reduce 會把殘留的 .go 清掉。分頁不在前景時計時器停。
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const play = (el: Element | null) => {
	if (!el || mq.matches) return;
	el.classList.remove('go');
	void (el as HTMLElement).offsetWidth;
	el.classList.add('go');
};
document.addEventListener('animationend', (e) => (e.target as Element).closest?.('.go')?.classList.remove('go'));
const clearGo = () => document.querySelectorAll('.go').forEach((e) => e.classList.remove('go'));

document.querySelectorAll<HTMLElement>('[data-kid-scene]').forEach((scene) => {
	const all = (q: string) => [...scene.querySelectorAll<HTMLElement>(q)];
	scene.addEventListener('click', (e) => {
		const b = (e.target as Element).closest<HTMLElement>('[data-fig]');
		if (!b) return;
		play(b);
		all('[data-bal]').forEach(play);
	});
	// 只有首頁這張畫會自己動：12～20 秒最多一個人；畫離開視窗、分頁在背景、reduced-motion 都不起計時器
	let t = 0;
	let seen = false;
	let io: IntersectionObserver | undefined;
	const stop = () => clearTimeout(t);
	const start = () => {
		stop();
		if (mq.matches || document.hidden || !seen) return;
		t = window.setTimeout(() => {
			const p = all('[data-person]');
			play(p[Math.floor(Math.random() * p.length)]);
			start();
		}, 12000 + Math.random() * 8000);
	};
	// reduce：不建觀察者（已建的拆掉）、停計時器、清掉殘留的動畫；沒 reduce 才建觀察者。
	// 之後就算 visibilitychange 再叫 start()，擋住它的是 start() 裡的 mq.matches（seen 是舊值也一樣）
	const sync = () => {
		if (mq.matches) {
			io?.disconnect();
			io = undefined;
			stop();
			clearGo();
			return;
		}
		if (!io && 'IntersectionObserver' in window) {
			io = new IntersectionObserver((es) => {
				seen = es[es.length - 1].isIntersecting;
				start();
			});
			io.observe(scene);
		}
		start();
	};
	document.addEventListener('visibilitychange', start);
	mq.addEventListener('change', sync);
	sync();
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
