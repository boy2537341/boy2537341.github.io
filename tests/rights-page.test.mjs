// node --test tests/*.test.mjs
// 權利聲明頁：頁尾每一頁都連得到、llms.txt 有列、三個重點（註明出處、保留所有權利、不得用於訓練）都還在。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('頁尾連到 /rights/', () => {
	assert.match(read('src/components/Footer.astro'), /<a href="\/rights\/">權利聲明<\/a>/);
});

test('llms.txt 的其他頁面列出權利聲明，說明取自共用的 PAGE_DESC', () => {
	assert.ok(read('src/pages/llms.txt.js').includes("abs('/rights/')}): ${PAGE_DESC.rights}"));
	const desc = read('src/consts.ts').match(/rights: '([^']+)'/);
	assert.ok(desc, 'PAGE_DESC.rights 不見了');
	for (const k of ['註明出處', '保留所有權利', '訓練']) assert.ok(desc[1].includes(k), `說明少了「${k}」`);
});

test('頁面內文三個重點都在', () => {
	const page = read('src/pages/rights.astro');
	for (const k of ['附上原文連結', '保留所有權利', '商用', '訓練生成模型']) assert.ok(page.includes(k), `內文少了「${k}」`);
});
