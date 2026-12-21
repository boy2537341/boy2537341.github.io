// 吉祥物資料（src/data/mascots.ts，唯一來源）的一致性：圖檔存在、寬高與實際檔案相符、id 不重複、欄位齊全。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { DEFAULT_CHARACTER, FAMILIES, HOME_SCENE, MASCOTS, getMascot, sceneLayers } from '../src/data/mascots.ts';

const file = (src) => fileURLToPath(new URL('../public' + src, import.meta.url));

test('每個角色的圖檔存在、寬高與實際檔案相符', async () => {
	assert.ok(MASCOTS.length >= 9);
	for (const m of MASCOTS) {
		assert.ok(m.src.startsWith('/mascot/') && m.src.endsWith('.webp'), `${m.id} 圖檔路徑`);
		assert.ok(existsSync(file(m.src)), `${m.id} 圖檔不存在：${m.src}`);
		const meta = await sharp(file(m.src)).metadata();
		assert.equal(m.w, meta.width, `${m.id} 寬`);
		assert.equal(m.h, meta.height, `${m.id} 高`);
	}
});

test('id 不重複、家族在已知清單內、每個角色都有 label', () => {
	const ids = MASCOTS.map((m) => m.id);
	assert.equal(new Set(ids).size, ids.length, 'id 重複');
	assert.deepEqual([...FAMILIES].sort(), ['crayon', 'glitter']);
	for (const m of MASCOTS) {
		assert.match(m.id, /^[A-Za-z][\w-]*$/, m.id);
		assert.ok(FAMILIES.includes(m.family), `${m.id} 的家族 ${m.family}`);
		assert.ok(m.label.trim().length > 0, `${m.id} 缺 label`);
		assert.ok(['still', 'fig', 'bal', undefined].includes(m.kind), `${m.id} kind`);
	}
	assert.equal(new Set(MASCOTS.map((m) => m.src)).size, MASCOTS.length, '兩個角色共用同一張圖');
});

test('預設角色存在；沒指定或指定不存在的 id 都退回預設', () => {
	assert.equal(getMascot(DEFAULT_CHARACTER).id, DEFAULT_CHARACTER);
	assert.equal(getMascot('不存在').id, DEFAULT_CHARACTER);
	assert.equal(getMascot('orange').id, 'orange');
});

test('首頁那張畫由有 scenePos 的角色組成：位置在畫內、可點的有 label、人只在 fig 上', () => {
	const layers = sceneLayers();
	assert.deepEqual(layers.map((l) => l.id), MASCOTS.filter((m) => m.scenePos).map((m) => m.id));
	assert.equal(layers.length, 8);
	assert.ok(HOME_SCENE.aspect > 0 && HOME_SCENE.caption.length > 0);
	for (const l of layers) {
		const p = l.scenePos;
		assert.ok(p.width > 0 && p.left >= 0 && p.left + p.width <= 100.01, `${l.id} 水平超出畫面`);
		assert.ok(p.top >= 0 && p.top < 100, `${l.id} top`);
		if (l.person) assert.ok((l.kind ?? 'fig') === 'fig', `${l.id} person 必須是 fig`);
	}
	assert.ok(layers.some((l) => l.person), '至少有一個人');
});
