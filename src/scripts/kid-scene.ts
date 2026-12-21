export {};
// 整張畫場景（MascotScene.astro，只在 /characters/）的互動：點人或房子，那一個加上 .go 播一次分格動畫、氣球一起晃，animationend 拿掉。
// 只有點擊才動：沒有閒置計時器、沒有 IntersectionObserver。prefers-reduced-motion: reduce 時不播，播到一半切成 reduce 會清掉殘留。
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const play = (el: Element | null) => {
	if (!el || mq.matches) return;
	if (el.classList.contains('go')) {
		el.classList.remove('go');
		void (el as HTMLElement).offsetWidth;
	}
	el.classList.add('go');
};
const clearGo = () => document.querySelectorAll('[data-kid-scene] .go').forEach((e) => e.classList.remove('go'));
document.addEventListener('animationend', (e) => (e.target as Element).closest?.('[data-kid-scene] .go')?.classList.remove('go'));
mq.addEventListener('change', () => mq.matches && clearGo());

document.querySelectorAll<HTMLElement>('[data-kid-scene]').forEach((scene) => {
	scene.addEventListener('click', (e) => {
		const b = (e.target as Element).closest<HTMLElement>('[data-fig]');
		if (!b) return;
		play(b);
		scene.querySelectorAll<HTMLElement>('[data-bal]').forEach((x) => play(x));
	});
});
