// node --test tests/*.test.mjs
// sitemap 文章日期的解析：跟內容集合 schema（z.coerce.date）同一套，對不上代號的不標。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lastmodOf, postDates } from '../src/lib/post-dates.mjs';

const doc = (fm) => `---\ntitle: 測試\n${fm}\n---\n\n內文\n`;

test('date-only、引號、updatedDate 優先、只有 pubDate', () => {
	assert.equal(lastmodOf(doc('pubDate: 2026-12-10')), '2026-12-10T00:00:00.000Z');
	assert.equal(lastmodOf(doc('pubDate: "2026-12-10"')), '2026-12-10T00:00:00.000Z');
	assert.equal(lastmodOf(doc("pubDate: 2026-12-01\nupdatedDate: '2026-12-15'")), '2026-12-15T00:00:00.000Z');
	assert.equal(lastmodOf(doc('updatedDate: 2026-12-15\npubDate: 2026-12-01')), '2026-12-15T00:00:00.000Z');
	assert.equal(lastmodOf(doc('pubDate: 2026-12-10 # 註解')), '2026-12-10T00:00:00.000Z');
});

test('帶時間的寫法：空白分隔、無時區、帶時區都解析成同一個瞬間（跟 Date 轉換一致）', () => {
	assert.equal(lastmodOf(doc('pubDate: 2026-12-10 23:30:00')), '2026-12-10T23:30:00.000Z');
	assert.equal(lastmodOf(doc('pubDate: 2026-12-10T23:30:00')), '2026-12-10T23:30:00.000Z');
	assert.equal(lastmodOf(doc('pubDate: 2026-12-10T23:30:00+08:00')), '2026-12-10T15:30:00.000Z');
});

test('結果不受建置機器時區影響（TZ=Asia/Taipei 與 TZ=UTC 逐字相同）', () => {
	const mod = fileURLToPath(new URL('../src/lib/post-dates.mjs', import.meta.url));
	const code = `import { lastmodOf } from ${JSON.stringify('file:///' + mod.replaceAll('\\', '/'))};
const d = (x) => '---\\n' + x + '\\n---\\n';
console.log(JSON.stringify(['pubDate: 2026-12-10', 'pubDate: 2026-12-10 23:30:00', 'pubDate: 2026-12-10T23:30:00', 'pubDate: 2026-12-10T23:30:00+08:00'].map((x) => lastmodOf(d(x)))));`;
	const run = (tz) => {
		const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
		assert.equal(r.status, 0, r.stderr);
		return r.stdout;
	};
	assert.equal(run('Asia/Taipei'), run('UTC'));
});

test('沒有可用日期、日期壞掉、slug 覆寫、沒有前言：不標', () => {
	assert.equal(lastmodOf(doc('title2: x')), undefined);
	assert.equal(lastmodOf(doc('pubDate: 不是日期')), undefined);
	assert.equal(lastmodOf(doc('pubDate: 2026-12-10\nslug: custom')), undefined);
	assert.equal(lastmodOf('沒有前言\n'), undefined);
});

test('postDates：兩種放法有標；大寫檔名、巢狀目錄、slug 覆寫不標（不標而不是標錯）', () => {
	const base = mkdtempSync(join(tmpdir(), 'fa_pd_'));
	try {
		const w = (rel, text) => {
			mkdirSync(join(base, rel, '..'), { recursive: true });
			writeFileSync(join(base, rel), text);
		};
		w('flat.md', doc('pubDate: 2026-12-10'));
		w('folder/index.mdx', doc('pubDate: 2026-12-01\nupdatedDate: 2026-12-02'));
		w('Upper.md', doc('pubDate: 2026-12-03'));
		w('nest/sub/index.md', doc('pubDate: 2026-12-04'));
		w('slugged.md', doc('pubDate: 2026-12-05\nslug: other'));
		assert.deepEqual(postDates(base), {
			'/blog/flat/': '2026-12-10T00:00:00.000Z',
			'/blog/folder/': '2026-12-02T00:00:00.000Z',
		});
		assert.deepEqual(postDates(join(base, 'not-exist')), {});
	} finally {
		rmSync(base, { recursive: true, force: true });
	}
});
