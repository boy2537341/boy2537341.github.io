// node --test tests/*.test.mjs
// 取稿送審的單元測試：純函式、拒收日誌不洩 slug、EXIF 去除，以及用注入的假執行器跑一遍 main 的 create 路徑。
// 詞條與權杖一律用自造假值。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReviewRules, urlProblem, parseReviewRefs, markerOf, parseMarker, decide, checkFiles, checkMarkdown, setDraftFalse, slugTag, stripImage, main } from '../scripts/intake.mjs';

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
const GOOD_RULES = [
	{ type: 'deletion', ruleset_id: 1 },
	{ type: 'pull_request', ruleset_id: 1, parameters: { required_approving_review_count: 1, dismiss_stale_reviews_on_push: true, require_code_owner_review: true, require_last_push_approval: true, required_reviewers: [] } },
];
const withRule = (patch) => [{ type: 'pull_request', parameters: { ...GOOD_RULES[1].parameters, ...patch } }];
function fakeRun({ slug, files, prs = [], failOn = null, rules = GOOD_RULES, rulesRaw = null, decision = 'REVIEW_REQUIRED' }) {
	const calls = [];
	const run = (cmd, args, opts = {}) => {
		calls.push({ cmd, args, env: opts.env, cwd: opts.cwd });
		const line = `${cmd} ${args.join(' ')}`;
		if (failOn && failOn.test(line)) throw new Error(`boom ${slug}`);
		if (cmd === 'gh' && args[0] === 'api') return rulesRaw ?? JSON.stringify(rules);
		if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ reviewDecision: decision });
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
// 只清自己這輪建的暫存目錄
const madeDirs = [];
const newSite = () => {
	const d = mkdtempSync(join(tmpdir(), 'intake-site-'));
	madeDirs.push(d);
	return d;
};
after(() => {
	for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
});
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

// ---------- 🔴 審查規則（必修 A）----------

test('checkReviewRules：四項齊備才通過；缺任一項、格式怪、沒有 pull_request 規則都不通過', () => {
	const ok = (v) => checkReviewRules(JSON.stringify(v)).ok;
	assert.equal(ok(GOOD_RULES), true);
	assert.equal(ok(withRule({ required_approving_review_count: 0 })), false);
	assert.equal(ok(withRule({ required_approving_review_count: '1' })), false);
	assert.equal(ok(withRule({ require_code_owner_review: false })), false);
	assert.equal(ok(withRule({ dismiss_stale_reviews_on_push: false })), false);
	assert.equal(ok(withRule({ require_last_push_approval: false })), false);
	assert.equal(ok(withRule({ require_last_push_approval: 'true' })), false);
	assert.equal(ok([]), false);
	assert.equal(ok([{ type: 'pull_request' }]), false);
	assert.equal(ok({ message: 'Not Found' }), false);
	assert.equal(ok(null), false);
	assert.equal(checkReviewRules('不是 JSON').ok, false);
	assert.equal(checkReviewRules('').ok, false);
	// 多條 pull_request 規則：彙整取最嚴（組織層補一部分、repo 層補另一部分）
	const split = [
		{ type: 'pull_request', parameters: { required_approving_review_count: 1, require_code_owner_review: true } },
		{ type: 'pull_request', parameters: { required_approving_review_count: 0, dismiss_stale_reviews_on_push: true, require_last_push_approval: true } },
	];
	assert.equal(ok(split), true);
});

test('main：審查規則四項各缺一、端點失敗、回傳看不懂 → 整輪不推送、不開 PR、不 fetch 草稿，exit 1，固定日誌且不含 slug', async () => {
	const slug = 'secret-slug-name';
	const bad = [
		{ rules: withRule({ required_approving_review_count: 0 }) },
		{ rules: withRule({ require_code_owner_review: false }) },
		{ rules: withRule({ dismiss_stale_reviews_on_push: false }) },
		{ rules: withRule({ require_last_push_approval: false }) },
		{ rules: [] },
		{ rulesRaw: '<html>登入頁</html>' },
		{ failOn: /^gh api/ },
	];
	for (const c of bad) {
		const { run, calls } = fakeRun({ slug, files: { 'index.md': FM }, ...c });
		const out = [];
		const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
		assert.equal(code, 1, JSON.stringify(c));
		assert.equal(out.length, 1);
		assert.match(out[0], /^審查規則未就緒/);
		assert.ok(!out.join('\n').includes(slug));
		const lines = calls.map(cmdLine);
		for (const banned of [/ push /, /^gh pr (create|edit|merge)/, /ls-remote/, /^git fetch/, /^gh auth/]) assert.ok(!lines.some((l) => banned.test(l)), JSON.stringify(c) + ' ' + banned);
	}
});

test('main：審查規則檢查是每輪第一個動作，且打的是 rules/branches/main', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	await main({ run, env: { ...BASE_ENV, GITHUB_REPOSITORY: 'boy2537341/boy2537341.github.io' }, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.deepEqual(calls[0].args, ['api', 'repos/boy2537341/boy2537341.github.io/rules/branches/main?per_page=100']);
	assert.equal(calls[0].cmd, 'gh');
});

test('main：開 PR 後 reviewDecision 不是 REVIEW_REQUIRED → 不呼叫 gh pr merge、exit 1', async () => {
	for (const decision of ['APPROVED', null, '', 'CHANGES_REQUESTED']) {
		const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, decision });
		const out = [];
		const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
		assert.equal(code, 1, String(decision));
		assert.ok(!calls.some((c) => c.cmd === 'gh' && c.args[0] === 'pr' && c.args[1] === 'merge'), String(decision));
		assert.ok(out.some((m) => m.startsWith('步驟失敗')));
	}
	// gh pr view 本身失敗也一樣
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, failOn: /^gh pr view/ });
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 1);
	assert.ok(!calls.some((c) => c.args[1] === 'merge'));
});

// ---------- 🔴 代號禁字（必修 B）----------

test('main：slug 命中禁字、內文乾淨 → 拒收；沒有 pr list、push、pr create；日誌不含 slug', async () => {
	for (const slug of ['zzbannedword-notes', 'zz-banned-word-notes', 'my-zzbannedword']) {
		const { run, calls } = fakeRun({ slug, files: { 'index.md': FM + '乾淨的內文\n' } });
		const out = [];
		const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
		assert.equal(code, 1, slug);
		const text = out.join('\n');
		assert.match(text, new RegExp(`拒收 ${slugTag(slug)}：代號命中禁字`));
		assert.ok(!text.includes(slug) && !text.includes('zz'), '日誌洩出 slug');
		const lines = calls.map(cmdLine);
		assert.ok(!lines.some((l) => /^gh pr (list|create|edit|merge)/.test(l) || / push /.test(l) || /^git (init|fetch .*depth)/.test(l)), slug);
		for (const c of calls) assert.ok(!c.args.join(' ').includes(slug), '任何指令的引數都不該帶出 slug');
	}
});

test('main：編碼過的禁字（百分比、YAML \\u、HTML 實體、切字）也拒收且不推送', async () => {
	const variants = [
		'[a](https://example.com/?q=%7A%7Abannedword)\n',
		'<br>zzbanned<!-- x -->word\n',
		'zzbanned**word**\n',
		'zzbanned&NewLine;word\n',
	];
	const yamlFm = FM.replace('title: 測試', 'title: "\\u007a\\u007abannedword"');
	const cases = variants.map((v) => FM + v).concat([yamlFm + '內文\n']);
	for (const md of cases) {
		const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': md } });
		const out = [];
		const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
		assert.equal(code, 1, md);
		assert.match(out.join("\n"), /禁字 \d+ 處/);
		assert.ok(!calls.some((c) => c.args.includes('push')), md);
	}
});

// ---------- 該修 1：HTML 實體與白名單 ----------

test('checkMarkdown：實體編碼的 scheme、不在白名單的標籤、外部資源全部拒收', () => {
	const bad = [
		'[點我](javascript&colon;alert(1))',
		'[點我](java&Tab;script:alert(1))',
		'[點我](java&NewLine;script:alert(1))',
		'[點我](&#x6A;avascript:alert(1))',
		'[點我](JaVaScRiPt&colon;alert(1))',
		'[點我](ｊａｖａｓｃｒｉｐｔ：alert(1))',
		'[點我](data:text/html;base64,AAAA)',
		'[點我](file:///etc/passwd)',
		'[點我](ftp://example.com/x)',
		'[點我](//evil.example/x)',
		'[點我](/\\evil.example/x)',
		'[ref]: javascript&colon;alert(1)',
		'<javascript&colon;alert(1)>',
		'<a href="javascript&colon;alert(1)">點我</a>',
		'<a href="https://example.com">點我</a>',
		'<meta http-equiv="refresh" content="0;url=https://example.org/">',
		'<base href="https://example.org/">',
		'<link rel="stylesheet" href="https://example.org/x.css">',
		'<svg><animate attributeName="href" values="x"/></svg>',
		'<math><mi>x</mi></math>',
		'<div>x</div>',
		'<span>x</span>',
		'<img src="https://example.org/x.png">',
		'<img src="//example.org/x.png">',
		'<img src="data:image/svg+xml;base64,AAAA">',
		'<img src="x.png" onerror="alert(1)">',
		'<img src="x.png" style="width:1px">',
		'<img/onload=x>',
		'<br style="x">',
		'<details onclick="x"><summary>a</summary>b</details>',
		'<br',
		'![x](https://example.org/x.png)',
		'![x](javascript&colon;alert(1))',
		'![x][ref]\n\n[ref]: x.png',
		'<!DOCTYPE html>',
		'<?xml version="1.0"?>',
		'<SVG/onload=alert(1)>',
		'<img src=x.png onerror=alert(1)>',
	];
	for (const b of bad) assert.equal(checkMarkdown(FM + b + '\n').ok, false, b);
	const r = checkMarkdown(FM + '<meta http-equiv="refresh" content="0;url=https://zz-secret.example/">\n');
	assert.ok(!r.reasons.join('|').includes('zz-secret'));
});
test('checkMarkdown：白名單內的排版標籤、一般連結、相對圖片、錨點通過', () => {
	const good = [
		'第一行<br>第二行<br/>第三行',
		'<details><summary>展開</summary>\n\n內容\n\n</details>',
		'<details open><summary>展開</summary>x</details>',
		'按 <kbd>Ctrl</kbd>+<kbd>C</kbd>，H<sub>2</sub>O，x<sup>2</sup>',
		'<img src="./a.png" alt="圖" width="100">',
		'<img src="a.png">',
		'![圖](./a.png)',
		'![圖](a.png "標題")',
		'[連結](https://example.com/a?b=1&c=2)',
		'[連結](http://example.com)',
		'[信](mailto:someone@example.com)',
		'[錨點](#section)',
		'[站內](/blog/other-post/)',
		'[相對](../other/)',
		'<https://example.com/x>',
		'[ref]: https://example.com/x',
		'a < b 而且 c > d，1 <2',
		'<!-- 註解 -->',
		'&amp; &lt;b&gt; &copy;',
	];
	for (const g of good) {
		const r = checkMarkdown(FM + g + '\n');
		assert.equal(r.ok, true, g + ' → ' + r.reasons.join(','));
	}
});
test('urlProblem：scheme 判斷在解實體、去空白與控制字元、NFKC 之後', () => {
	assert.equal(urlProblem('java\tscript:x'), true);
	assert.equal(urlProblem(' \u0001javascript:x'), true);
	assert.equal(urlProblem('&#106;avascript:x'), true);
	assert.equal(urlProblem('https://example.com'), false);
	assert.equal(urlProblem('https://example.com', { image: true }), true);
	assert.equal(urlProblem('./a.png', { image: true }), false);
	assert.equal(urlProblem('/a.png', { image: true }), false);
	assert.equal(urlProblem('%6Aavascript:x'), false, '百分比編碼的 scheme 瀏覽器不會當 scheme（當相對路徑）');
});
