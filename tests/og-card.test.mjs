// node --test tests/*.test.mjs
// 逐篇分享圖的單元測試：標題換行／截斷、選圖優先序、草稿不產圖、缺字與 emoji 不炸、輸出尺寸與可重現。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanTitle, estimateWidth, wrapTitle } from '../src/lib/og-text.mjs';
import { autoOgPath, heroUsable, ogTargets, pickOgKind } from '../src/lib/og-pick.mjs';
import { loadMascotSizes, MASCOT_DIR } from '../src/lib/og-mascots.mjs';
import { analyzeTitle, GEOMETRY, MAX_MISSING_RATIO, OG_H, OG_W, renderableTitle, mascotLayout, renderOgPng, titleLines } from '../src/lib/og-card.mjs';
import { fontsFor } from '../src/lib/og-fonts.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(join(ROOT, 'package.json'));
const sharp = req('sharp');
// 獨立的對照組：satori 自帶的字型解析器（@shuding/opentype.js，與 src/lib/og-glyphs.mjs 的 cmap／hmtx 解析各寫各的），
// 直接讀 fontsFor 實際交給 satori 的字型檔，量「這個字到底有沒有字形、畫出來多寬」。
const opentype = req('@shuding/opentype.js');
function oracle(text) {
	const { fonts } = fontsFor(text, [{ weight: 700, families: ['ZenMaru', 'NotoTC'] }]);
	const parsed = fonts.map((f) => opentype.parse(f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength)));
	// 與 satori 的退回順序相同：fonts 依 Zen Maru → Noto 排，取第一個有這個字的
	return (ch) => {
		for (const f of parsed) if (f.charToGlyphIndex(ch) > 0) return f.getAdvanceWidth(ch, GEOMETRY.FONT_SIZE) ;
		return null;
	};
}
/** 這一組行實際畫出來的最寬一行（px）與缺字清單 */
function measureLines(lines) {
	const adv = oracle(lines.join(''));
	const missing = [];
	const widths = lines.map((l) => Array.from(l).reduce((n, ch) => {
		const a = adv(ch);
		if (a === null) { missing.push(ch); return n + GEOMETRY.FONT_SIZE; }
		return n + a;
	}, 0));
	return { widths, missing };
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
const OPT = { maxWidth: 640, fontSize: 64, maxLines: 3 }; // 一行 10 個中文字
const width = (s) => Array.from(s).reduce((n, c) => n + estimateWidth(c), 0) * OPT.fontSize;

test('wrapTitle：短標題一行、中文每行不超寬', () => {
	assert.deepEqual(wrapTitle('短標題', OPT), ['短標題']);
	const lines = wrapTitle('一二三四五六七八九十甲乙丙丁戊己庚辛壬癸', OPT);
	assert.deepEqual(lines, ['一二三四五六七八九十', '甲乙丙丁戊己庚辛壬癸']);
});

test('wrapTitle：最多三行，超過的最後一行以刪節號結尾且不超寬', () => {
	const long = '甲'.repeat(100);
	const lines = wrapTitle(long, OPT);
	assert.equal(lines.length, 3);
	assert.ok(lines[2].endsWith('…'));
	for (const l of lines) assert.ok(width(l) <= OPT.maxWidth, `行寬 ${width(l)}：${l}`);
	// 剛好三行放得下就不加刪節號
	assert.equal(wrapTitle('乙'.repeat(30), OPT).join('').includes('…'), false);
});

test('wrapTitle：英文在空白處換行，單字不拆；超長單字才硬切', () => {
	const lines = wrapTitle('How I Built a Personal AI Butler', { ...OPT, maxWidth: 400, maxLines: 6 });
	for (const l of lines) assert.ok(width(l) <= 400);
	assert.ok(lines.every((l) => !/^\s|\s$/.test(l)));
	assert.equal(lines.join(' '), 'How I Built a Personal AI Butler');
	const hard = wrapTitle('W'.repeat(40), { ...OPT, maxWidth: 400, maxLines: 5 });
	assert.ok(hard.length >= 2);
	for (const l of hard) assert.ok(width(l) <= 400);
});

test('wrapTitle：行首禁則——逗號句號不落在行首', () => {
	const lines = wrapTitle('一二三四五六七八九十，後面的字', OPT);
	assert.ok(!lines[1].startsWith('，'));
	assert.equal(lines.join(''), '一二三四五六七八九十，後面的字');
});

test('wrapTitle：空字串回空陣列；刪節號前不留逗號', () => {
	assert.deepEqual(wrapTitle('   ', OPT), []);
	const lines = wrapTitle('甲'.repeat(29) + '，' + '乙'.repeat(20), OPT);
	assert.ok(!lines[2].endsWith('，…'));
});

test('cleanTitle：拿掉 emoji 與控制字元，空白折成一個', () => {
	assert.equal(cleanTitle('  做好了 🎉  ，\n下一步 👨‍👩‍👧 '), '做好了 ， 下一步');
});

test('選圖優先序：有 jpg／png 封面用封面；沒有且是文章用自動圖；非文章用預設圖', () => {
	assert.equal(pickOgKind({ hero: { format: 'jpg' }, articleId: 'a' }), 'hero');
	assert.equal(pickOgKind({ hero: { format: 'PNG' }, articleId: 'a' }), 'hero');
	assert.equal(pickOgKind({ hero: { format: 'webp' }, articleId: 'a' }), 'auto');
	assert.equal(pickOgKind({ hero: { format: 'svg' }, articleId: 'a' }), 'auto');
	assert.equal(pickOgKind({ hero: undefined, articleId: 'a' }), 'auto');
	assert.equal(pickOgKind({ hero: undefined, articleId: undefined }), 'default');
	assert.equal(pickOgKind({ hero: { format: 'jpg' }, articleId: undefined }), 'hero', '有封面就用，不論是不是文章');
	assert.equal(heroUsable(null), false);
	assert.equal(autoOgPath('x-y'), '/og/x-y.png');
});

test('選圖優先序：shareImage（jpg／png）蓋過封面與自動圖；格式不能用時往下退', () => {
	const png = { format: 'png' };
	assert.equal(pickOgKind({ share: png, hero: { format: 'jpg' }, articleId: 'a' }), 'share');
	assert.equal(pickOgKind({ share: png, hero: undefined, articleId: 'a' }), 'share');
	assert.equal(pickOgKind({ share: { format: 'webp' }, hero: png, articleId: 'a' }), 'hero');
	assert.equal(pickOgKind({ share: { format: 'svg' }, hero: undefined, articleId: 'a' }), 'auto');
});

test('ogTargets：有可用 shareImage 的文章不產圖；沒填或格式不能用的照舊產', () => {
	const post = (id, data) => ({ id, data: { title: `標題${id}`, draft: false, ...data } });
	const out = ogTargets([post('none', {}), post('share', { shareImage: { format: 'png' } }), post('webp-share', { shareImage: { format: 'webp' } })]);
	assert.deepEqual(out.map((t) => t.id), ['none', 'webp-share']);
});

test('ogTargets：草稿與有可用封面圖的文章不產圖', () => {
	const post = (id, data) => ({ id, data: { title: `標題${id}`, ...data } });
	const out = ogTargets([
		post('pub', { draft: false }),
		post('draft', { draft: true }),
		post('hero', { draft: false, heroImage: { format: 'png' } }),
		post('webp-hero', { draft: false, heroImage: { format: 'webp' } }),
	]);
	assert.deepEqual(out.map((t) => t.id), ['pub', 'webp-hero']);
});

test('renderOgPng：1200×630 PNG；同一標題兩次輸出位元組相同', async () => {
	const a = await renderOgPng('從一個 agent 到多個 AI 分工');
	const b = await renderOgPng('從一個 agent 到多個 AI 分工');
	const m = await sharp(a).metadata();
	assert.deepEqual([m.format, m.width, m.height], ['png', OG_W, OG_H]);
	assert.equal([OG_W, OG_H].join('x'), '1200x630');
	assert.equal(sha(a), sha(b));
	assert.notEqual(sha(a), sha(await renderOgPng('另一個標題')));
});

test('缺字不炸：emoji、字型沒有的字拿掉；全拿光退回站名', async () => {
	assert.equal(renderableTitle('完成 🎉 了'), '完成 了');
	assert.equal(renderableTitle('🎉🎉'), '駱忠宇 Chung-Yu Luo');
	// U+10FFFD（私用區）兩個字型都沒有
	assert.equal(renderableTitle('一二三四甲\u{10FFFD}乙'), '一二三四甲乙');
	// 缺字比例超過 20% 整張退回站名（甲＋缺字＋乙＝三分之一缺）
	assert.equal(renderableTitle('甲\u{10FFFD}乙'), '駱忠宇 Chung-Yu Luo');
	for (const t of ['🎉', '甲\u{10FFFD}乙 🎉', '', '   ', '𠮷野家 ☃ ﷽']) {
		const m = await sharp(await renderOgPng(t)).metadata();
		assert.deepEqual([m.width, m.height], [1200, 630], `標題「${t}」`);
	}
});

test('titleLines：實際版型下三行封頂、長標題結尾刪節號', () => {
	const lines = titleLines('字'.repeat(200));
	assert.equal(lines.length, 3);
	assert.ok(lines[2].endsWith('…'));
});

// ───────── 缺字：以字型檔實際字形表為準（驗證員重現例） ─────────
const TOFU_CASES = {
	歐文變音: 'Dvořák Łódź ğüş Ångström',
	韓文: '한국어 제목 테스트',
	簡體: '简体中文：红色为什么这样',
	符號: '✗ 失敗 ₿ 比特幣 ≠',
	阿拉伯文: 'مرحبا بالعالم',
	泰文混中文: 'สวัสดี 你好',
};

test('對照組自己有效：satori 的字型解析器認得出 Ł ğ 韓文 簡體專用字 ✗ 是缺字（舊的 unicode-range 判斷會放行它們）', () => {
	const adv = oracle('Łğ한红✗中A');
	for (const ch of ['Ł', 'ğ', '한', '红', '✗']) assert.equal(adv(ch), null, `${ch} 字型本來就沒有`);
	for (const ch of ['中', 'A']) assert.ok(adv(ch) > 0);
});

test('缺字：titleLines 排出的每一個字，字型檔裡都實際有字形（圖上不會有方塊）', () => {
	for (const [name, t] of Object.entries(TOFU_CASES)) {
		const lines = titleLines(t);
		const { missing } = measureLines(lines);
		assert.deepEqual(missing, [], `${name}：${t} → ${JSON.stringify(lines)}`);
	}
});

test('缺字：少量缺字拿掉該字並收合空白；歐文變音退回字母；缺太多整張退回站名', () => {
	// ✗ 不在字型內：拿掉後相鄰空白收合成一個
	const a = analyzeTitle('做一個個人網站 ✗ 從零到上線');
	assert.deepEqual([a.text, a.missing, a.fallback], ['做一個個人網站 從零到上線', ['✗'], false]);
	// 歐文：能拆成字母＋重音的退回字母（ğ→g），Ł 用慣用寫法（→L），不算缺字
	const b = analyzeTitle('Dvořák Łódź ğüş');
	assert.equal(b.fallback, false);
	assert.deepEqual(b.missing, []);
	assert.ok(!/[ğŁ]/.test(b.text), b.text);
	assert.ok(b.text.startsWith('Dvo'), b.text);
	// 符號不拆：否定符號拆掉斜線會變成相反的意思，只能拿掉、不能換成肯定的那個
	for (const [neg, pos] of [['∉', '∈'], ['∄', '∃'], ['≉', '≈'], ['≰', '≤'], ['⊄', '⊂']]) {
		const r = analyzeTitle('甲 ' + neg + ' 乙 的證明');
		assert.ok(!r.text.includes(pos), neg + ' 被畫成 ' + pos + '：' + r.text);
	}
	// 缺字比例超過門檻：韓文、簡體、阿拉伯文、符號為主的標題整張退回站名
	for (const t of ['한국어 제목 테스트', '简体中文：红色为什么这样', 'مرحبا بالعالم', '✗ 失敗 ₿ 比特幣 ≠']) {
		const r = analyzeTitle(t);
		assert.equal(r.fallback, true, t);
		assert.equal(r.text, '駱忠宇 Chung-Yu Luo');
		assert.ok(r.missing.length > 0);
	}
	assert.equal(MAX_MISSING_RATIO, 0.2);
	// 門檻邊界：10 個字缺 2 個（20%）還是拿掉缺字照畫；缺 3 個退回
	assert.equal(analyzeTitle('一二三四五六七八✗✗').fallback, false);
	assert.equal(analyzeTitle('一二三四五六七✗✗✗').fallback, true);
});

test('缺字：renderOgPng 對這些標題都不炸，尺寸正確', async () => {
	for (const t of Object.values(TOFU_CASES)) {
		const m = await sharp(await renderOgPng(t)).metadata();
		assert.deepEqual([m.width, m.height], [1200, 630]);
	}
});

// ───────── 估寬：用字型實際字寬，不靠 overflow 切字 ─────────
const WIDTH_CASES = {
	連續破折號: '做一個個人網站——從零到上線——用 AI 一起寫——紀錄',
	刪節號: '等一下……再說——真的嗎……好吧……最後一行字數剛好超過了吧……',
	引號破折號: '為什麼我不再相信「全自動」——三個月…',
	長英文單字: 'Supercalifragilisticexpialidocious'.repeat(4),
	中英混排: '用 TypeScript 重寫 OpenClaw 的 md-server：為什麼我選 Astro 而不是 Next.js（以及踩過的坑）',
	寬字母: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm',
};

test('估寬：每一行用字型實際字寬算過都放得進可用寬度（含破折號、刪節號、長英文單字、中英混排）', () => {
	for (const [name, t] of Object.entries(WIDTH_CASES)) {
		const lines = titleLines(t);
		const { widths, missing } = measureLines(lines);
		assert.deepEqual(missing, [], name);
		assert.ok(lines.length <= GEOMETRY.MAX_LINES, name);
		widths.forEach((w, i) => assert.ok(w <= GEOMETRY.TITLE_WIDTH, `${name} 第 ${i + 1} 行實際寬 ${w.toFixed(1)} > ${GEOMETRY.TITLE_WIDTH}：${lines[i]}`));
	}
});

test('估寬：沒被截行數的標題，排出來的字一個都不少（只差折行處的空白）', () => {
	for (const name of ['連續破折號', '引號破折號', '中英混排']) {
		const t = WIDTH_CASES[name];
		const out = titleLines(t).join('');
		assert.equal(out.replace(/\s/g, ''), t.replace(/\s/g, ''), name);
	}
	// 重現例：舊版第一行 '…上線——用' 實際只看得到到 '——'，「用」被切
	const lines = titleLines(WIDTH_CASES.連續破折號);
	assert.ok(!lines[0].endsWith('用'), lines[0]);
	assert.ok(measureLines(lines).widths[0] <= GEOMETRY.TITLE_WIDTH);
});

test('估寬：— … 是一個字寬，破折號不被拆開換行在行首', () => {
	assert.equal(estimateWidth('—'), 1);
	assert.equal(estimateWidth('…'), 1);
	assert.equal(estimateWidth('―'), 1);
	for (const t of Object.values(WIDTH_CASES)) for (const l of titleLines(t).slice(1)) assert.ok(!/^[，。、；：？！）」』】》〉,.;:?!)\]}]/.test(l), l);
});

test('估寬：隨機標題（歐文、數字、中文、破折號、刪節號、引號混排）每行實際字寬都不超寬', () => {
	const alphabet = Array.from('abcdefgWMimlHI0123456789 　AI一二三四五六七八九十甲乙丙丁——……「」，。:,.-_()“”’é');
	let seed = 12345;
	const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
	for (let n = 0; n < 150; n++) {
		const len = 5 + Math.floor(rnd() * 90);
		let t = '';
		for (let i = 0; i < len; i++) t += alphabet[Math.floor(rnd() * alphabet.length)];
		const lines = titleLines(t);
		const { widths, missing } = measureLines(lines);
		assert.deepEqual(missing, [], t);
		widths.forEach((w, i) => assert.ok(w <= GEOMETRY.TITLE_WIDTH, `${JSON.stringify(t)} 第 ${i + 1} 行 ${w.toFixed(1)}：${lines[i]}`));
	}
});

test('wrapTitle 保險：行首禁則把字帶下來造成超寬時，成行後再量一次、去字到放得下', () => {
	// 「，」量成 1.6 個字寬、一行 2.5 個字寬：「一二」放得下，帶下來的「二，」(2.6) 不行，只能去字
	const measure = (c) => (c === '，' ? 1.6 : 1);
	const opt = { maxWidth: 160, fontSize: 64, maxLines: 8, measure };
	const lines = wrapTitle('一二，三四，五六', opt);
	assert.ok(lines.length >= 3);
	for (const l of lines) assert.ok(Array.from(l).reduce((n, c) => n + measure(c), 0) * 64 <= 160, `超寬行：${l}`);
	// 尺是呼叫端給的：每個字都量成 1 個字寬，一行 3 個字寬只放得下 3 個字（含 ——）
	const out = wrapTitle('甲——乙丙', { maxWidth: 192, fontSize: 64, maxLines: 4, measure: () => 1 });
	for (const l of out) assert.ok(Array.from(l).length <= 3, l);
});

// ───────── 像素：不被裁切、版面幾何 ─────────
async function pixels(title) {
	const { data, info } = await sharp(await renderOgPng(title)).raw().toBuffer({ resolveWithObject: true });
	const px = (x, y) => [data[(y * info.width + x) * info.channels], data[(y * info.width + x) * info.channels + 1], data[(y * info.width + x) * info.channels + 2]];
	const bbox = (pred, x0, x1, y0, y1) => {
		const b = { x0: Infinity, x1: -1, y0: Infinity, y1: -1 };
		for (let y = y0; y < y1; y++)
			for (let x = x0; x < x1; x++)
				if (pred(px(x, y))) Object.assign(b, { x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y) });
		return b;
	};
	return { px, bbox };
}
const isInk = ([r, g, b]) => r > 240 && g > 235 && b > 215; // 標題字色 #fffaf0（底色 #2f7d73 綠）

test('像素：標題字不碰到標題區右緣（有字被 overflow 切掉時墨跡會貼著邊）', async () => {
	const right = GEOMETRY.PAD_X + GEOMETRY.TITLE_WIDTH;
	for (const [name, t] of Object.entries(WIDTH_CASES)) {
		const { bbox } = await pixels(t);
		const edge = bbox(isInk, right - 3, right, 140, 410);
		assert.equal(edge.x1, -1, `${name}：標題墨跡貼到右緣 x=${right}`);
	}
});

test('像素：版面幾何——字級、標題位置、不壓到角色組', async () => {
	const one = await pixels('國國國國');
	const ink1 = one.bbox(isInk, 60, 1140, 130, 420);
	assert.ok(ink1.x0 >= GEOMETRY.PAD_X && ink1.x0 <= GEOMETRY.PAD_X + 16, `標題左緣 ${ink1.x0}`);
	const h = ink1.y1 - ink1.y0 + 1;
	assert.ok(h >= 52 && h <= 62, `「國」字高 ${h}px（字級 ${GEOMETRY.FONT_SIZE}）`);
	assert.ok(ink1.y0 >= 170 && ink1.y0 <= 186, `第一行頂 ${ink1.y0}`);
	const three = await pixels('國'.repeat(80));
	const ink3 = three.bbox(isInk, 60, 1140, 130, 420);
	assert.ok(ink3.y1 >= 390 && ink3.y1 <= 410, `三行底 ${ink3.y1}`);
	// 角色組的外框（由生成邏輯算出）在標題三行的最低墨跡之下
	const { box } = await mascotLayout();
	assert.ok(ink3.y1 < box.y, `標題底 ${ink3.y1} 在角色組頂 ${box.y} 之上`);
});

// ───────── 角色組（地面線＋三個角色）─────────
const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('角色組：圖仍是 1200×630 的 PNG', async () => {
	const png = await renderOgPng('任何標題');
	assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
	assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [OG_W, OG_H]);
	assert.deepEqual([OG_W, OG_H], [1200, 630]);
});

test('角色組：m4 最大、p1 最小、a1 居中，腳底落在地面線上、各有一點高低差，整組在圖內', async () => {
	const { items, line, box } = await mascotLayout();
	assert.deepEqual(items.map((i) => i.id), ['m4', 'p1', 'a1']);
	const [m4, p1, a1] = items;
	assert.ok(m4.h > a1.h && a1.h > p1.h, '身高 m4 > a1 > p1');
	const feet = items.map((i) => i.y + i.h);
	for (const f of feet) assert.ok(f >= line.y - 4 && f <= line.y + line.h + 4, `腳底 ${f} 離地面線 ${line.y}–${line.y + line.h} 太遠`);
	assert.ok(new Set(feet).size > 1, '腳底不排成等高');
	for (let i = 1; i < items.length; i++) assert.ok(items[i].x >= items[i - 1].x + items[i - 1].w, '角色左右不互相疊');
	assert.ok(box.x >= 0 && box.x + box.w <= OG_W && box.y >= 0 && box.y + box.h <= OG_H, '整組在圖內');
});

test('角色組：外框不與標題區（三行滿載）、站名、網域那行重疊——標題再長也一樣', async () => {
	const { box } = await mascotLayout();
	assert.equal(rectsOverlap(box, GEOMETRY.TITLE_BOX), false, '角色組壓到標題區');
	assert.ok(box.y >= GEOMETRY.TITLE_BOX.y + GEOMETRY.TITLE_BOX.h, '角色組在標題區之下');
	// 三行長標題實際排出來的行數不超過標題區預留的行數（超過就會往下壓到角色組）
	assert.equal(titleLines('很長的標題'.repeat(40)).length, GEOMETRY.MAX_LINES);
	// 左側的站名、短線在標題區上方，不在角色組的水平範圍內也不在垂直範圍內
	assert.ok(box.y > 60 + 40, '角色組在站名之下');
});

test('角色組：三個角色圖檔缺任何一個就失敗，並說出是哪個', async () => {
	const { mkdtempSync, mkdirSync, copyFileSync, rmSync } = await import('node:fs');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	for (const gone of ['m4', 'p1', 'a1']) {
		const dir = mkdtempSync(join(tmpdir(), 'og-cast-'));
		try {
			mkdirSync(join(dir, 'night'));
			for (const id of ['m4', 'p1', 'a1']) if (id !== gone) copyFileSync(join(MASCOT_DIR, id === 'm4' ? '' : 'night', id + '.webp'), join(dir, id === 'm4' ? '' : 'night', id + '.webp'));
			await assert.rejects(() => loadMascotSizes(dir), new RegExp(gone + '\\.webp'), gone);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
	assert.equal(Object.keys(await loadMascotSizes()).length, 3);
});
