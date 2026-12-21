// @ts-check
// 逐篇分享圖（1200×630 PNG）：版型與 scripts/make-og-image.mjs 的全站預設圖同一家族（同配色、同字型、站名與角色組），
// 主角換成文章標題。建置時用 satori 排版成 SVG、@resvg/resvg-js 轉 PNG——不需要瀏覽器。
// 配色照 make-og-image.mjs（紙張模式實際色碼）；右下角的角色組（地面線＋三個角色）見 og-mascots.mjs；改那邊的配色要同步改這裡。
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { SITE_TITLE } from '../consts.ts';
import { layoutMascots, loadMascotSizes, mascotDataUri } from './og-mascots.mjs';
import { fontsFor, glyphEm, hasGlyph } from './og-fonts.mjs';
import { cleanTitle, wrapTitle } from './og-text.mjs';

export const OG_W = 1200;
export const OG_H = 630;
const C = { hero: '#2f7d73', heroInk: '#fffaf0', bg: '#f5eee0', ink: '#2e2a24', soft: '#6b6356', mark: '#ffe08a', acc: '#2f7d73', acc2: '#e9a23b' };
const FONT_SIZE = 64;
const LINE_HEIGHT = 1.3;
const PAD_X = 88;
const TITLE_WIDTH = OG_W - PAD_X * 2;
const MAX_LINES = 3;
const PAD_TOP = 60;
const SITE_LINE_H = 40; // 站名那行（字級 32、行高 1.25）
const BAR_GAP = 26; // 站名到橘色短線
const BAR_H = 8;
const TITLE_GAP = 22; // 短線到標題
const DOMAIN = 'chungyuluo.com';


/** 缺字比例超過這個值就整張退回站名卡：標題被吃掉一成以上的字，剩下的多半讀不通，不如不假裝是標題（少量缺字則拿掉並收合空白） */
export const MAX_MISSING_RATIO = 0.2;
/** 排版用字寬的安全係數：字型字寬加上 1% 餘裕（字距微調、取整），行寬永遠留一點空 */
const WIDTH_SAFETY = 1.01;

/** 組合記號（重音等） @param {string} ch */
const isMark = (ch) => /\p{M}/u.test(ch);

/** 不能拆成「字母＋重音」的歐文字母，改用慣用的拉丁寫法（Łódź→Lodz） */
const LATIN_FOLD = /** @type {Record<string, string>} */ ({ Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ø: 'O', ø: 'o', ı: 'i', ß: 'ss', Æ: 'AE', æ: 'ae', Œ: 'OE', œ: 'oe' });

/**
 * 字型沒有的字先試「拆掉重音」（ğ→g、ü→u），還是畫不出來才算缺字。
 * @param {string} ch @returns {string | null} 可畫的替代字串；null＝缺字
 */
function drawable(ch) {
	if (/\s/.test(ch) || hasGlyph(/** @type {number} */ (ch.codePointAt(0)))) return ch;
	// 只拆字母：符號拆掉組合記號會改變意思（∉ 是 ∈ 加一條斜線，拆了就從「不屬於」變成「屬於」），寧可當缺字拿掉
	if (!/\p{L}/u.test(ch)) return null;
	const base = LATIN_FOLD[ch] ?? Array.from(ch.normalize('NFKD')).filter((c) => !isMark(c)).join('');
	if (base && base !== ch && Array.from(base).every((c) => hasGlyph(/** @type {number} */ (c.codePointAt(0))))) return base;
	return null;
}

/**
 * 分析標題：以字型檔實際字形表為準，字型畫不出來的字（會是缺字方塊）拿掉；缺字比例超過門檻或全拿光則退回站名。
 * @param {string} title
 * @returns {{ text: string, missing: string[], fallback: boolean }} missing：被拿掉的字（缺字清單）
 */
export function analyzeTitle(title) {
	const t = cleanTitle(title);
	/** @type {string[]} */
	const missing = [];
	let kept = '';
	let visible = 0;
	for (const ch of Array.from(t)) {
		if (!/\s/.test(ch)) visible++;
		const d = drawable(ch);
		if (d === null) missing.push(ch);
		else kept += d;
	}
	const text = cleanTitle(kept);
	if (!text || missing.length > visible * MAX_MISSING_RATIO) return { text: SITE_TITLE, missing, fallback: true };
	return { text, missing, fallback: false };
}

/** 把標題裡字型沒有的字拿掉（不畫缺字方塊）；全拿光或缺太多就用站名 @param {string} title */
export function renderableTitle(title) {
	return analyzeTitle(title).text;
}

/**
 * 標題用的字寬（單位：em）：字型實際字寬，量不到（不該發生）當 1 個字寬
 * @param {string} ch
 */
const measureBold = (ch) => (glyphEm(/** @type {number} */ (ch.codePointAt(0)), 700) ?? 1) * WIDTH_SAFETY;

/** @param {string} title @returns {string[]} 實際會畫出來的標題行 */
export function titleLines(title) {
	return wrapTitle(renderableTitle(title), { maxWidth: TITLE_WIDTH, fontSize: FONT_SIZE, maxLines: MAX_LINES, measure: measureBold });
}

/** 版面幾何（測試與排版共用；改這裡就改了圖） */
/** 標題區外框（三行滿載時的高度；標題再短，這塊空間也留著）。角色組一定在它的下方 */
const TITLE_BOX = { x: PAD_X, y: PAD_TOP + SITE_LINE_H + BAR_GAP + BAR_H + TITLE_GAP, w: TITLE_WIDTH, h: FONT_SIZE * LINE_HEIGHT * MAX_LINES };

export const GEOMETRY = { TITLE_BOX, FONT_SIZE, LINE_HEIGHT, PAD_X, TITLE_WIDTH, MAX_LINES, mascots: { right: 96, groundY: 526, tallest: 108, ground: '#f2e6cf' } };

/** 角色組的版面外框（地面線與三個角色），供排版與測試共用；缺角色圖檔時丟錯 */
export async function mascotLayout() {
	return layoutMascots(await loadMascotSizes(), GEOMETRY.mascots);
}

/** @param {string} title 文章標題；回傳 PNG @returns {Promise<Buffer>} */
export async function renderOgPng(title) {
	const lines = titleLines(title);
	const cast = await mascotLayout();
	const uris = await Promise.all(cast.items.map((i) => mascotDataUri(i, 2)));
	const fixed = `${SITE_TITLE}${DOMAIN}`;
	const { fonts, stacks } = fontsFor(lines.join('') + fixed, [
		{ weight: 700, families: ['ZenMaru', 'NotoTC'] },
		{ weight: 400, families: ['NotoTC'] },
	]);
	const [bold, regular] = stacks;
	/** @param {string} t @param {Record<string, any>} style */
	const div = (t, style) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: t } });
	const tree = {
		type: 'div',
		props: {
			style: { display: 'flex', position: 'relative', width: OG_W, height: OG_H, background: C.hero, color: C.heroInk, fontFamily: bold, overflow: 'hidden' },
			children: [
				{
					type: 'div',
					props: {
						style: { display: 'flex', flexDirection: 'column', padding: `${PAD_TOP}px ${PAD_X}px 0` },
						children: [
							div(SITE_TITLE, { fontSize: 32, lineHeight: 1.25, height: SITE_LINE_H, fontWeight: 700, letterSpacing: '0.03em', opacity: 0.9 }),
							div('', { width: 72, height: BAR_H, borderRadius: 4, background: C.acc2, marginTop: BAR_GAP }),
							{
								type: 'div',
								props: {
									style: { display: 'flex', flexDirection: 'column', marginTop: TITLE_GAP, width: TITLE_WIDTH, height: FONT_SIZE * LINE_HEIGHT * MAX_LINES, overflow: 'hidden' },
									children: lines.map((l) => div(l, { fontSize: FONT_SIZE, fontWeight: 700, lineHeight: LINE_HEIGHT, whiteSpace: 'pre', width: TITLE_WIDTH, overflow: 'hidden' })),
								},
							},
						],
					},
				},
				{
					type: 'div',
					props: {
						style: { display: 'flex', alignItems: 'center', position: 'absolute', left: 0, bottom: 0, width: OG_W, height: 92, padding: `0 ${PAD_X}px`, background: C.bg, color: C.soft, fontSize: 28, fontFamily: regular, fontWeight: 400 },
						children: DOMAIN,
					},
				},
				div('', { position: 'absolute', left: cast.line.x, top: cast.line.y, width: cast.line.w, height: cast.line.h, borderRadius: cast.line.h / 2, background: GEOMETRY.mascots.ground }),
				...cast.items.map((it, n) => ({ type: 'img', props: { src: uris[n], width: it.w, height: it.h, style: { position: 'absolute', left: it.x, top: it.y } } })),
			],
		},
	};
	const svg = await satori(/** @type {any} */ (tree), { width: OG_W, height: OG_H, fonts });
	return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: OG_W } }).render().asPng());
}
