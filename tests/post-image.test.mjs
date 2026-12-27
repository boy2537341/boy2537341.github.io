// 每篇文章的開頭圖不重複：列表、首頁卡片、文章開頭用的是同一張（frontmatter 的 icon，沒填就退回系列圖示）。
// 紅了怎麼辦：在 src/components/icons.ts 的 POST_ICONS 照這篇的主題多畫一張，content.config.ts 的列舉加上代號，再填進這篇的 icon。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ICONS, POST_ICONS } from '../src/components/icons.ts';

const BLOG = 'src/content/blog';
const posts = readdirSync(BLOG, { recursive: true })
	.map(String)
	.filter((f) => /\.mdx?$/.test(f))
	.map((f) => {
		const file = join(BLOG, f);
		const fm = readFileSync(file, 'utf8').split(/^---\s*$/m)[1] ?? '';
		const get = (k) => fm.match(new RegExp(`^${k}:[ \\t]*['"]?([^'"#\\r\\n]+?)['"]?[ \\t]*(?:#.*)?$`, 'm'))?.[1];
		return { file: f.replace(/\\/g, '/'), dir: dirname(file), draft: get('draft') === 'true', icon: get('icon'), series: get('series'), share: get('shareImage') };
	});
/** 回傳重複的組：[[文章, 文章], …] */
const dupes = (list, keyOf) => {
	const by = new Map();
	for (const p of list) {
		const k = keyOf(p);
		if (k) by.set(k, [...(by.get(k) ?? []), p.file]);
	}
	return [...by.values()].filter((v) => v.length > 1);
};
const picture = (p) => (p.icon ? `icon:${p.icon}` : `series:${p.series ?? '沒有系列'}`);
const live = posts.filter((p) => !p.draft);

test('兩篇文章不可用同一張開頭圖（沒填 icon 就是用系列的圖，同系列兩篇都沒填也算重複）', () => {
	assert.ok(live.length >= 4, '沒讀到文章');
	for (const p of live) if (p.icon) assert.ok(p.icon in POST_ICONS, `${p.file} 的 icon「${p.icon}」不存在`);
	assert.deepEqual(dupes(live, picture), []);
});

test('圖示本身也不重複：代號不同、畫的卻一樣不算', () => {
	const all = [...Object.values(POST_ICONS), ...Object.values(ICONS)];
	assert.equal(new Set(all).size, all.length);
});

test('兩篇文章不可用同一張分享小圖', () => {
	assert.deepEqual(
		dupes(live, (p) => {
			if (!p.share) return null;
			const f = join(p.dir, p.share);
			assert.ok(existsSync(f), `${p.file} 的分享圖不存在`);
			return createHash('sha256').update(readFileSync(f)).digest('hex');
		}),
		[],
	);
});

test('檢查本身抓得到重複', () => {
	const a = { file: 'a', series: 'trunk' }, b = { file: 'b', series: 'trunk' };
	assert.deepEqual(dupes([a, b], picture), [['a', 'b']]);
	assert.deepEqual(dupes([a, { ...b, icon: 'gauge' }], picture), []);
	assert.deepEqual(dupes([{ ...a, icon: 'gauge' }, { ...b, icon: 'gauge' }], picture), [['a', 'b']]);
});
