// node --test tests/*.test.mjs
// 頁尾那排連結：YouTube 和 LinkedIn、Threads 用同一種寫法（另開分頁、rel=noopener），網址取自共用的 consts。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('頁尾有 YouTube，排在 Threads 後面，寫法和旁邊的連結一樣', () => {
	const footer = read('src/components/Footer.astro');
	const links = [...footer.matchAll(/<a href=\{(\w+)\} target="_blank" rel="noopener">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(links.slice(0, 3), [
		['LINKEDIN_URL', 'LinkedIn'],
		['THREADS_URL', 'Threads'],
		['YOUTUBE_URL', 'YouTube'],
	]);
});

test('YouTube 網址是頻道頁', () => {
	const m = read('src/consts.ts').match(/export const YOUTUBE_URL = '([^']+)';/);
	assert.ok(m);
	assert.match(m[1], /^https:\/\/www\.youtube\.com\/channel\/UC[\w-]{22}$/);
});
