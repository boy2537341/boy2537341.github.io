// node --test tests/*.test.mjs
// llms.txt 文章清單那一行的組裝：半形冒號加空白、標題方括號不破壞連結語法、換行收成空白。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkText, oneLine, postLine, ymd } from '../src/lib/llms-text.mjs';

const U = 'https://example.com/blog/x/';
const base = { title: '標題', description: '說明', pubDate: new Date('2026-12-01') };

test('格式：- [標題](網址): 說明（日期）', () => {
	assert.equal(postLine(base, U), `- [標題](${U}): 說明（2026-12-01 發布）`);
	assert.equal(postLine({ ...base, updatedDate: new Date('2026-12-15T15:30:00Z') }, U), `- [標題](${U}): 說明（2026-12-01 發布、2026-12-15 更新）`);
	assert.equal(ymd(new Date('2026-12-15T23:59:59Z')), '2026-12-15');
});

test('有三句摘要用摘要（相接），沒有或空陣列用說明', () => {
	assert.ok(postLine({ ...base, summary: ['一。', '二。', '三。'] }, U).includes('): 一。二。三。（'));
	assert.ok(postLine({ ...base, summary: [] }, U).includes('): 說明（'));
});

test('標題的方括號換成全形，連結語法不壞', () => {
	assert.equal(linkText('a [b] c ] d ['), 'a ［b］ c ］ d ［');
	const l = postLine({ ...base, title: '單獨 ] 與 [ 括號' }, U);
	assert.match(l, /^- \[[^\[\]]+\]\(https:\/\/example\.com\/blog\/x\/\): /);
});

test('換行收成空白（標題、摘要、說明）；< > " & 原樣保留', () => {
	assert.equal(oneLine('第一行\n\n  第二行\r\n第三行 '), '第一行 第二行 第三行');
	const l = postLine({ ...base, title: '標\n題', description: '行一\n行二 <b> "x" & y' }, U);
	assert.ok(!l.includes('\n'));
	assert.equal(l, `- [標 題](${U}): 行一 行二 <b> "x" & y（2026-12-01 發布）`);
});
