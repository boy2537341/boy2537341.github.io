// @ts-check
// 分享圖上的標題排版（純函式，不碰字型檔）：清理字串、換行、最多 N 行、超過加刪節號。
// 寬度由呼叫端傳入 measure（og-card 傳的是字型實際字寬）；沒傳才用 estimateWidth 的粗估（只給單元測試與沒有字型的場合）。
// 保險：排好的每一行都再用同一把尺量一次，超過可用寬度就從行尾去字，保證不靠版面的 overflow:hidden 靜默切字。

/** 不該出現在行首的標點（行首遇到就把上一行最後一個字一起帶下來） */
const NO_LINE_START = new Set(Array.from('，。、．；：？！）」』】》〉…—,.;:?!)]}'));

/** 破折號、刪節號：中文字型裡接近 1 個字寬，而且本身就是不可分的單位（——、……連著畫成一條線） */
const WIDE_PUNCT = /[\u2014\u2015\u2025\u2026]/;

/**
 * 粗估寬度（沒有字型可量時用）
 * @param {string} ch 單一字元（code point）；回傳寬度（單位：字寬 em）
 */
export function estimateWidth(ch) {
	if (/\s/.test(ch)) return 0.32;
	if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F\uAC00-\uD7AF]/.test(ch) || WIDE_PUNCT.test(ch)) return 1;
	if (/[A-Z]/.test(ch)) return 0.8;
	if (/[a-z]/.test(ch)) return 0.62;
	if (/[0-9]/.test(ch)) return 0.62;
	return 0.5;
}

/**
 * 去掉標題裡渲染不出來的東西：emoji 與其黏著符號、控制字元；空白折成一個空格。
 * （字型沒有 emoji，硬畫會出現缺字方塊，所以直接拿掉。）
 * @param {string} s
 */
export function cleanTitle(s) {
	return s
		.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0e\ufe0f\u20e3]/gu, '')
		.replace(/[\p{Cc}\p{Cf}]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

/** 拆成不可分的單位：英文單字（連續非空白、非中日文）一個單位，中日文每字一個單位，空白單獨一個 */
/** @param {string} s */
function units(s) {
	const out = /** @type {string[]} */ ([]);
	let word = '';
	const flush = () => {
		if (word) out.push(word);
		word = '';
	};
	for (const ch of Array.from(s)) {
		if (/\s/.test(ch)) {
			flush();
			out.push(' ');
		} else if (estimateWidth(ch) === 1) {
			// 中日文、全形標點、破折號與刪節號：每個字自成一個單位（可在任一字之間換行）
			flush();
			out.push(ch);
		} else word += ch;
	}
	flush();
	return out;
}

/**
 * @param {string} s
 * @param {number} fontSize
 * @param {(ch: string) => number} measure
 */
function widthOf(s, fontSize, measure) {
	let w = 0;
	for (const ch of Array.from(s)) w += measure(ch);
	return w * fontSize;
}

/**
 * 把標題排成最多 maxLines 行。超過就把最後一行截到放得下「…」為止。
 * @param {string} text
 * @param {{ maxWidth: number, fontSize: number, maxLines?: number, measure?: (ch: string) => number }} opts
 * @returns {string[]}
 */
export function wrapTitle(text, { maxWidth, fontSize, maxLines = 3, measure = estimateWidth }) {
	const clean = cleanTitle(text);
	if (!clean) return [];
	const w = (/** @type {string} */ s) => widthOf(s, fontSize, measure);
	// 最後一道保險：成行後再量一次，超寬就從行尾去字（有刪節號的行保住刪節號）
	const fit = (/** @type {string} */ line) => {
		const chars = Array.from(line);
		const ell = chars[chars.length - 1] === '…';
		while (chars.length > 1 && w(chars.join('')) > maxWidth) {
			if (ell) chars.splice(chars.length - 2, 1);
			else chars.pop();
		}
		return chars.join('');
	};
	/** @type {string[]} */
	const lines = [];
	let cur = '';
	const push = () => {
		lines.push(cur.replace(/\s+$/, ''));
		cur = '';
	};
	for (const u of units(clean)) {
		if (u === ' ' && cur === '') continue;
		if (w(cur + u) <= maxWidth) {
			cur += u;
			continue;
		}
		if (u === ' ') {
			push();
			continue;
		}
		if (cur !== '' && w(u) <= maxWidth) {
			// 行首禁則：這個單位是不能放行首的標點時，把上一行最後一個字一起帶下來
			let carry = '';
			if (NO_LINE_START.has(u) && Array.from(cur).length > 1) {
				const arr = Array.from(cur.replace(/\s+$/, ''));
				carry = /** @type {string} */ (arr.pop());
				cur = arr.join('');
			}
			push();
			cur = carry + u;
			continue;
		}
		// 單一英文單字比一行還長：逐字硬切
		if (cur !== '') push();
		for (const ch of Array.from(u)) {
			if (w(cur + ch) > maxWidth && cur !== '') push();
			cur += ch;
		}
	}
	if (cur.trim() !== '') push();
	const kept = lines.slice(0, maxLines);
	if (lines.length <= maxLines) return kept.map(fit);
	let last = Array.from(kept[maxLines - 1]);
	while (last.length > 0 && w(last.join('') + '…') > maxWidth) last.pop();
	// 刪節號前的結尾空白、逗號句號不留
	const body = last.join('').replace(/[\s，。、．；：,.;:]+$/u, '');
	kept[maxLines - 1] = body + '…';
	return kept.map(fit);
}
