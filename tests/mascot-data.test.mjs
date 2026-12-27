// 吉祥物資料（src/data/mascots.ts，唯一來源）的一致性：圖檔存在、寬高與實際檔案相符、夜間圖同尺寸、id 不重複、欄位齊全、首頁站位合理。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { CHARACTERS_PATH, CREDIT, CREDIT_LINK, GALLERY, GALLERY_INTRO, GALLERY_MAX_H, GALLERY_MOVES, GALLERY_NOTE, sectionScale, DEFAULT_CHARACTER, FAMILIES, HOME_GALLERY, HOME_SCENE, MASCOTS, ORIGINS, PEEK, getMascot, sceneLayers } from '../src/data/mascots.ts';

const file = (src) => fileURLToPath(new URL('../public' + src, import.meta.url));

test('每個角色的圖檔存在、寬高與實際檔案相符；夜間圖存在且同尺寸', async () => {
	assert.ok(MASCOTS.length >= 25);
	for (const m of MASCOTS) {
		assert.ok(m.src.startsWith('/mascot/') && m.src.endsWith('.webp'), `${m.id} 圖檔路徑`);
		assert.ok(existsSync(file(m.src)), `${m.id} 圖檔不存在：${m.src}`);
		const meta = await sharp(file(m.src)).metadata();
		assert.equal(m.w, meta.width, `${m.id} 寬`);
		assert.equal(m.h, meta.height, `${m.id} 高`);
		if (m.night) {
			assert.ok(m.night.startsWith('/mascot/night/') && m.night.endsWith('.webp'), `${m.id} 夜間圖路徑`);
			const n = await sharp(file(m.night)).metadata();
			assert.equal(n.width, meta.width, `${m.id} 夜間圖寬`);
			assert.equal(n.height, meta.height, `${m.id} 夜間圖高`);
		}
	}
});

test('站在線上的角色都有夜間圖；origin 分得出原作與仿作（珍珠、酪梨是仿作）', () => {
	const standing = MASCOTS.filter((m) => !m.scenePos);
	for (const m of standing) {
		assert.ok(m.night, `${m.id} 缺夜間圖`);
		assert.ok(ORIGINS.includes(m.origin), `${m.id} origin`);
	}
	const imitation = MASCOTS.filter((m) => m.origin === 'imitation').map((m) => m.id).sort();
	assert.deepEqual(imitation, ['a1', 'p1', 'p2']);
	for (const id of ['b1', 'm2', 'm3', 'm4', 'm5', 'wave']) assert.equal(getMascot(id).origin, 'kid', id);
	assert.equal(getMascot('b1').family, 'crayon');
	for (const id of ['m2', 'm3', 'm4', 'm5']) assert.equal(getMascot(id).family, 'glitter', id);
});

test('id 不重複、家族在已知清單內、每個角色都有 label', () => {
	const ids = MASCOTS.map((m) => m.id);
	assert.equal(new Set(ids).size, ids.length, 'id 重複');
	assert.deepEqual([...FAMILIES].sort(), ['bunny', 'castle', 'crayon', 'critter', 'garden', 'glitter', 'penguin', 'recent', 'shape', 'whiteboard']);
	for (const m of MASCOTS) {
		assert.match(m.id, /^[A-Za-z][\w-]*$/, m.id);
		assert.ok(FAMILIES.includes(m.family), `${m.id} 的家族 ${m.family}`);
		assert.ok(m.label.trim().length > 0, `${m.id} 缺 label`);
		assert.ok(['still', 'fig', 'bal', undefined].includes(m.kind), `${m.id} kind`);
		assert.ok(['go', 'nod', 'hi', 'duck', undefined].includes(m.anim), `${m.id} anim`);
	}
	assert.equal(new Set(MASCOTS.map((m) => m.src)).size, MASCOTS.length, '兩個角色共用同一張圖');
});

test('預設角色存在；沒指定或指定不存在的 id 都退回預設', () => {
	assert.equal(getMascot(DEFAULT_CHARACTER).id, DEFAULT_CHARACTER);
	assert.equal(getMascot('不存在').id, DEFAULT_CHARACTER);
	assert.equal(getMascot('p1').id, 'p1');
});

test('首頁「小畫家的作品」：介紹句旁站的是 Q 版且標明 AI 畫的；下面三張全是她的原作、名稱與媒材齊全、只有一張整張畫', () => {
	const g = HOME_GALLERY;
	assert.equal(g.title, '小畫家的作品');
	assert.equal(g.intro, '這些小人，都是我女兒珍珠畫的。');
	assert.equal(g.host.id, 'p1');
	assert.equal(getMascot(g.host.id).origin, 'imitation', '站在介紹句旁的是仿作');
	assert.equal(g.host.note, '旁邊這位是珍珠的 Q 版，AI 照她的畫法畫的。');
	assert.ok(g.host.hm >= 44 && g.host.hm <= g.host.h, '手機高度');
	assert.equal(g.works.length, 3);
	const ids = new Set(MASCOTS.map((m) => m.id));
	for (const w of g.works) {
		assert.ok(w.name.trim() && w.medium.trim(), '名稱與媒材');
		assert.doesNotMatch(w.name + w.medium, /\d{4}/, '年份沒有紀錄就不寫');
		if (w.id) {
			assert.ok(ids.has(w.id), w.id + ' 不存在');
			assert.equal(getMascot(w.id).origin, 'kid', w.id + ' 必須是她畫的');
		}
	}
	assert.equal(g.works.filter((w) => !w.id).length, 1, '整張畫只放一張');
	assert.ok(sceneLayers().every((l) => l.origin === 'kid'), '整張畫的每一層都是她畫的');
});

test('卡片探頭：m3、露出的高度小於身高、只有一張卡', () => {
	assert.equal(PEEK.id, 'm3');
	assert.ok(PEEK.show > 0 && PEEK.show < PEEK.h);
	assert.ok(Number.isInteger(PEEK.cardIndex) && PEEK.cardIndex >= 0);
});

test('頁尾說明一句', () => {
	assert.equal(CREDIT, '站上的小人是家裡的小朋友畫的；Q 版的珍珠和酪梨是照她的畫法另外畫的。');
});

test('整張畫場景資料仍在（獨立頁面之後用）：位置在畫內、可點的有 label、人只在 fig 上', () => {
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

test('角色頁分區：順序固定、角色都存在且只出現一次、家族與分區相符、都有圖說與夜間圖、都是原作', () => {
	assert.equal(GALLERY_INTRO, '這些角色都是家裡的小朋友畫的。點一下，他們會動。');
	assert.deepEqual(GALLERY.map((s) => s.title), ['蠟筆家族', '亮粉家族', '白板上的朋友', '兔子們', '新來的朋友', '企鵝和雪人', '小動物們', '花和天空', '愛心城堡', '三角形和機器人', '她的一張畫']);
	assert.deepEqual(GALLERY.map((s) => s.ids?.length ?? 'scene'), [6, 9, 7, 4, 6, 8, 8, 5, 9, 8, 'scene']);
	assert.equal(GALLERY.filter((s) => s.scene).length, 1);
	assert.equal(GALLERY.at(-1).scene, true);
	const all = GALLERY.flatMap((s) => s.ids ?? []);
	assert.equal(new Set(all).size, all.length, '同一個角色放了兩次');
	const fam = { crayon: 'crayon', glitter: 'glitter', whiteboard: 'whiteboard', bunny: 'bunny', recent: 'recent', penguin: 'penguin', critter: 'critter', garden: 'garden', castle: 'castle', shape: 'shape' };
	for (const s of GALLERY.filter((s) => s.ids)) {
		assert.ok(s.blurb.length > 0);
		for (const id of s.ids) {
			const m = getMascot(id);
			assert.equal(m.id, id, id + ' 不存在');
			assert.equal(m.family, fam[s.id], `${id} 家族`);
			assert.ok(m.caption && m.night, `${id} 圖說或夜間圖`);
			assert.equal(m.origin, 'kid', id + ' 是原作');
		}
	}
});

test('角色頁的小動作：每個角色都指定一種、沒有多的；每一類都有人用；同一區相鄰兩位不一樣', () => {
	assert.deepEqual([...new Set(Object.values(GALLERY_MOVES))].sort(), ['mv-blink', 'mv-breathe', 'mv-float', 'mv-jump', 'mv-peek', 'mv-spin', 'mv-sway', 'mv-walk', 'mv-grow', 'mv-heartup', 'mv-bow', 'mv-door', 'mv-toss', 'mv-wave', 'mv-handstand', 'mv-look', 'mv-beat', 'mv-puff', 'mv-flip', 'mv-tumble', 'mv-roll', 'mv-lift', 'mv-march', 'mv-trot', 'mv-zoom'].sort());
	const ids = GALLERY.flatMap((s) => s.ids ?? []);
	assert.deepEqual(Object.keys(GALLERY_MOVES).sort(), [...ids].sort());
	for (const s of GALLERY.filter((s) => s.ids)) for (let i = 1; i < s.ids.length; i++) assert.notEqual(GALLERY_MOVES[s.ids[i]], GALLERY_MOVES[s.ids[i - 1]], `${s.ids[i - 1]}、${s.ids[i]} 動作一樣`);
});

test('新畫裡取下來的角色：24 位，各標得出出自哪張新畫，圖說不與其他角色重複', () => {
	const added = MASCOTS.filter((m) => m.from);
	assert.equal(added.length, 24);
	for (const m of added) {
		assert.ok(HOME_GALLERY.more.some((w) => w.src === m.from), m.id + ' 的出處不在新畫裡');
		assert.equal(MASCOTS.filter((o) => o.caption === m.caption).length, 1, m.id + ' 圖說重複');
	}
});

test('取自不公開的畫的角色：26 位，不帶畫名與出處、圖說不重複；整幅仍只有 16 張', () => {
	const hidden = MASCOTS.filter((m) => m.fromHidden);
	assert.deepEqual(hidden.map((m) => m.id).sort(), ['s25', 's26', 's27', 's28', 's29', 's30', 's31', 'heart-castle', 'heart-hat', 'feather-hat', 'door-kid', 'big-hair', 'sunny-hair', 'top-knot', 'sleepy-glasses', 'two-hearts', 'fuzzy-triangle', 'smiling-triangle', 'big-blue-triangle', 'tiny-blue-triangle', 'little-box', 'orange-loops', 'yellow-robot', 'pink-robot', 'fluffy-horse', 'rocket-fish'].sort());
	for (const m of hidden) {
		assert.equal(m.from, undefined, m.id + ' 不能寫出處');
		assert.equal(MASCOTS.filter((o) => o.caption === m.caption).length, 1, m.id + ' 圖說重複');
	}
	assert.equal(HOME_GALLERY.more.length, 16);
});

test('角色頁縮放：區內最高的剛好到上限、其他同一倍率；手機上限比桌機小', () => {
	assert.ok(GALLERY_MAX_H.phone < GALLERY_MAX_H.desktop);
	for (const s of GALLERY.filter((s) => s.ids)) {
		const k = sectionScale(s.ids, GALLERY_MAX_H.desktop);
		const tallest = Math.max(...s.ids.map((id) => getMascot(id).h * k));
		assert.ok(Math.abs(tallest - GALLERY_MAX_H.desktop) < 0.01, s.id);
	}
});

test('角色頁尾註記與入口：珍珠和酪梨（仿作）、頁尾連結文字在說明句裡、路徑是 /characters/', () => {
	assert.deepEqual(GALLERY_NOTE.ids, ['p1', 'a1']);
	for (const id of GALLERY_NOTE.ids) assert.equal(getMascot(id).origin, 'imitation');
	assert.equal(GALLERY_NOTE.text, 'Q 版的珍珠和酪梨不是她畫的，是照她的畫法另外畫的。');
	assert.ok(CREDIT.includes(CREDIT_LINK));
	assert.equal(CHARACTERS_PATH, '/characters/');
});

test('分兩層的角色：上層圖（白天、夜間）都在、和底層同尺寸', async () => {
	const { default: sharp } = await import('sharp');
	const layered = MASCOTS.filter((m) => m.part);
	assert.equal(layered.length, 8);
	for (const m of layered) {
		for (const src of [m.part.src, m.part.night]) {
			const meta = await sharp(fileURLToPath(new URL('../public' + src, import.meta.url))).metadata();
			assert.deepEqual([meta.width, meta.height], [m.w, m.h], src);
		}
	}
});
