// @ts-check
// 字型檔的實際字形表（cmap）與字寬（hmtx）。不新增相依：@fontsource 的 .woff 只是「每張表各自 zlib 壓縮」的 sfnt 容器，
// 這裡直接解開讀 cmap（格式 4、12）、head、hhea、hmtx。
// 為什麼不用 @fontsource CSS 的 unicode-range 判斷有沒有字：range 比字型實際有的字寬，通過的字 satori 找不到字形就畫缺字方塊。
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** @typedef {{ unitsPerEm: number, glyphIds: Map<number, number>, advance: (gid: number) => number }} FontInfo */
/** @type {Map<string, FontInfo>} */
const cache = new Map();

/** @param {Buffer} buf @returns {Map<string, Buffer>} */
function woffTables(buf) {
	if (buf.toString('latin1', 0, 4) !== 'wOFF') throw new Error('不是 WOFF 檔');
	const n = buf.readUInt16BE(12);
	/** @type {Map<string, Buffer>} */
	const out = new Map();
	for (let i = 0; i < n; i++) {
		const o = 44 + i * 20;
		const tag = buf.toString('latin1', o, o + 4);
		const off = buf.readUInt32BE(o + 4);
		const comp = buf.readUInt32BE(o + 8);
		const orig = buf.readUInt32BE(o + 12);
		const raw = buf.subarray(off, off + comp);
		out.set(tag, comp < orig ? inflateSync(raw) : raw);
	}
	return out;
}

/** @param {Buffer} cmap @returns {Map<number, number>} 碼位 → 字形編號（只收 Unicode 子表；0 號字形＝缺字，不收） */
function parseCmap(cmap) {
	/** @type {Map<number, number>} */
	const map = new Map();
	const n = cmap.readUInt16BE(2);
	for (let i = 0; i < n; i++) {
		const platform = cmap.readUInt16BE(4 + i * 8);
		const encoding = cmap.readUInt16BE(6 + i * 8);
		const off = cmap.readUInt32BE(8 + i * 8);
		if (!(platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)))) continue;
		const format = cmap.readUInt16BE(off);
		if (format === 4) {
			const segX2 = cmap.readUInt16BE(off + 6);
			const endO = off + 14;
			const startO = endO + segX2 + 2;
			const deltaO = startO + segX2;
			const rangeO = deltaO + segX2;
			for (let s = 0; s < segX2 / 2; s++) {
				const end = cmap.readUInt16BE(endO + s * 2);
				const start = cmap.readUInt16BE(startO + s * 2);
				const delta = cmap.readInt16BE(deltaO + s * 2);
				const rangeOffset = cmap.readUInt16BE(rangeO + s * 2);
				for (let c = start; c <= end && c < 0xffff; c++) {
					let g;
					if (rangeOffset === 0) g = (c + delta) & 0xffff;
					else {
						const p = rangeO + s * 2 + rangeOffset + (c - start) * 2;
						if (p + 2 > cmap.length) continue;
						g = cmap.readUInt16BE(p);
						if (g !== 0) g = (g + delta) & 0xffff;
					}
					if (g !== 0) map.set(c, g);
				}
			}
		} else if (format === 12) {
			const groups = cmap.readUInt32BE(off + 12);
			for (let k = 0; k < groups; k++) {
				const go = off + 16 + k * 12;
				const start = cmap.readUInt32BE(go);
				const end = cmap.readUInt32BE(go + 4);
				const gid = cmap.readUInt32BE(go + 8);
				for (let c = start; c <= end; c++) if (gid + (c - start) !== 0) map.set(c, gid + (c - start));
			}
		}
	}
	return map;
}

/** @param {string} file @returns {FontInfo} */
export function fontInfo(file) {
	const hit = cache.get(file);
	if (hit) return hit;
	const t = woffTables(readFileSync(file));
	const need = (/** @type {string} */ tag) => /** @type {Buffer} */ (t.get(tag) ?? (() => { throw new Error(`${file} 缺 ${tag} 表`); })());
	const unitsPerEm = need('head').readUInt16BE(18);
	const hmtx = need('hmtx');
	const numH = need('hhea').readUInt16BE(34);
	const info = {
		unitsPerEm,
		glyphIds: parseCmap(need('cmap')),
		advance: (/** @type {number} */ gid) => hmtx.readUInt16BE(Math.min(gid, numH - 1) * 4),
	};
	cache.set(file, info);
	return info;
}

/**
 * 這個字在這個字型檔裡實際有沒有字形；有的話回傳字寬（單位：em）。
 * @param {string} file @param {number} cp
 * @returns {number | null}
 */
export function glyphAdvanceEm(file, cp) {
	const f = fontInfo(file);
	const gid = f.glyphIds.get(cp);
	return gid === undefined ? null : f.advance(gid) / f.unitsPerEm;
}
