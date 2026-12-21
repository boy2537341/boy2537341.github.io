// @ts-check
// 分享圖字型：@fontsource 把中文切成上百塊（unicode-range）。這裡讀各套件的 CSS 對照表，
// 只載入「標題與固定文字實際用到的字」所在的那幾塊（.woff；satori 不吃 woff2），讀過的塊在記憶體快取。
// 字型都是 SIL OFL 1.1。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { glyphAdvanceEm } from './og-glyphs.mjs';

const require = createRequire(import.meta.url);

/** @typedef {{ file: string, ranges: [number, number][] }} Subset */
/** @type {Map<string, Subset[]>} */
const tables = new Map();
/** @type {Map<string, Buffer>} */
const buffers = new Map();

/** @param {string} pkg @param {number} weight */
function table(pkg, weight) {
	const key = `${pkg}/${weight}`;
	const hit = tables.get(key);
	if (hit) return hit;
	const dir = dirname(require.resolve(`@fontsource/${pkg}/package.json`));
	const css = readFileSync(join(dir, `${weight}.css`), 'utf8');
	/** @type {Subset[]} */
	const out = [];
	for (const block of css.split('@font-face').slice(1)) {
		const file = block.match(/url\(\.\/files\/([^)]+?\.woff)\)\s*format\('woff'\)/)?.[1];
		const range = block.match(/unicode-range:\s*([^;]+);/)?.[1];
		if (!file || !range) continue;
		/** @type {[number, number][]} */
		const ranges = range.split(',').map((r) => {
			const [a, b] = r.trim().replace(/^U\+/i, '').split('-');
			return /** @type {[number, number]} */ ([parseInt(a, 16), parseInt(b ?? a, 16)]);
		});
		out.push({ file: join(dir, 'files', file), ranges });
	}
	tables.set(key, out);
	return out;
}

/** @param {string} pkg @param {number} weight @param {number} cp */
function subsetFor(pkg, weight, cp) {
	return table(pkg, weight).find((s) => s.ranges.some(([a, b]) => cp >= a && cp <= b));
}

/** @param {string} file */
function load(file) {
	let b = buffers.get(file);
	if (!b) {
		b = readFileSync(file);
		buffers.set(file, b);
	}
	return b;
}

/** 字型家族順序：先 Zen Maru Gothic（與網站標題一致），它沒有的字退回 Noto Sans TC（網頁也是這個順序） */
export const FAMILIES = /** @type {const} */ ([
	{ pkg: 'zen-maru-gothic', key: 'ZenMaru' },
	{ pkg: 'noto-sans-tc', key: 'NotoTC' },
]);

/**
 * satori 對「同名字型」只會挑其中一個檔，所以每一塊子集給一個獨一無二的名字，
 * 再由 fontFamily 清單（依 FAMILIES 順序）逐字退回。
 * @param {string} text 這張圖會用到的全部文字
 * @param {{ weight: 400 | 700, families: string[] }[]} wants 每組：字重＋要用的家族 key
 * @returns {{ fonts: { name: string, data: Buffer, weight: 400 | 700, style: 'normal' }[], stacks: string[] }}
 *   stacks：與 wants 同順序的 fontFamily 字串
 */
export function fontsFor(text, wants) {
	const cps = new Set(Array.from(text).map((c) => /** @type {number} */ (c.codePointAt(0))));
	cps.add(0x20);
	/** @type {{ name: string, data: Buffer, weight: 400 | 700, style: 'normal' }[]} */
	const fonts = [];
	/** @type {string[]} */
	const stacks = [];
	for (const { weight, families } of wants) {
		/** @type {string[]} */
		const names = [];
		for (const fam of FAMILIES.filter((x) => families.includes(x.key))) {
			const files = new Set();
			for (const cp of cps) {
				const s = subsetFor(fam.pkg, weight, cp);
				if (s) files.add(s.file);
			}
			// 排序讓同一份輸入永遠載入同樣順序（輸出可重現）
			let n = 0;
			for (const file of [...files].sort()) {
				const name = fam.key + weight + '_' + n++;
				fonts.push({ name, data: load(file), weight, style: 'normal' });
				names.push(name);
			}
		}
		stacks.push(names.join(', '));
	}
	return { fonts, stacks };
}

/**
 * 這個字實際用哪個字型畫、字寬多少（單位：em）；兩個家族的字形表（cmap）都沒有 → null（畫出來會是缺字方塊）。
 * 順序與 satori 的 fontFamily 退回順序一致（先 Zen Maru Gothic、再 Noto Sans TC）；只看 fontsFor 實際會載入的那一塊。
 * 以字型檔實際的字形表為準，不看 @fontsource CSS 的 unicode-range（range 比字型實際有的字寬）。
 * @param {number} cp @param {400 | 700} [weight]
 * @returns {number | null}
 */
export function glyphEm(cp, weight = 700) {
	for (const f of FAMILIES) {
		const s = subsetFor(f.pkg, weight, cp);
		if (!s) continue;
		const em = glyphAdvanceEm(s.file, cp);
		if (em !== null) return em;
	}
	return null;
}

/** 字型真的有這個字的字形 @param {number} cp */
export function hasGlyph(cp) {
	return glyphEm(cp, 700) !== null;
}
