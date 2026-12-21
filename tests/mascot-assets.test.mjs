// 進 repo 的吉祥物圖檔：不帶 EXIF（拍到的環境、位置不外流）、不帶 ICC／XMP 以外的多餘中繼資料；首頁的圖加起來不超過預算。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const DIR = new URL('../public/mascot/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.webp'));

test('public/mascot 的每張圖都沒有 EXIF／XMP', async () => {
	assert.ok(files.length >= 9);
	for (const f of files) {
		const m = await sharp(fileURLToPath(new URL(f, DIR))).metadata();
		assert.equal(m.exif, undefined, f + ' 有 EXIF');
		assert.equal(m.xmp, undefined, f + ' 有 XMP');
	}
});

test('首頁整張畫＋頁首小圖的位元組在 300KB 內', () => {
	const home = ['cloud', 'balloonL', 'balloonR', 'grass', 'house', 'orange', 'pink', 'green', 'homefig'];
	const total = home.reduce((a, n) => a + statSync(new URL(n + '.webp', DIR)).size, 0);
	assert.ok(total <= 300 * 1024, '首頁多出 ' + total + ' 位元組');
});
