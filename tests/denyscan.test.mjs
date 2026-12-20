// node --test tests/*.test.mjs
// 照搬草稿 repo tools/test/denyscan.test.mjs 的核心案例（路徑改成這個 repo）；詞條一律用自造假詞。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findDenyLines, parseTerms, squash, loadTermsFromEnv } from '../scripts/denyscan.mjs';

const T = parseTerms('ZZBannedWord\n公司 全名\n');
const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'denyscan.mjs');

test('單行命中，回報行號', () => {
	assert.deepEqual(findDenyLines('a\nb zzbannedword c\n', T), [2]);
});
test('詞被換行切開仍命中，報起點行', () => {
	assert.deepEqual(findDenyLines('a\nzzbanned\nword\n', T), [2]);
});
test('字中夾零寬字元、全形字母仍命中', () => {
	assert.deepEqual(findDenyLines('zzban\u200bned\u2060word', T), [1]);
	assert.deepEqual(findDenyLines('ｚｚｂａｎｎｅｄｗｏｒｄ', T), [1]);
	assert.deepEqual(findDenyLines('\uFEFFzzbannedword', T), [1]);
});
test('多詞條目：空白數量與換行不影響', () => {
	assert.deepEqual(findDenyLines('我們公司\n\n   全名是', T), [1]);
});
test('NFD 與 NFC 等價', () => {
	assert.deepEqual(findDenyLines('cafe\u0301', parseTerms('caf\u00e9')), [1]);
});
test('沒命中不誤報', () => {
	assert.deepEqual(findDenyLines('zzbanned word is not', parseTerms('zzbannedwordx')), []);
	assert.equal(squash(' A\u200bB \n'), 'ab');
});
test('只有註解與空白不算有效條目', () => {
	assert.equal(parseTerms('# only comment\n\n   \n').length, 0);
	assert.equal(parseTerms('# c\n\u200b\n').length, 0);
	assert.equal(parseTerms('# c\nfoo\n').length, 1);
});
test('loadTermsFromEnv：環境變數與檔案合併；指了不存在的檔就丟錯', () => {
	assert.equal(loadTermsFromEnv({ BLOG_DENYLIST: 'aa\nbb' }).length, 2);
	const d = mkdtempSync(join(tmpdir(), 'ds-'));
	writeFileSync(join(d, 'l.txt'), 'cc\n');
	assert.equal(loadTermsFromEnv({ BLOG_DENYLIST: 'aa', BLOG_DENYLIST_FILE: join(d, 'l.txt') }).length, 2);
	assert.throws(() => loadTermsFromEnv({ BLOG_DENYLIST_FILE: join(d, 'none.txt') }));
});
test('CLI --count-terms 與 --dir（只印位置、不印字）', () => {
	const d = mkdtempSync(join(tmpdir(), 'ds-'));
	const f = join(d, 'l.txt');
	writeFileSync(f, '# x\nfoo\nbar\n');
	assert.equal(spawnSync(process.execPath, [CLI, '--count-terms', f], { encoding: 'utf8' }).stdout.trim(), '2');
	mkdirSync(join(d, 'p'));
	writeFileSync(join(d, 'p', 'a.md'), 'x\nFOO\n');
	const r = spawnSync(process.execPath, [CLI, '--dir', join(d, 'p')], { encoding: 'utf8', env: { ...process.env, BLOG_DENYLIST: 'foo' } });
	assert.equal(r.status, 1);
	assert.ok(!/foo/i.test(r.stdout + r.stderr.replace(/a\.md:2/, '')));
	const none = spawnSync(process.execPath, [CLI, '--dir', join(d, 'p')], { encoding: 'utf8', env: { ...process.env, BLOG_DENYLIST: '', BLOG_DENYLIST_FILE: '' } });
	assert.equal(none.status, 2);
});
