// 進 repo 的吉祥物圖檔：不帶 EXIF（拍到的環境、位置不外流）、不帶 ICC／XMP 以外的多餘中繼資料；首頁的圖加起來不超過預算。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { HOME_GALLERY } from '../src/data/mascots.ts';

const DIR = new URL('../public/mascot/', import.meta.url);
const list = (d) => readdirSync(d).filter((f) => f.endsWith('.webp')).map((f) => fileURLToPath(new URL(f, d)));
const files = [...list(DIR), ...list(new URL('night/', DIR))];

test('public/mascot（含 night/）的每張圖都沒有 EXIF／XMP／ICC', async () => {
	assert.ok(files.length >= 45);
	for (const f of files) {
		const m = await sharp(f).metadata();
		assert.equal(m.exif, undefined, f + ' 有 EXIF');
		assert.equal(m.xmp, undefined, f + ' 有 XMP');
		assert.equal(m.icc, undefined, f + ' 有 ICC');
	}
});

test('整張畫場景＋頁首小圖的位元組在 300KB 內（場景之後搬去獨立頁面）', () => {
	const home = ['cloud', 'balloonL', 'balloonR', 'grass', 'house', 'orange', 'pink', 'green', 'homefig'];
	const total = home.reduce((a, n) => a + statSync(new URL(n + '.webp', DIR)).size, 0);
	assert.ok(total <= 300 * 1024, '首頁多出 ' + total + ' 位元組');
});

test('首頁線上的小人（白天版）加起來在 340KB 內；夜間版不在首屏（lazy）所以不計', () => {
	const home = ['m2', 'b1', 'p1', 'a1', 'm4', 'm3', 'homefig'];
	const total = home.reduce((a, n) => a + statSync(new URL(n + '.webp', DIR)).size, 0);
	assert.ok(total <= 340 * 1024, '首頁多出 ' + total + ' 位元組');
});

test('每張白天圖都有同名的夜間圖（整張畫的雲草房子氣球除外，它們留在自己的紙色卡片上），反過來也是', () => {
	const scene = ['cloud', 'grass', 'house', 'balloonL', 'balloonR'];
	const day = readdirSync(DIR).filter((f) => f.endsWith('.webp') && !scene.includes(f.replace('.webp', ''))).sort();
	const night = readdirSync(new URL('night/', DIR)).filter((f) => f.endsWith('.webp')).sort();
	assert.deepEqual(night, day);
});

test('首頁收合區的新畫（public/art）：與資料一一對應、寬高相符、沒有 EXIF／XMP／ICC、每張 ≤100KB', async () => {
	const dir = new URL('../public/art/', import.meta.url);
	const names = readdirSync(dir).sort();
	assert.deepEqual(HOME_GALLERY.more.map((w) => w.src.replace('/art/', '')).sort(), names);
	for (const w of HOME_GALLERY.more) {
		const f = fileURLToPath(new URL('..' + w.src, dir));
		const m = await sharp(f).metadata();
		assert.deepEqual([m.width, m.height], [w.w, w.h], w.src + ' 寬高');
		for (const k of ['exif', 'xmp', 'icc', 'iptc']) assert.equal(m[k], undefined, w.src + ' 有 ' + k);
		assert.ok(statSync(f).size <= 100 * 1024, w.src + ' 太大');
		assert.ok(w.name.trim() && w.medium.trim(), w.src + ' 名稱與媒材');
	}
});
