// node --test tests/*.test.mjs
// 取稿送審的單元測試：純函式、拒收日誌不洩 slug、EXIF 去除，以及用注入的假執行器跑一遍 main 的 create 路徑。
// 詞條與權杖一律用自造假值。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseReviewRefs, markerOf, parseMarker, decide, checkFiles, checkMarkdown, setDraftFalse, slugTag, stripImage, main } from '../scripts/intake.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(join(ROOT, 'package.json'))('sharp');
const SHA = 'a'.repeat(40);
const SHA2 = 'b'.repeat(40);

test('parseReviewRefs：合法、壞 slug、壞 sha、非 review 分支', () => {
	const text = [
		`${SHA}\trefs/heads/review/good-slug`,
		`${SHA}\trefs/heads/review/Bad_Slug`,
		`${SHA}\trefs/heads/review/a--b`,
		`${SHA}\trefs/heads/review/nested/slug`,
		`${SHA}\trefs/heads/review/${'a'.repeat(81)}`,
		`${SHA}\trefs/heads/review/${'a'.repeat(80)}`,
		`${'A'.repeat(40)}\trefs/heads/review/upper-sha`,
		`${'a'.repeat(39)}\trefs/heads/review/short-sha`,
		`${SHA}\trefs/heads/main`,
		`${SHA}\trefs/tags/review/tagged`,
		`${SHA}\trefs/heads/xreview/other`,
		'',
	].join('\n');
	assert.deepEqual(parseReviewRefs(text), [
		{ slug: 'good-slug', sha: SHA },
		{ slug: 'a'.repeat(80), sha: SHA },
	]);
});

test('marker 往返；找不到回 null', () => {
	const m = markerOf({ slug: 'my-post', sha: SHA });
	assert.equal(m, `<!-- intake slug=my-post drafts_sha=${SHA} -->`);
	assert.deepEqual(parseMarker(`前文\n${m}\n後文`), { slug: 'my-post', sha: SHA });
	assert.equal(parseMarker('沒有標記'), null);
	assert.equal(parseMarker(null), null);
});

test('decide：同 sha OPEN／MERGED＝skip；OPEN 異 sha＝update；CLOSED 不算；無＝create', () => {
	const r = { slug: 'p', sha: SHA };
	const body = (sha) => markerOf({ slug: 'p', sha });
	assert.equal(decide(r, [{ number: 1, state: 'OPEN', body: body(SHA) }]).action, 'skip');
	assert.equal(decide(r, [{ number: 1, state: 'MERGED', body: body(SHA) }]).action, 'skip');
	assert.deepEqual(decide(r, [{ number: 2, state: 'OPEN', body: body(SHA2) }]), { action: 'update', number: 2 });
	assert.equal(decide(r, [{ number: 3, state: 'CLOSED', body: body(SHA) }]).action, 'create');
	assert.equal(decide(r, [{ number: 3, state: 'MERGED', body: body(SHA2) }]).action, 'create');
	assert.equal(decide(r, []).action, 'create');
	assert.equal(decide(r, [{ number: 4, state: 'OPEN', body: '沒標記' }]).action, 'update');
});

test('白名單：index.md 與圖片放行', () => {
	const f = (rel) => ({ mode: '100644', rel });
	assert.deepEqual(checkFiles([f('index.md'), f('a.jpg'), f('b.JPEG'), f('c.png'), f('d.webp')]), { ok: true, reasons: [] });
});
test('白名單：.mdx／.svg／子資料夾／怪副檔名／缺 index／符號連結都拒收', () => {
	const f = (rel, mode = '100644') => ({ mode, rel });
	for (const bad of [f('page.mdx'), f('a.svg'), f('sub/x.png'), f('x.gif'), f('x.png.exe'), f('noext'), f('.hidden.png'), f('a b.png'), f('x.html')]) {
		assert.equal(checkFiles([f('index.md'), bad]).ok, false, bad.rel);
	}
	assert.equal(checkFiles([f('index.mdx')]).ok, false);
	assert.equal(checkFiles([f('a.png')]).ok, false);
	assert.equal(checkFiles([f('index.md'), f('l.png', '120000')]).ok, false);
	assert.equal(checkFiles([f('index.md'), f('s', '160000')]).ok, false);
});

const FM = '---\ntitle: 測試\ndescription: d\npubDate: 2026-12-01\ndraft: true\ntags:\n  - a\n---\n';
test('checkMarkdown：乾淨通過；缺欄位拒收', () => {
	assert.equal(checkMarkdown(FM + '內文 [連結](https://example.com)\n').ok, true);
	for (const key of ['title', 'description', 'pubDate', 'tags']) {
		const t = FM.split('\n').filter((l) => !l.startsWith(key + ':')).join('\n');
		const r = checkMarkdown(t);
		assert.equal(r.ok, false, key);
		assert.ok(r.reasons.includes(`欄位缺 ${key}`));
	}
	assert.equal(checkMarkdown('沒有 frontmatter').ok, false);
});
test('checkMarkdown：原始 HTML 與危險連結（含大小寫變形）', () => {
	const bad = [
		'<script>x</script>',
		'<SCRIPT src=x>',
		'< ScRiPt>',
		'<iframe src=x>',
		'<OBJECT data=x>',
		'<embed src=x>',
		'<style>a{}</style>',
		'<form action=x>',
		'<img src=x onerror=alert(1)>',
		'<img src=x OnError = alert(1)>',
		'<img/onload=x>',
		'[a](javascript:alert(1))',
		'[a](JavaScript:alert(1))',
		'[a](java\tscript:alert(1))',
		'[a](&#106;avascript:alert(1))',
		'[a](vbscript:x)',
	];
	for (const b of bad) assert.equal(checkMarkdown(FM + b + '\n').ok, false, b);
});
test('checkMarkdown：reasons 只有規則名、不含命中的字', () => {
	const r = checkMarkdown(FM + '<script>ZZSecretWord</script>\n');
	assert.ok(!r.reasons.join('|').includes('ZZSecretWord'));
});

test('setDraftFalse：有 draft 行改 false、沒有就補；不動內文', () => {
	assert.match(setDraftFalse(FM + 'draft: true 在內文\n'), /^---\n[\s\S]*draft: false\n[\s\S]*---\n.*draft: true 在內文/);
	assert.ok(!/draft: true\n/.test(setDraftFalse(FM)));
	const noDraft = '---\ntitle: t\n---\n內文\n';
	assert.equal(setDraftFalse(noDraft), '---\ndraft: false\ntitle: t\n---\n內文\n');
	assert.equal(setDraftFalse('---\ndraft: false\n---\n'), '---\ndraft: false\n---\n');
});

test('stripImage：帶 EXIF 的 JPEG 處理後沒有 exif', async () => {
	const withExif = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } })
		.withExif({ IFD0: { Copyright: 'zz-fake-owner' } })
		.jpeg()
		.toBuffer();
	assert.ok((await sharp(withExif).metadata()).exif, '前置條件：造出的圖有 exif');
	const out = await stripImage(withExif, sharp);
	const meta = await sharp(out).metadata();
	assert.equal(meta.exif, undefined);
	assert.equal(meta.format, 'jpeg');
});
test('stripImage：不是 jpeg／png／webp 的內容（例如 svg 改名）拒收', async () => {
	await assert.rejects(stripImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'), sharp));
	await assert.rejects(stripImage(Buffer.from('not an image'), sharp));
});

// ---------- main：假執行器 ----------

const TOKEN = ['ghs', 'FAKETOKEN0123456789abcdefghijklmnop'].join('_'); // 拆開拼：免得被去敏掃描當成真權杖
const KEY = ['-----BEGIN OPENSSH', 'PRIVATE KEY-----'].join(' ') + '\nFAKEKEYBODY\n-----END OPENSSH PRIVATE KEY-----';
const BASE_ENV = { DRAFTS_DEPLOY_KEY: KEY, GH_TOKEN: TOKEN, BLOG_DENYLIST: 'zzbannedword', APP_SLUG: 'fake-app', APP_USER_ID: '12345', PATH: process.env.PATH };
const META = async () => ({ ssh_keys: ['ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE'] });

/** 組一個假 run：remoteFiles 是 posts/<slug>/ 底下的 {檔名: 內容}；prs 是 gh pr list 的回傳 */
function fakeRun({ slug, files, prs = [], failOn = null }) {
	const calls = [];
	const run = (cmd, args, opts = {}) => {
		calls.push({ cmd, args, env: opts.env, cwd: opts.cwd });
		const line = `${cmd} ${args.join(' ')}`;
		if (failOn && failOn.test(line)) throw new Error(`boom ${slug}`);
		if (cmd === 'git' && args[0] === 'ls-remote') return `${SHA}\trefs/heads/review/${slug}\n`;
		if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') return JSON.stringify(prs);
		if (cmd === 'git' && args[0] === 'ls-tree') return Object.keys(files).map((n) => `100644 blob ${'c'.repeat(40)}\tposts/${slug}/${n}\0`).join('');
		if (cmd === 'git' && args[0] === 'checkout' && args.includes('FETCH_HEAD')) {
			const d = join(opts.cwd, 'posts', slug);
			mkdirSync(d, { recursive: true });
			for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c);
			return '';
		}
		if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') return 'https://github.com/boy2537341/boy2537341.github.io/pull/7\n';
		return '';
	};
	return { run, calls };
}
const newSite = () => mkdtempSync(join(tmpdir(), 'intake-site-'));
const cmdLine = (c) => `${c.cmd} ${c.args.join(' ')}`;

test('main create 路徑：force-with-lease、auto-merge、引數裡沒有權杖與私鑰、最後清掉暫存', async () => {
	const siteDir = newSite();
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const out = [];
	const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir, pkgDir: ROOT });
	assert.equal(code, 0, out.join('\n'));
	const lines = calls.map(cmdLine);
	assert.ok(lines.some((l) => /^git push --force-with-lease origin publish\/my-post:publish\/my-post$/.test(l)));
	assert.ok(lines.some((l) => l === 'gh pr merge --auto --rebase https://github.com/boy2537341/boy2537341.github.io/pull/7'));
	assert.ok(lines.some((l) => l.startsWith('gh pr create --base main --head publish/my-post')));
	assert.ok(lines.some((l) => l.startsWith('gh auth setup-git')));
	assert.ok(lines.some((l) => /^git ls-remote git@github\.com:boy2537341\/blog-drafts\.git refs\/heads\/review\/\*$/.test(l)));
	const commit = calls.find((c) => c.cmd === 'git' && c.args.includes('commit'));
	assert.equal(commit.env.GIT_AUTHOR_NAME, 'fake-app[bot]');
	assert.equal(commit.env.GIT_COMMITTER_EMAIL, '12345+fake-app[bot]@users.noreply.github.com');
	assert.ok(commit.args.includes('文章：測試'));
	// 順序：commit 在 push 之前、掃描在 commit 之前
	const idx = (re) => lines.findIndex((l) => re.test(l));
	assert.ok(idx(/check-sensitive/) < idx(/ commit /));
	assert.ok(idx(/ commit /) < idx(/ push /));
	// 權杖與私鑰不出現在任何引數；子行程環境不帶私鑰；禁字只給掃描那一步
	for (const c of calls) {
		assert.ok(!c.args.join('\n').includes(TOKEN));
		assert.ok(!c.args.join('\n').includes('FAKEKEYBODY'));
		assert.equal(c.env?.DRAFTS_DEPLOY_KEY, undefined);
		if (!/check-sensitive/.test(cmdLine(c))) assert.equal(c.env?.BLOG_DENYLIST, undefined);
	}
	assert.ok(calls.find((c) => c.args[0] === 'ls-remote').env.GIT_SSH_COMMAND.includes('StrictHostKeyChecking=yes'));
	assert.ok(!out.join('\n').includes(TOKEN));
	// 暫存目錄（私鑰）已刪
	const sshCmd = calls.find((c) => c.args[0] === 'ls-remote').env.GIT_SSH_COMMAND;
	const keyPath = sshCmd.match(/-i (\S+)/)[1];
	assert.equal(existsSync(keyPath), false);
	// 網站工作樹不留殘檔
	assert.equal(existsSync(join(siteDir, 'src', 'content', 'blog', 'my-post')), false);
	rmSync(siteDir, { recursive: true, force: true });
});

test('main：同 sha 已有 PR＝略過，不推送', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [{ number: 1, state: 'MERGED', body: markerOf({ slug: 'my-post', sha: SHA }) }] });
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	assert.ok(!calls.some((c) => c.args.includes('push')));
});

test('main update 路徑：OPEN 但 sha 不同＝強推並 gh pr edit', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [{ number: 9, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA2 }) }] });
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	const lines = calls.map(cmdLine);
	assert.ok(lines.some((l) => l.includes('push --force-with-lease')));
	assert.ok(lines.some((l) => l.startsWith('gh pr edit 9 ')));
	assert.ok(!lines.some((l) => l.startsWith('gh pr create')));
});

test('main：auto-merge 失敗只警告、整體仍成功', async () => {
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, failOn: /^gh pr merge/ });
	const out = [];
	const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	assert.ok(out.some((m) => m.startsWith('警告')));
});

test('拒收日誌不含 slug、檔名與命中的字；也不推送', async () => {
	const slug = 'secret-slug-name';
	const cases = [
		{ files: { 'index.md': FM, 'evil.mdx': 'x' }, why: /檔案類型不收/ },
		{ files: { 'index.md': FM + '<script>x</script>' }, why: /script/ },
		{ files: { 'index.md': FM + '這裡有 ZZBannedWord 在內文\n' }, why: /禁字 1 處/ },
	];
	for (const c of cases) {
		const { run, calls } = fakeRun({ slug, files: c.files });
		const out = [];
		const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
		const text = out.join('\n');
		assert.equal(code, 1, text);
		assert.match(text, new RegExp(`拒收 ${slugTag(slug)}：`));
		assert.match(text, c.why);
		for (const leak of [slug, 'evil', 'index.md', 'zzbannedword', 'secret']) assert.ok(!text.toLowerCase().includes(leak.toLowerCase()), `日誌洩出 ${leak}`);
		assert.ok(!calls.some((x) => x.args.includes('push')));
	}
});

test('步驟失敗的日誌也不含 slug 與錯誤全文', async () => {
	const slug = 'secret-slug-name';
	const { run } = fakeRun({ slug, files: { 'index.md': FM }, failOn: /git push/ });
	const out = [];
	const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 1);
	const text = out.join('\n');
	assert.ok(!text.includes(slug) && !text.includes('boom'));
	assert.match(text, /步驟失敗/);
});

test('缺環境變數＝退出碼 2；禁字清單空＝2', async () => {
	const { run } = fakeRun({ slug: 'x', files: {} });
	const noKey = { ...BASE_ENV };
	delete noKey.DRAFTS_DEPLOY_KEY;
	assert.equal(await main({ run, env: noKey, log: () => {}, fetchMeta: META, siteDir: newSite() }), 2);
	assert.equal(await main({ run, env: { ...BASE_ENV, BLOG_DENYLIST: '# 只有註解' }, log: () => {}, fetchMeta: META, siteDir: newSite() }), 2);
});
