// @ts-check
// 分享圖上的角色組：一條短短的地面線，上面站三個角色（m4 橘色笑咪咪的人最大、p1 珍珠小、a1 酪梨中）。
// 圖檔從 public/mascot/ 讀（不複製第二份），建置時用 sharp 縮成 PNG 再嵌入——satori 與 resvg 都不吃 webp。
// 版面（layoutMascots）是純函式：吃圖檔寬高、回傳每個角色與地面線的外框，測試與兩支產圖程式共用。
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import sharp from 'sharp';

// 建置與產圖腳本都從專案根目錄跑（打包後 import.meta.url 不在原始碼目錄，所以用 cwd）
export const MASCOT_DIR = join(process.cwd(), 'public/mascot');

/** 由左到右的順序、相對身高（以 m4＝1）、腳底落差（正＝腳比地面線低一點點，負＝浮起；單位＝m4 身高的比例）、與前一位的間距（m4 身高的比例） */
export const CAST = [
	{ id: 'm4', dir: '', height: 1, drop: 0, gap: 0 },
	{ id: 'p1', dir: 'night', height: 0.38, drop: 0.02, gap: 0.1 },
	{ id: 'a1', dir: 'night', height: 0.66, drop: -0.025, gap: 0.14 },
];
/** 地面線：兩端比角色組多出來的長度、粗細（相對 m4 身高） */
const LINE_OVER = 0.12;
const LINE_THICK = 0.028;

/** @param {string} id */
// 底色是深綠，近黑筆跡看不清：p1、a1 用 night/ 底下同尺寸的夜間版（只把近黑筆跡換成暖淺色，不加濾鏡）；m4 是橘色、沒有近黑筆跡，用原圖
const fileOf = (id, dir = MASCOT_DIR) => join(dir, CAST.find((c) => c.id === id)?.dir ?? '', `${id}.webp`);

/**
 * 讀三個角色的圖檔尺寸；缺任何一個就丟錯、訊息說出是哪個。 @param {string} [dir] 角色圖目錄（測試用，預設 public/mascot）
 * @returns {Promise<Record<string, { w: number, h: number }>>}
 */
export async function loadMascotSizes(dir = MASCOT_DIR) {
	/** @type {Record<string, { w: number, h: number }>} */
	const out = {};
	for (const { id } of CAST) {
		const f = fileOf(id, dir);
		if (!existsSync(f)) throw new Error(`分享圖需要的角色圖檔不存在：${relative(process.cwd(), f).replace(/\\/g, '/')}`);
		const m = await sharp(readFileSync(f)).metadata();
		if (!m.width || !m.height) throw new Error(`分享圖需要的角色圖檔讀不出尺寸：${relative(process.cwd(), f).replace(/\\/g, '/')}`);
		out[id] = { w: m.width, h: m.height };
	}
	return out;
}

/**
 * 角色組版面。座標是整張圖（左上角為原點）的像素。
 * @param {Record<string, { w: number, h: number }>} sizes loadMascotSizes() 的結果
 * @param {{ right: number, groundY: number, tallest: number }} opts right＝組的右緣離圖右邊的距離；groundY＝地面線中心的 y；tallest＝m4 的身高（px）
 * @returns {{ items: { id: string, x: number, y: number, w: number, h: number }[], line: { x: number, y: number, w: number, h: number }, box: { x: number, y: number, w: number, h: number } }}
 */
export function layoutMascots(sizes, { right, groundY, tallest }) {
	const thick = Math.max(2, Math.round(tallest * LINE_THICK));
	const lineY = Math.round(groundY - thick / 2);
	let cursor = 0;
	const raw = CAST.map((c) => {
		const h = Math.round(tallest * c.height);
		const s = sizes[c.id];
		const w = Math.round((h * s.w) / s.h);
		cursor += Math.round(tallest * c.gap);
		const x = cursor;
		cursor += w;
		return { id: c.id, w, h, x, y: Math.round(groundY - h + tallest * c.drop) };
	});
	const groupW = cursor;
	const over = Math.round(tallest * LINE_OVER);
	const lineW = groupW + over * 2;
	const left = 1200 - right - groupW; // 組的左緣
	const items = raw.map((r) => ({ ...r, x: left + r.x }));
	const line = { x: left - over, y: lineY, w: lineW, h: thick };
	const top = Math.min(...items.map((i) => i.y));
	const bottom = Math.max(line.y + line.h, ...items.map((i) => i.y + i.h));
	return { items, line, box: { x: line.x, y: top, w: lineW, h: bottom - top } };
}

/**
 * 角色圖縮成指定高度的 PNG，回傳 data URI（建置時才產生，不進原始碼）。
 * @param {{ id: string, h: number }} item @param {number} [scale] 輸出倍率（預設 1）
 */
export async function mascotDataUri(item, scale = 1) {
	const buf = await sharp(readFileSync(fileOf(item.id))).resize({ height: Math.round(item.h * scale), fit: 'inside' }).png().toBuffer();
	return `data:image/png;base64,${buf.toString('base64')}`;
}
