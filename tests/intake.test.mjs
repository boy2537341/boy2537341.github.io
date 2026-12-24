// node --test tests/*.test.mjs
// 取稿送審的單元測試：純函式、拒收日誌不洩 slug、EXIF 去除，以及用注入的假執行器跑一遍 main 的 create 路徑。
// 詞條與權杖一律用自造假值。
import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReviewRules, normalizePulls, pullRequestRulesetIds, checkRulesetNoBypass, slugDenied, compactForms, SLUG_COMPACT_MIN, _setMdastParserForTest, urlProblem, ownPrs, pushWithLease, safeTitle, imageMagicOk, defaultRun, parseReviewRefs, parsePassedRefs, CANARY_TERM, markerOf, parseMarker, decide, checkFiles, checkMarkdown, setDraftFalse, slugTag, stripImage, main, defaultMeta, META_TIMEOUT_MS, META_RETRY_DELAY_MS, HOST_KEY_RE } from '../scripts/intake.mjs';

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

const APP = 'fake-app';
/** 組一個「本 App 的 bot 在本 repo 開的」PR（gh 的 login 顯示 app/<slug>） */
const botPr = (p, slug = 'p') => ({ author: { login: `app/${APP}`, is_bot: true }, isCrossRepository: false, baseRefName: 'main', headRefName: `publish/${slug}`, ...p });

test('decide：同 sha OPEN／MERGED／CLOSED＝skip（退回要黏住）；OPEN 異 sha＝update；無＝create', () => {
	const r = { slug: 'p', sha: SHA };
	const body = (sha) => markerOf({ slug: 'p', sha });
	assert.deepEqual(decide(r, [botPr({ number: 1, state: 'OPEN', body: body(SHA) })], APP), { action: 'skip', open: true, number: 1 });
	assert.equal(decide(r, [botPr({ number: 1, state: 'MERGED', body: body(SHA) })], APP).action, 'skip');
	assert.deepEqual(decide(r, [botPr({ number: 2, state: 'OPEN', body: body(SHA2) })], APP), { action: 'update', number: 2 });
	assert.deepEqual(decide(r, [botPr({ number: 3, state: 'CLOSED', body: body(SHA) })], APP), { action: 'skip' });
	assert.equal(decide(r, [botPr({ number: 3, state: 'CLOSED', body: body(SHA2) })], APP).action, 'create', '退回的是別的 sha：這份新草稿要重新送審');
	assert.equal(decide(r, [botPr({ number: 3, state: 'MERGED', body: body(SHA2) })], APP).action, 'create');
	assert.equal(decide(r, [], APP).action, 'create');
	assert.equal(decide(r, [botPr({ number: 4, state: 'OPEN', body: '沒標記' })], APP).action, 'update');
	assert.equal(decide(r, [botPr({ number: 5, state: 'OPEN', body: body(SHA) }, 'p')], '').action, 'create', '沒給 appSlug＝一個都不認');
});

test('decide／ownPrs：fork、非 bot、他人、錯的 base／head 的 PR 一律忽略（偽造標記不能讓取稿略過，也不會被改寫）', () => {
	const r = { slug: 'p', sha: SHA };
	const mk = markerOf(r);
	const forged = [
		botPr({ number: 1, state: 'OPEN', body: mk, isCrossRepository: true }),
		botPr({ number: 2, state: 'MERGED', body: mk, author: { login: 'attacker', is_bot: false } }),
		botPr({ number: 3, state: 'OPEN', body: mk, author: { login: `${APP}`, is_bot: false } }),
		botPr({ number: 4, state: 'OPEN', body: mk, author: { login: 'app/other-app', is_bot: true } }),
		botPr({ number: 5, state: 'CLOSED', body: mk, baseRefName: 'dev' }),
		botPr({ number: 6, state: 'OPEN', body: mk, headRefName: 'publish/other' }),
		botPr({ number: 7, state: 'OPEN', body: mk, isCrossRepository: undefined }),
		botPr({ number: 8, state: 'OPEN', body: mk, author: null }),
		null,
	];
	assert.deepEqual(ownPrs(forged, APP, 'p'), []);
	assert.deepEqual(decide(r, forged, APP), { action: 'create' });
	// 不帶標記的 fork PR 也不會被當成 update 目標
	assert.deepEqual(decide(r, [botPr({ number: 9, state: 'OPEN', body: '', isCrossRepository: true })], APP), { action: 'create' });
	// REST 風格的 login 也認
	assert.equal(ownPrs([botPr({ number: 1, state: 'OPEN', author: { login: `${APP}[bot]` } })], APP, 'p').length, 1);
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
// 遠端 publish 分支最新提交的 committer（git show -s --format=%cn%n%ce 的輸出）：預設就是 BASE_ENV 對應的 bot 身分
const BOT_COMMITTER_OUT = 'fake-app[bot]\n12345+fake-app[bot]@users.noreply.github.com\n';
const KEYS_LOG_1 = '初始化・主機金鑰：第 1 次取得（帶權杖）';
const META = async () => ({ ssh_keys: ['ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE'] });

/** 把 gh pr list 風格的假 PR 轉成 REST pulls 的形狀 */
function toRest(p) {
	const login = p.author ? (String(p.author.login).startsWith('app/') ? String(p.author.login).slice(4) + '[bot]' : p.author.login) : undefined;
	return {
		number: p.number,
		state: p.state === 'OPEN' ? 'open' : 'closed',
		merged_at: p.state === 'MERGED' ? '2026-12-20T00:00:00Z' : null,
		body: p.body,
		user: p.author === null ? null : { login },
		head: { ref: p.headRefName, repo: { full_name: p.isCrossRepository === false ? 'o/r' : 'fork/r' } },
		base: { ref: p.baseRefName, repo: { full_name: 'o/r' } },
	};
}
/** 組一個假 run：remoteFiles 是 posts/<slug>/ 底下的 {檔名: 內容}；prs 是 gh pr list 的回傳 */
const GOOD_RULES = [
	{ type: 'deletion', ruleset_id: 1 },
	{ type: 'pull_request', ruleset_id: 1, parameters: { required_approving_review_count: 1, dismiss_stale_reviews_on_push: true, require_code_owner_review: true, require_last_push_approval: true, required_reviewers: [] } },
];
const withRule = (patch) => [{ type: 'pull_request', ruleset_id: 1, parameters: { ...GOOD_RULES[1].parameters, ...patch } }];
function fakeRun({ slug, slugs = null, dirNames = [], files, forEachRef = '', prs = null, remoteBranch = '', behind = 0, ghost = false, onCall = null, failOn = null, rules = GOOD_RULES, rulesRaw = null, bypass = 'never', rulesetRaw = null, decision = 'REVIEW_REQUIRED', autoMerge = null, remoteCommitter = BOT_COMMITTER_OUT, passed = () => SHA }) {
	const calls = [];
	const filesOf = (p) => (typeof files === 'function' ? files(p.replace(/^posts\//, '').replace(/\/$/, '')) : files);
	const run = (cmd, args, opts = {}) => {
		calls.push({ cmd, args, env: opts.env, cwd: opts.cwd });
		const line = `${cmd} ${args.join(' ')}`;
		if (onCall) onCall({ cmd, args, cwd: opts.cwd });
		if (failOn && failOn.test(line)) throw new Error(`boom ${slug}`);
		if (cmd === 'gh' && args[0] === 'api' && /\/rulesets\/\d+$/.test(args[1])) return rulesetRaw ?? JSON.stringify({ id: 1, current_user_can_bypass: bypass });
		if (cmd === 'gh' && args[0] === 'api' && /\/pulls\?/.test(args[1])) {
			const head = (args[1].match(/[?&]head=([^&]+)/) || [])[1] || '';
			const list = typeof prs === 'function' ? prs(head.replace(/^[^:]*:publish\//, '')) : (prs ?? []);
			return JSON.stringify(list.filter(Boolean).map(toRest));
		}
		if (cmd === 'gh' && args[0] === 'api') return rulesRaw ?? JSON.stringify(rules);
		if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ reviewDecision: decision, autoMergeRequest: autoMerge });
		if (cmd === 'git' && args[0] === 'ls-remote' && args[1] === 'origin') { const rb = typeof remoteBranch === 'function' ? remoteBranch(args[2]) : remoteBranch; return rb ? `${rb}\t${args[2]}\n` : ''; }
		if (cmd === 'git' && args[0] === 'show' && args[1] === '-s') return typeof remoteCommitter === 'function' ? remoteCommitter(args[args.length - 1]) : remoteCommitter;
		if (cmd === 'git' && args[0] === 'rev-list') return typeof behind === 'string' ? behind : `${behind}\n`;
		if (cmd === 'git' && args[0] === 'ls-remote') return (slugs ?? [slug]).map((x) => `${SHA}\trefs/heads/review/${x}\n` + (passed(x) ? `${passed(x)}\trefs/heads/passed/${x}\n` : '')).join('');
		if (cmd === 'git' && args[0] === 'for-each-ref') return forEachRef;
		if (cmd === 'git' && args[0] === 'ls-tree') return Object.keys(filesOf(args[args.length - 1])).map((n) => `100644 blob ${'c'.repeat(40)}\t${args[args.length - 1]}${n}\0`).join('');
		if (cmd === 'git' && args[0] === 'checkout' && args.includes('FETCH_HEAD')) {
			const d = join(opts.cwd, args[args.length - 1]);
			mkdirSync(d, { recursive: true });
			if (!ghost) for (const [n, c] of Object.entries(filesOf(args[args.length - 1]))) (dirNames.includes(n) ? mkdirSync(join(d, n)) : writeFileSync(join(d, n), c));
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
	assert.ok(lines.some((l) => /^git push --force-with-lease=refs\/heads\/publish\/my-post: origin publish\/my-post:publish\/my-post$/.test(l)));
	assert.ok(lines.some((l) => l === 'gh pr merge --auto --rebase https://github.com/boy2537341/boy2537341.github.io/pull/7'));
	assert.ok(lines.some((l) => l.startsWith('gh pr create --base main --head publish/my-post')));
	assert.ok(lines.some((l) => l.startsWith('gh auth setup-git')));
	assert.ok(lines.some((l) => /^git ls-remote git@github\.com:boy2537341\/blog-drafts\.git refs\/heads\/review\/\* refs\/heads\/passed\/\*$/.test(l)));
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
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [botPr({ number: 1, state: 'MERGED', body: markerOf({ slug: 'my-post', sha: SHA }) }, 'my-post')] });
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	assert.ok(!calls.some((c) => c.args.includes('push')));
});

test('main update 路徑：OPEN 但 sha 不同＝強推並 gh pr edit', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [botPr({ number: 9, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA2 }) }, 'my-post')], remoteBranch: 'd'.repeat(40) });
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	const lines = calls.map(cmdLine);
	assert.ok(lines.some((l) => l === `git push --force-with-lease=refs/heads/publish/my-post:${'d'.repeat(40)} origin publish/my-post:publish/my-post`));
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
		assert.match(text, new RegExp(`拒收 ${slugTag(slug, BASE_ENV.BLOG_DENYLIST)}：`));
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
		for (const banned of [/ push /, /^gh pr (create|edit|merge)/, /^gh api .*\/pulls/, /ls-remote/, /^git fetch/, /^gh auth/]) assert.ok(!lines.some((l) => banned.test(l)), JSON.stringify(c) + ' ' + banned);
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
		assert.match(text, new RegExp(`拒收 ${slugTag(slug, BASE_ENV.BLOG_DENYLIST)}：代號命中禁字`));
		assert.ok(!text.includes(slug) && !text.includes('zz'), '日誌洩出 slug');
		const lines = calls.map(cmdLine);
		assert.ok(!lines.some((l) => /^gh pr (list|create|edit|merge)/.test(l) || /^gh api .*\/pulls/.test(l) || / push /.test(l) || /^git (init|fetch .*depth)/.test(l)), slug);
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

// ---------- 該修 2、3、6：既有 PR 的判斷、退回黏住、遠端已有分支、落後 main ----------

const URL7 = 'https://github.com/boy2537341/boy2537341.github.io/pull/7';
const mergeCalls = (calls) => calls.filter((c) => c.cmd === 'gh' && c.args[0] === 'pr' && c.args[1] === 'merge');

test('main：fork 或他人開的同名 head PR 不影響判斷——不略過、不改寫、不對它開 auto-merge', async () => {
	const mk = markerOf({ slug: 'my-post', sha: SHA });
	const forged = [
		botPr({ number: 11, state: 'OPEN', body: mk, isCrossRepository: true }, 'my-post'),
		botPr({ number: 12, state: 'OPEN', body: '', isCrossRepository: true, author: { login: 'attacker' } }, 'my-post'),
		botPr({ number: 13, state: 'MERGED', body: mk, author: { login: 'attacker' } }, 'my-post'),
	];
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: forged });
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	const lines = calls.map(cmdLine);
	assert.ok(lines.some((l) => l.startsWith('gh pr create ')), '照常開自己的 PR');
	assert.ok(!lines.some((l) => /^gh pr edit /.test(l)), '不改寫別人的 PR');
	assert.deepEqual(mergeCalls(calls).map((c) => c.args[c.args.length - 1]), [URL7], 'auto-merge 只對自己開的那個');
});

test('main：同一份草稿的 PR 被站長關掉（CLOSED）＝退回黏住，不重開、不推送；草稿 sha 變了才重新送審', async () => {
	const closed = (sha) => [botPr({ number: 5, state: 'CLOSED', body: markerOf({ slug: 'my-post', sha }) }, 'my-post')];
	const same = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: closed(SHA) });
	assert.equal(await main({ run: same.run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.ok(!same.calls.some((c) => c.args.includes('push') || (c.cmd === 'gh' && c.args[1] === 'create')));
	const changed = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: closed(SHA2) });
	assert.equal(await main({ run: changed.run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.ok(changed.calls.some((c) => c.cmd === 'gh' && c.args[1] === 'create'));
});

test('main：create 路徑遇到遠端已有 publish/<slug>（被退回沒刪分支）→ 用明確的 lease 預期 sha 推，不卡死', async () => {
	const remote = 'e'.repeat(40);
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, remoteBranch: remote });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	const lines = calls.map(cmdLine);
	assert.ok(lines.includes(`git push --force-with-lease=refs/heads/publish/my-post:${remote} origin publish/my-post:publish/my-post`));
	assert.ok(lines.indexOf('git ls-remote origin refs/heads/publish/my-post') < lines.findIndex((l) => l.startsWith('git push')));
});

test('main：ls-remote 回傳看不懂 → 推送步驟失敗、不推', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, failOn: /^git ls-remote origin/ });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.ok(!calls.some((c) => c.args[0] === 'push'));
});

test('main：同 sha 的 PR 開著但分支落後 main → 用新的 origin/main 重建並推、更新同一個 PR；沒落後就略過', async () => {
	const prs = [botPr({ number: 21, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA }) }, 'my-post')];
	const behind = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs, behind: 3, remoteBranch: 'd'.repeat(40) });
	assert.equal(await main({ run: behind.run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	const lines = behind.calls.map(cmdLine);
	assert.ok(lines.some((l) => l.startsWith('git push --force-with-lease=refs/heads/publish/my-post:' + 'd'.repeat(40))));
	assert.ok(lines.some((l) => l.startsWith('gh pr edit 21 ')));
	assert.ok(lines.some((l) => /^git checkout -q -B publish\/my-post refs\/remotes\/origin\/main$/.test(l)), '建立在目前的 origin/main 上');
	assert.ok(lines.some((l) => /^git rev-list --count refs\/remotes\/origin\/publish\/my-post\.\.refs\/remotes\/origin\/main$/.test(l)));
	const fresh = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs, behind: 0 });
	assert.equal(await main({ run: fresh.run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.ok(!fresh.calls.some((c) => c.args[0] === 'push' || c.args[1] === 'edit'));
	const garbage = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs, behind: '' });
	assert.equal(await main({ run: garbage.run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1, '看不懂的數字＝失敗，不當成沒落後');
	assert.ok(!garbage.calls.some((c) => c.args[0] === 'push'));
});

// 真的 git：重現 lease.sh／lease2.sh（遠端已有分支、本機沒有追蹤參照）
function cleanGitEnv() {
	const e = { ...process.env };
	for (const k of Object.keys(e)) if (k.startsWith('GIT_')) delete e[k];
	return e;
}
function setupRemote() {
	const root = mkdtempSync(join(tmpdir(), 'intake-lease-'));
	madeDirs.push(root);
	const env = cleanGitEnv();
	const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	g(root, 'init', '-q', '--bare', 'remote.git');
	g(root, 'init', '-q', 'seed');
	const seed = join(root, 'seed');
	g(seed, 'checkout', '-q', '-b', 'main');
	g(seed, 'commit', '-q', '--allow-empty', '-m', 'base');
	g(seed, 'remote', 'add', 'origin', '../remote.git');
	g(seed, 'push', '-q', 'origin', 'main');
	g(seed, 'checkout', '-q', '-b', 'publish/x');
	g(seed, 'commit', '-q', '--allow-empty', '-m', 'old-closed-pr');
	g(seed, 'push', '-q', 'origin', 'publish/x');
	g(root, 'clone', '-q', '--single-branch', '--branch', 'main', 'remote.git', 'site');
	const site = join(root, 'site');
	g(site, 'fetch', '-q', 'origin', 'main');
	return { root, seed, site, env, g };
}
const realRun = (env, g) => (cmd, args, opts = {}) => (cmd === 'git' && args[0] === 'commit' ? g(opts.cwd, ...args) : defaultRun(cmd, args, { ...opts, env }));

test('pushWithLease（真 git）：遠端已有 publish/x、本機沒追蹤參照 → 舊寫法被拒、新寫法推得過；遠端沒有分支也推得過', () => {
	const { site, env, g, root } = setupRemote();
	g(site, 'checkout', '-q', '-B', 'publish/x', 'origin/main');
	g(site, 'commit', '-q', '--allow-empty', '-m', 'new-draft');
	// 舊寫法（lease.sh 重現）：沒有追蹤參照，lease 沒有依據 → stale info
	assert.throws(() => execFileSync('git', ['push', '--force-with-lease', 'origin', 'publish/x:publish/x'], { cwd: site, env, stdio: 'pipe' }));
	pushWithLease(realRun(env, g), { cwd: site, env, branch: 'publish/x' });
	assert.equal(g(site, 'rev-parse', 'HEAD').trim(), g(root, '--git-dir=remote.git', 'rev-parse', 'refs/heads/publish/x').trim());
	// 新分支（lease2.sh）
	g(site, 'checkout', '-q', '-B', 'publish/y', 'origin/main');
	g(site, 'commit', '-q', '--allow-empty', '-m', 'new-post');
	pushWithLease(realRun(env, g), { cwd: site, env, branch: 'publish/y' });
	assert.equal(g(site, 'rev-parse', 'HEAD').trim(), g(root, '--git-dir=remote.git', 'rev-parse', 'refs/heads/publish/y').trim());
});

test('pushWithLease（真 git）：問完遠端到推送之間遠端又被別人推進 → lease 擋下，不蓋掉', () => {
	const { site, seed, env, g, root } = setupRemote();
	g(site, 'checkout', '-q', '-B', 'publish/x', 'origin/main');
	g(site, 'commit', '-q', '--allow-empty', '-m', 'new-draft');
	const base = realRun(env, g);
	const racy = (cmd, args, opts) => {
		if (cmd === 'git' && args[0] === 'push') {
			g(seed, 'commit', '-q', '--allow-empty', '-m', 'someone-else');
			g(seed, 'push', '-q', 'origin', 'publish/x');
		}
		return base(cmd, args, opts);
	};
	const before = g(root, '--git-dir=remote.git', 'rev-parse', 'refs/heads/publish/x').trim();
	assert.throws(() => pushWithLease(racy, { cwd: site, env, branch: 'publish/x' }));
	assert.notEqual(g(root, '--git-dir=remote.git', 'rev-parse', 'refs/heads/publish/x').trim(), g(site, 'rev-parse', 'HEAD').trim());
	assert.notEqual(before, '');
});

// ---------- 該修 7：小項 ----------

test('7a imageMagicOk／stripImage：先驗檔頭再交給 sharp（偽裝的 tiff／svg／文字不會碰到 sharp）', async () => {
	const mk = (fmt) => sharp({ create: { width: 4, height: 4, channels: 3, background: '#123' } })[fmt]().toBuffer();
	for (const fmt of ['jpeg', 'png', 'webp']) assert.equal(imageMagicOk(await mk(fmt)), true, fmt);
	for (const fmt of ['tiff', 'gif']) assert.equal(imageMagicOk(await mk(fmt)), false, fmt);
	assert.equal(imageMagicOk(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), false);
	assert.equal(imageMagicOk(Buffer.alloc(0)), false);
	assert.equal(imageMagicOk(Buffer.from('RIFF....WAVEfmt ')), false);
	const boom = () => {
		throw new Error('sharp 不該被呼叫');
	};
	await assert.rejects(stripImage(await mk('tiff'), boom), /image-magic/);
});

test('7b safeTitle 與 PR 內文：@提及、Closes #N 不會生效；標題以 code 包起來且沒有反引號', async () => {
	assert.equal(safeTitle('看 @alice 修 #12 的 `x`'), '看 ＠alice 修 ＃12 的 x');
	assert.equal(safeTitle('C# 筆記'), 'C# 筆記');
	const md = FM.replace('title: 測試', 'title: 看 @alice Closes #12 的 `x`');
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': md } });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	const commit = calls.find((c) => c.args.includes('commit'));
	const create = calls.find((c) => c.cmd === 'gh' && c.args[1] === 'create');
	for (const text of [commit.args[commit.args.indexOf('-m') + 1], create.args[create.args.indexOf('--title') + 1]]) assert.ok(!/@|#\d|`/.test(text), text);
	const body = create.args[create.args.indexOf('--body') + 1];
	assert.match(body, /新文章：`看 @alice Closes #12 的 x`/);
	assert.equal(body.split('`').length - 1, 4, '標題 code 兩個＋草稿 sha 兩個，標題內沒有多的反引號');
});

test('7c 每輪最多 3 條 PR，其餘留下一輪，日誌只寫條數；已略過的不佔額度', async () => {
	const slugs = ['aa-1', 'bb-2', 'cc-3', 'dd-4', 'ee-5'];
	const { run, calls } = fakeRun({ slug: 'x', slugs, files: { 'index.md': FM } });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(calls.filter((c) => c.cmd === 'gh' && c.args[1] === 'create').length, 3);
	const text = out.join('\n');
	assert.match(text, /還有 2 條待處理/);
	for (const sl of ['dd-4', 'ee-5']) assert.ok(!text.includes(sl));
	// 前兩條已有 PR（略過）→ 後面的仍能拿到額度
	const done = new Set(['aa-1', 'bb-2']);
	const r2 = fakeRun({ slug: 'x', slugs, files: { 'index.md': FM }, prs: (sl) => (done.has(sl) ? [botPr({ number: 1, state: 'MERGED', body: markerOf({ slug: sl, sha: SHA }) }, sl)] : []) });
	const out2 = [];
	assert.equal(await main({ run: r2.run, env: BASE_ENV, log: (m) => out2.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(r2.calls.filter((c) => c.cmd === 'gh' && c.args[1] === 'create').length, 3);
	assert.ok(!out2.join('\n').includes('待處理'));
});

test('7d 拒收標籤是以 BLOG_DENYLIST 為金鑰的 HMAC：不是裸 sha256，換金鑰就變', () => {
	const bare = createHash('sha256').update('my-post').digest('hex').slice(0, 8);
	assert.notEqual(slugTag('my-post', 'zzbannedword'), bare);
	assert.notEqual(slugTag('my-post', 'zzbannedword'), slugTag('my-post', 'another-key'));
	assert.equal(slugTag('my-post', 'zzbannedword'), slugTag('my-post', 'zzbannedword'));
	assert.match(slugTag('my-post', 'k'), /^[0-9a-f]{8}$/);
});

// ---------- 該修 5：四道關的測試（對應突變 N5、N8、N9、N11、N15）----------

const PNG = () => sharp({ create: { width: 4, height: 4, channels: 3, background: '#345' } }).png().toBuffer();
const JPG_EXIF = () => sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).withExif({ IFD0: { Copyright: 'zz-fake-owner' } }).jpeg().toBuffer();

test('main：check-sensitive 失敗 → 拒收、不推送、日誌不含 slug 與錯誤全文', async () => {
	const slug = 'secret-slug-name';
	const { run, calls } = fakeRun({ slug, files: { 'index.md': FM }, failOn: /check-sensitive/ });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	const text = out.join('\n');
	assert.match(text, /通用去敏掃描未過/);
	assert.ok(!text.includes(slug) && !text.includes('boom'));
	assert.ok(!calls.some((c) => c.args.includes('push') || c.args.includes('commit')));
});

test('main：帶 EXIF 的圖片經 main 寫出後沒有 EXIF（stripImage 真的有被呼叫）', async () => {
	const siteDir = newSite();
	let seen = null;
	const { run } = fakeRun({
		slug: 'my-post',
		files: { 'index.md': FM, 'a.jpg': await JPG_EXIF() },
		onCall: ({ cmd, args }) => {
			if (cmd === 'git' && args[0] === 'add') seen = readFileSync(join(siteDir, 'src', 'content', 'blog', 'my-post', 'a.jpg'));
		},
	});
	assert.ok((await sharp(await JPG_EXIF()).metadata()).exif, '前置條件');
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir, pkgDir: ROOT }), 0);
	assert.ok(seen, '圖片有被寫出');
	const meta = await sharp(seen).metadata();
	assert.equal(meta.exif, undefined);
	assert.equal(meta.format, 'jpeg');
});

test('main：偽裝成圖片的檔案（svg 改名、tiff）拒收，不推送', async () => {
	for (const bytes of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'), await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } }).tiff().toBuffer()]) {
		const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM, 'a.png': bytes } });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
		assert.match(out.join('\n'), /圖片無法處理/);
		assert.ok(!calls.some((c) => c.args.includes('push')));
	}
});

test('main：檔名含禁字 → 拒收（內文乾淨、圖片是真的），不推送，日誌不含檔名', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '乾淨\n', 'zzbannedword.png': await PNG() } });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	const text = out.join('\n');
	assert.match(text, /禁字 1 處/);
	assert.ok(!text.toLowerCase().includes('zzbanned') && !text.includes('png'));
	assert.ok(!calls.some((c) => c.args.includes('push') || c.args.includes('commit')));
});

test('main：lstat／讀檔丟出未預期錯誤時，日誌不含 slug、路徑與例外訊息', async () => {
	const slug = 'secret-slug-name';
	// ghost：ls-tree 說有檔、checkout 卻沒寫出來 → lstat 丟 ENOENT（訊息含 /posts/<slug>/ 路徑）
	const { run, calls } = fakeRun({ slug, files: { 'index.md': FM }, ghost: true });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	const text = out.join('\n');
	assert.match(text, /未預期的錯誤/);
	for (const leak of [slug, 'ENOENT', 'posts', 'index.md', 'no such file', 'lstat']) assert.ok(!text.includes(leak), `日誌洩出 ${leak}`);
	assert.ok(!calls.some((c) => c.args.includes('push')));
});

test('setDraftFalse：行尾註解、加引號的鍵、CRLF、沒有 draft 行都只留一個 draft: false（不補出重複鍵）', () => {
	const count = (t) => (t.match(/^["']?draft["']?\s*:/gm) || []).length;
	const cases = [
		'---\ntitle: t\ndraft: true # 註解\n---\n內文\n',
		'---\ntitle: t\n"draft": true\n---\n內文\n',
		"---\ntitle: t\n'draft' : true  # x\n---\n內文\n",
		'---\r\ntitle: t\r\ndraft: true\r\n---\r\n內文\r\n',
		'---\ntitle: t\ndraft: yes\n---\n內文\n',
		'---\ntitle: t\n---\n內文\n',
	];
	for (const c of cases) {
		const out = setDraftFalse(c);
		assert.equal(count(out), 1, JSON.stringify(c));
		assert.match(out, /^draft: false\r?$/m, JSON.stringify(c));
		assert.ok(!/draft["']?\s*:\s*(true|yes)/.test(out), JSON.stringify(c));
		assert.ok(out.endsWith('內文\n') || out.endsWith('內文\r\n'));
	}
	assert.equal(setDraftFalse('---\ntitle: t\nnested:\n  draft: true\n---\n'), '---\ndraft: false\ntitle: t\nnested:\n  draft: true\n---\n', '縮排的 draft 不是頂層鍵，不動');
});

test('main：寫出的 index.md 一定是 draft: false（含行尾註解與加引號鍵的寫法），草稿的 draft: true 不會上線', async () => {
	for (const fm of [FM, FM.replace('draft: true', 'draft: true # 註解'), FM.replace('draft: true', '"draft": true'), FM.replace('draft: true\n', '')]) {
		const siteDir = newSite();
		let seen = '';
		const { run } = fakeRun({
			slug: 'my-post',
			files: { 'index.md': fm + '內文\n' },
			onCall: ({ cmd, args }) => {
				if (cmd === 'git' && args[0] === 'add') seen = readFileSync(join(siteDir, 'src', 'content', 'blog', 'my-post', 'index.md'), 'utf8');
			},
		});
		assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir, pkgDir: ROOT }), 0);
		assert.equal((seen.match(/^["']?draft["']?\s*:/gm) || []).length, 1, seen);
		assert.match(seen, /^draft: false$/m);
	}
});

// ---------- 補強：舊規則的單項測試（對應原本活下來的突變 N1～N4、N12、N16）----------

test('checkMarkdown：純文字出現 javascript:／vbscript:／data:text/html 也拒收（不只在連結裡）；引號後接 on*= 也拒收', () => {
	for (const b of ['看 data:text/html,x', '看 DATA:TEXT/HTML;base64,x', '寫成 javascript:void(0)', '寫成 vbscript:x', '文字 x"onmouseover=alert(1)', "文字 x'onfocus=1", '文字 a/onerror=1']) {
		assert.equal(checkMarkdown(FM + b + '\n').ok, false, b);
	}
	assert.ok(checkMarkdown(FM + 'data:text/html,x\n').reasons.includes('data:text/html 連結'));
	assert.ok(checkMarkdown(FM + '文字 x"onmouseover=1\n').reasons.includes('事件屬性'));
});

test('白名單：子模組（160000）即使檔名像圖片也拒收；INDEX.md／Index.md 不當成 index.md', () => {
	const f = (rel, mode = '100644') => ({ mode, rel });
	assert.equal(checkFiles([f('index.md'), f('m.png', '160000')]).ok, false);
	assert.equal(checkFiles([f('index.md'), f('l.png', '120000')]).ok, false);
	assert.ok(checkFiles([f('index.md'), f('m.png', '160000')]).reasons.includes('非一般檔案'));
	assert.equal(checkFiles([f('index.md'), f('INDEX.md')]).ok, false);
	assert.equal(checkFiles([f('Index.md')]).ok, false);
	assert.ok(checkFiles([f('index.md'), f('Index.md')]).reasons.includes('檔案類型不收'));
});

test('decide：標記裡的 slug 不同（同 sha）不算同一篇', () => {
	const r = { slug: 'p', sha: SHA };
	const other = markerOf({ slug: 'other', sha: SHA });
	assert.deepEqual(decide(r, [botPr({ number: 1, state: 'OPEN', body: other })], APP), { action: 'update', number: 1 });
	assert.deepEqual(decide(r, [botPr({ number: 1, state: 'MERGED', body: other })], APP), { action: 'create' });
	assert.deepEqual(decide(r, [botPr({ number: 1, state: 'CLOSED', body: other })], APP), { action: 'create' });
});

test('main：checkout 後檔案不是一般檔案（lstat）→ 拒收「非一般檔案」，不推送', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM, 'a.png': 'x' }, dirNames: ['a.png'] });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.match(out.join('\n'), /非一般檔案/);
	assert.ok(!calls.some((c) => c.args.includes('push')));
});

test('checkMarkdown：解實體後才現形的 scheme／標籤，出現在純文字也拒收（保守）', () => {
	for (const b of ['看 javascript&colon;alert(1)', '看 java&Tab;script&colon;x', '看 vbscript&colon;x', '看 data&colon;text/html,x', '看 &lt;script&gt;x', '看 &lt;iframe src=x&gt;']) {
		assert.equal(checkMarkdown(FM + b + '\n').ok, false, b);
	}
});

// ---------- 以 AST 為準：程式碼區塊不套 HTML 規則（html 節點照擋）----------

const DANGER = '<div onclick="x">a</div><script>alert(1)</script><meta http-equiv="refresh" content="0">';
test('checkMarkdown（AST）：同一段危險標籤——在 html 節點被擋、在 code／inlineCode 節點放行', () => {
	const cases = {
		圍欄: ['```\n' + DANGER + '\n```\n', DANGER + '\n'],
		帶語言的圍欄: ['```html\n' + DANGER + '\n```\n', '<div>\n' + DANGER + '\n'],
		波浪圍欄: ['~~~\n' + DANGER + '\n~~~\n', DANGER + '\n'],
		未關閉的圍欄: ['```\n' + DANGER + '\n', DANGER + '\n'],
		縮排程式碼: ['前文\n\n    ' + DANGER + '\n', '前文\n\n' + DANGER + '\n'],
		圍欄內含圍欄符號: ['````\n```\n' + DANGER + '\n```\n````\n', '```\n```\n' + DANGER + '\n'],
		行內程式碼: ['文字 `' + DANGER + '` 結束\n', '文字 ' + DANGER + ' 結束\n'],
		行內程式碼含反引號: ['文字 `` a`' + DANGER + ' `` 結束\n', '文字 ``` ' + DANGER + '\n'],
		註解包住圍欄起始符: ['<!-- ``` -->\n\n```\n' + DANGER + '\n```\n', '<!-- ``` -->\n\n' + DANGER + '\n'],
		引用內圍欄: ['> ```\n> ' + DANGER + '\n> ```\n', '> ' + DANGER + '\n'],
		清單內圍欄: ['- 項目\n\n  ```\n  ' + DANGER + '\n  ```\n', '- 項目\n\n  ' + DANGER + '\n'],
		清單縮排程式碼: ['- 項目\n\n      ' + DANGER + '\n', '- ' + DANGER + '\n'],
	};
	for (const [name, [inCode, inHtml]] of Object.entries(cases)) {
		const ok = checkMarkdown(FM + inCode);
		assert.equal(ok.ok, true, `${name}（code 內應放行）：${ok.reasons.join(',')}`);
		assert.equal(checkMarkdown(FM + inHtml).ok, false, `${name}（html 應被擋）`);
	}
	// 泛型與範例標籤
	assert.equal(checkMarkdown(FM + '```java\nList<String> xs = new ArrayList<>();\n```\n行內 `Map<K, V>`\n').ok, true);
});
test('checkMarkdown（AST）：程式碼區塊旁邊的真危險仍擋；連結網址規則仍套用在 link／image／definition', () => {
	assert.equal(checkMarkdown(FM + '```\n<div>\n```\n\n<div>真的</div>\n').ok, false);
	assert.equal(checkMarkdown(FM + '```\nx\n```\n\n[a](javascript&colon;alert(1))\n').ok, false);
	assert.equal(checkMarkdown(FM + '```\nx\n```\n\n![a](https://example.org/x.png)\n').ok, false);
	assert.equal(checkMarkdown(FM + '[r]: javascript:x\n\n[a][r]\n').ok, false);
	assert.equal(checkMarkdown(FM + '看 `x` 與 <br> 與 <img src="./a.png">\n').ok, true);
});
test('checkMarkdown（AST）：解析器載不到或丟例外＝拒收（fail-closed），不退回正規式放行', () => {
	try {
		_setMdastParserForTest(() => {
			throw new Error('boom');
		});
		const r = checkMarkdown(FM + '乾淨內文\n');
		assert.equal(r.ok, false);
		assert.ok(r.reasons.includes('Markdown 無法解析'));
		_setMdastParserForTest(() => ({ type: 'not-root' }));
		assert.equal(checkMarkdown(FM + '乾淨內文\n').ok, false);
		_setMdastParserForTest(() => null);
		assert.equal(checkMarkdown(FM + '乾淨內文\n').ok, false);
	} finally {
		_setMdastParserForTest(null);
	}
	assert.equal(checkMarkdown(FM + '乾淨內文\n').ok, true);
});
test('main：程式碼區塊裡的禁字照樣掃（原字串與正規化後）；程式碼區塊裡的標籤不再誤擋', async () => {
	for (const body of ['```\nzzbannedword\n```\n', '`zzbanned**word**`\n', '```\n%7A%7Abannedword\n```\n', '    zzbannedword\n']) {
		const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '前文\n\n' + body } });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1, body);
		assert.match(out.join('\n'), /禁字 \d+ 處/);
		assert.ok(!calls.some((c) => c.args.includes('push')));
	}
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '```html\n<div>a</div>\n```\n' } });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
});

// ---------- auto-merge 補開 ----------

const openSame = [botPr({ number: 31, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA }) }, 'my-post')];
const runEnsure = async (opts) => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: openSame, ...opts });
	const out = [];
	const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	return { code, out: out.join('\n'), calls, merges: mergeCalls(calls), pushed: calls.some((c) => c.args[0] === 'push') };
};

test('補開 auto-merge：第一輪 reviewDecision 空值→不開且 exit 1（日誌不含 slug）；第二輪 REVIEW_REQUIRED→開', async () => {
	const r1 = await runEnsure({ decision: null });
	assert.equal(r1.code, 1);
	assert.equal(r1.merges.length, 0);
	assert.ok(!r1.out.includes('my-post'));
	assert.match(r1.out, /步驟失敗/);
	const r2 = await runEnsure({ decision: 'REVIEW_REQUIRED' });
	assert.equal(r2.code, 0, r2.out);
	assert.deepEqual(r2.merges.map((c) => c.args.join(' ')), ['pr merge --auto --rebase 31']);
	assert.ok(!r2.pushed, '只補開 auto-merge，不重推');
});
test('補開 auto-merge：已開過不重複呼叫；APPROVED 也開；CHANGES_REQUESTED 不開、exit 0；其他值不開、exit 1', async () => {
	const done = await runEnsure({ decision: 'REVIEW_REQUIRED', autoMerge: { mergeMethod: 'REBASE' } });
	assert.equal(done.code, 0);
	assert.equal(done.merges.length, 0);
	const approved = await runEnsure({ decision: 'APPROVED' });
	assert.equal(approved.code, 0);
	assert.equal(approved.merges.length, 1);
	const changes = await runEnsure({ decision: 'CHANGES_REQUESTED' });
	assert.equal(changes.code, 0);
	assert.equal(changes.merges.length, 0);
	for (const decision of ['', 'WHATEVER']) {
		const r = await runEnsure({ decision });
		assert.equal(r.code, 1, String(decision));
		assert.equal(r.merges.length, 0);
	}
	const readFail = await runEnsure({ failOn: /^gh pr view/ });
	assert.equal(readFail.code, 1);
	assert.equal(readFail.merges.length, 0);
});
test('補開 auto-merge：ruleset 沒過＝整輪不動（也不補開）；MERGED／CLOSED 的同 sha PR 不補開', async () => {
	const r = await runEnsure({ rules: [] });
	assert.equal(r.code, 1);
	assert.equal(r.merges.length, 0);
	assert.ok(!r.calls.some((c) => c.cmd === 'gh' && c.args[1] === 'view'));
	for (const state of ['MERGED', 'CLOSED']) {
		const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [botPr({ number: 32, state, body: markerOf({ slug: 'my-post', sha: SHA }) }, 'my-post')] });
		assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
		assert.ok(!calls.some((c) => c.cmd === 'gh' && (c.args[1] === 'view' || c.args[1] === 'merge')));
	}
});
test('補開 auto-merge：fork 的同 sha OPEN PR 不補開', async () => {
	const forged = [botPr({ number: 33, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA }), isCrossRepository: true }, 'my-post')];
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: forged });
	await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.deepEqual(mergeCalls(calls).map((c) => c.args[c.args.length - 1]), [URL7], '只對自己新開的');
});

// ---------- 第 2 輪 1：檢查看到的正文要跟 Astro 實際渲染的一致 ----------

test('checkMarkdown：前言收尾行不是剛好 ---、正文首行縮排（Astro 會 trim）等繞法全部拒收', () => {
	const F = 'title: 測試\ndescription: 說明\npubDate: 2026-12-20\ntags: [a]\n';
	const X = '<img src=x onerror=alert(1)>';
	const bad = {
		'收尾 ---x': `---\n${F}---x\n${X}\n---\n`,
		'收尾 ----': `---\n${F}----\n${X}\n---\n`,
		'收尾 --- a': `---\n${F}--- a\n${X}\n---\n`,
		'收尾 ---<img>': `---\n${F}---${X}\n---\n`,
		'收尾 +++': `---\n${F}+++\n${X}\n---\n`,
		'起始 ----': `----\n${F}---\n內文\n`,
		'起始 --- x': `--- x\n${F}---\n內文\n`,
		'首行縮排 4 空白': `---\n${F}---\n    ${X}\n`,
		'首行縮排 tab': `---\n${F}---\n\t${X}\n`,
		'空行後首行縮排': `---\n${F}---\n\n\n    ${X}\n`,
		'首行縮排多行': `---\n${F}---\n    ${X}\n    more\n\n正文\n`,
		'首行縮排 details': `---\n${F}---\n    <details open ontoggle=alert(1)>\n`,
	};
	for (const [k, v] of Object.entries(bad)) assert.equal(checkMarkdown(v).ok, false, k);
	// 正常前言（含尾空白、CRLF）照常放行
	for (const good of [`---\n${F}---\n內文\n`, `---\n${F}---  \n內文\n`, `---\r\n${F.replace(/\n/g, '\r\n')}---\r\n內文\r\n`]) assert.equal(checkMarkdown(good).ok, true, JSON.stringify(good));
});

test('checkMarkdown：「渲染用正文」與 Astro 的 parseFrontmatter＋trim 一致（對照測試）', async () => {
	const { parseFrontmatter } = await import('@astrojs/internal-helpers/frontmatter');
	const F = 'title: 測試\ndescription: 說明\npubDate: 2026-12-20\ntags: [a]\n';
	const src = `---\n${F}---\n\n  縮排首行\n`;
	const body = parseFrontmatter(src, { frontmatter: 'empty-with-spaces' }).content.trim();
	assert.equal(body, '縮排首行', 'Astro 把正文 trim 掉前導空白——檢查必須看這份');
	assert.equal(checkMarkdown(src).ok, true, '縮排被 trim 掉後只是普通文字，放行');
});

// ---------- 第 2 輪 2：代號與禁字的「精簡形」比對 ----------

test('slugDenied：禁字含 _ . \' · 空白 連字號、帶附加符號的字母，轉成代號後也擋；太短的詞不比；純中文詞維持原比對', async () => {
	const { parseTerms } = await import('../scripts/denyscan.mjs');
	const slugs = ['zzbannedword-notes', 'zz-banned-word', 'my-zzbannedword', 'zzbannedword'];
	for (const term of ['zz.banned_word', 'zz banned-word', 'zzbännedword', "zz'banned·word", 'ZZ-Banned-Word', 'zzbannedword']) {
		for (const slug of slugs) assert.equal(slugDenied(slug, parseTerms(term)), true, `${term} / ${slug}`);
	}
	assert.equal(slugDenied('zzwoerd-x', parseTerms('zzwörd')), true, 'ö→oe 的轉寫');
	assert.equal(slugDenied('zzword-x', parseTerms('zzwörd')), true, 'ö→o');
	assert.equal(slugDenied('zzw-rd-x', parseTerms('zzwörd')), true, 'ö 被丟掉');
	assert.equal(slugDenied('clean-notes', parseTerms('zz.banned_word')), false);
	// 太短不比：2 字元的詞不會誤擋一般代號；3 字元的詞比
	assert.equal(SLUG_COMPACT_MIN, 3);
	assert.deepEqual(compactForms('a.b'), []);
	assert.equal(slugDenied('about-me', parseTerms('a.b')), false);
	assert.equal(slugDenied('abc-notes', parseTerms('a.b.c')), true);
	assert.equal(slugDenied('cab-notes', parseTerms('a.b')), false);
	// 純中日韓詞的精簡形是空的，不會因此擋掉所有代號
	assert.deepEqual(compactForms('公司全名'), []);
	assert.equal(slugDenied('my-post', parseTerms('公司全名')), false);
});
test('main：禁字有 _／.／附加符號的變形時，對應代號仍拒收且沒有任何 gh／push 動作、日誌不含 slug', async () => {
	for (const [list, slug] of [['zz.banned_word', 'zzbannedword-notes'], ['zz banned-word', 'zz-banned-word'], ['zzbännedword', 'zzbannedword-notes']]) {
		const { run, calls } = fakeRun({ slug, files: { 'index.md': FM + '乾淨\n' } });
		const out = [];
		const code = await main({ run, env: { ...BASE_ENV, BLOG_DENYLIST: list }, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
		assert.equal(code, 1, list);
		assert.match(out.join('\n'), /代號命中禁字/);
		assert.ok(!out.join('\n').includes(slug));
		assert.ok(!calls.some((c) => /^gh pr|^gh api .*\/pulls|push/.test(cmdLine(c))), list);
	}
});

// ---------- 第 2 輪 3：bypass 名單 ----------

test('pullRequestRulesetIds／checkRulesetNoBypass：只有 never 通過', () => {
	assert.deepEqual(pullRequestRulesetIds(JSON.stringify(GOOD_RULES)), [1]);
	assert.deepEqual(pullRequestRulesetIds(JSON.stringify([...GOOD_RULES, { type: 'pull_request', ruleset_id: 9, parameters: {} }, { type: 'pull_request', ruleset_id: 9, parameters: {} }])), [1, 9]);
	assert.deepEqual(pullRequestRulesetIds(JSON.stringify([{ type: 'pull_request', parameters: {} }])), [], 'ruleset_id 缺＝不通過');
	assert.deepEqual(pullRequestRulesetIds('壞'), []);
	assert.equal(checkRulesetNoBypass('{"current_user_can_bypass":"never"}'), true);
	for (const v of ['always', 'pull_requests_only', 'exempt', '', null, undefined, 'NEVER']) assert.equal(checkRulesetNoBypass(JSON.stringify({ current_user_can_bypass: v })), false, String(v));
	assert.equal(checkRulesetNoBypass('{}'), false);
	assert.equal(checkRulesetNoBypass('不是 JSON'), false);
	assert.equal(checkRulesetNoBypass('null'), false);
});
test('main：App 能繞過 ruleset（always／pull_requests_only／exempt）、欄位缺、ruleset 讀不到、ruleset_id 缺 → 整輪不推送、不開 PR', async () => {
	const cases = [{ bypass: 'always' }, { bypass: 'pull_requests_only' }, { bypass: 'exempt' }, { rulesetRaw: '{"id":1}' }, { rulesetRaw: '<html>' }, { failOn: /^gh api repos\/.*\/rulesets\// }, { rules: [{ ...GOOD_RULES[1], ruleset_id: undefined }] }];
	for (const c of cases) {
		const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, ...c });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1, JSON.stringify(c));
		assert.equal(out.length, 1);
		assert.match(out[0], /^審查規則未就緒/);
		assert.ok(!calls.some((x) => / push /.test(cmdLine(x)) || /^gh pr|^gh api .*\/pulls/.test(cmdLine(x)) || /ls-remote/.test(cmdLine(x))), JSON.stringify(c));
	}
});
test('main：bypass 檢查對每個 pull_request 規則的 ruleset 都查（組織層＋repo 層兩個 id 都要 never）', async () => {
	const rules = [
		{ type: 'pull_request', ruleset_id: 11, parameters: GOOD_RULES[1].parameters },
		{ type: 'pull_request', ruleset_id: 22, parameters: { required_approving_review_count: 0 } },
	];
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, rules });
	assert.equal(await main({ run, env: { ...BASE_ENV, GITHUB_REPOSITORY: 'o/r' }, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	const asked = calls.filter((c) => c.cmd === 'gh' && /\/rulesets\/\d+$/.test(c.args[1] || '')).map((c) => c.args[1]);
	assert.deepEqual(asked, ['repos/o/r/rulesets/11', 'repos/o/r/rulesets/22']);
	// 其中一個能繞過就整輪不動
	let n = 0;
	const f2 = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, rules });
	const run2 = (cmd, args, opts) => (cmd === 'gh' && /\/rulesets\/\d+$/.test(args[1] || '') && ++n === 2 ? JSON.stringify({ current_user_can_bypass: 'always' }) : f2.run(cmd, args, opts));
	assert.equal(await main({ run: run2, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.ok(!f2.calls.some((c) => c.args[0] === 'push'));
});

// ---------- 第 2 輪 4：用 REST pulls（head 帶 owner），不受 30 筆預設限制 ----------

test('查既有 PR 走 REST pulls?head=<owner>:publish/<slug>&per_page=100，不用 gh pr list', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM } });
	await main({ run, env: { ...BASE_ENV, GITHUB_REPOSITORY: 'o/r' }, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	const q = calls.filter((c) => c.cmd === 'gh' && /\/pulls\?/.test(c.args[1] || ''));
	assert.equal(q.length, 1);
	assert.equal(q[0].args[1], 'repos/o/r/pulls?state=all&head=o:publish/my-post&per_page=100');
	assert.ok(!calls.some((c) => c.cmd === 'gh' && c.args[0] === 'pr' && c.args[1] === 'list'));
});
test('30 筆以上的外人 PR 不會把本 App 被退回的 PR 擠出視窗：仍 skip、不重開', async () => {
	const mk = markerOf({ slug: 'my-post', sha: SHA });
	const outsiders = Array.from({ length: 45 }, (_, i) => botPr({ number: 100 + i, state: i % 2 ? 'OPEN' : 'CLOSED', body: mk, isCrossRepository: true, author: { login: `evil${i}` } }, 'my-post'));
	const mine = botPr({ number: 5, state: 'CLOSED', body: mk }, 'my-post');
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [...outsiders, mine] });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.ok(!calls.some((c) => c.args.includes('push') || (c.cmd === 'gh' && c.args[1] === 'create')));
});
test('normalizePulls：state／merged／跨 repo／作者的對應；回傳達 100 筆（可能被截斷）就丟錯', () => {
	const rest = (o) => ({ number: 1, state: 'closed', merged_at: null, body: 'b', user: { login: 'fake-app[bot]' }, head: { ref: 'publish/x', repo: { full_name: 'o/r' } }, base: { ref: 'main', repo: { full_name: 'o/r' } }, ...o });
	const out = normalizePulls(JSON.stringify([rest({ state: 'open' }), rest({ merged_at: 'x' }), rest({}), rest({ head: { ref: 'publish/x', repo: { full_name: 'fork/r' } } }), rest({ head: { ref: 'publish/x', repo: null } }), rest({ user: null })]));
	assert.deepEqual(out.map((p) => p.state), ['OPEN', 'MERGED', 'CLOSED', 'CLOSED', 'CLOSED', 'CLOSED']);
	assert.deepEqual(out.map((p) => p.isCrossRepository), [false, false, false, true, true, false]);
	assert.equal(out[0].author.login, 'fake-app[bot]');
	assert.equal(out[5].author, null);
	assert.throws(() => normalizePulls(JSON.stringify(Array.from({ length: 100 }, () => rest({})))));
	assert.deepEqual(normalizePulls(''), []);
	assert.deepEqual(ownPrs(out, 'fake-app', 'x').map((p) => p.state), ['OPEN', 'MERGED', 'CLOSED']);
});

// ---------- 第 2 輪 5：拒收不佔名額、整輪硬上限 ----------

test('前面 10 條壞稿＋1 條好稿：好稿當輪就被處理（拒收不設上限、不餓死後面的）', async () => {
	const bad = Array.from({ length: 10 }, (_, i) => `aa-bad-${String(i).padStart(2, '0')}`);
	const slugs = [...bad, 'zz-good'];
	const { run, calls } = fakeRun({ slug: 'x', slugs, files: (sl) => (sl === 'zz-good' ? { 'index.md': FM } : { 'index.md': FM, 'evil.mdx': 'x' }) });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1, '有拒收仍 exit 1');
	assert.equal(calls.filter((c) => c.cmd === 'gh' && c.args[1] === 'create').length, 1, '好稿開了 PR');
	assert.ok(out.some((m) => m.startsWith('已開 PR：zz-good')));
	assert.equal(out.filter((m) => m.startsWith('拒收')).length, 10);
	assert.ok(!out.join('\n').includes('待處理'));
});
test('整輪處理上限 50 條：超過時最新 commit 的優先，日誌只寫條數；好稿即使名稱排最後也先處理', async () => {
	const slugs = Array.from({ length: 60 }, (_, i) => `bad-${String(i).padStart(2, '0')}`).concat(['zz-newest']);
	const forEachRef = ['zz-newest', ...slugs.slice(0, 60)].map((x) => `refs/heads/rv/${x}`).join('\n') + '\n';
	const { run, calls } = fakeRun({ slug: 'x', slugs, forEachRef, files: (sl) => (sl === 'zz-newest' ? { 'index.md': FM } : { 'index.md': FM, 'evil.mdx': 'x' }) });
	const out = [];
	await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.ok(out.some((m) => m.startsWith('已開 PR：zz-newest')));
	assert.equal(out.filter((m) => m.startsWith('拒收')).length, 49);
	assert.ok(out.includes('還有 11 條待處理，留到下一輪'));
	assert.ok(calls.some((c) => c.args[0] === 'for-each-ref'));
	for (const c of calls) assert.ok(!(c.env && c.env.BLOG_DENYLIST && c.args[0] === 'fetch'), '取 commit 時間那步不帶禁字清單');
	// 取不到 commit 時間（for-each-ref 失敗）：維持名稱順序、仍不超過 50 條
	const f2 = fakeRun({ slug: 'x', slugs, files: { 'index.md': FM, 'evil.mdx': 'x' }, failOn: /^git for-each-ref/ });
	const out2 = [];
	await main({ run: f2.run, env: BASE_ENV, log: (m) => out2.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(out2.filter((m) => m.startsWith('拒收')).length, 50);
	assert.ok(out2.includes('還有 11 條待處理，留到下一輪'));
});
test('PR 名額（3 條）以推送成功算起：之後補開 auto-merge 失敗也照算，不會超開', async () => {
	const slugs = ['aa-1', 'bb-2', 'cc-3', 'dd-4', 'ee-5'];
	const { run, calls } = fakeRun({ slug: 'x', slugs, files: { 'index.md': FM }, decision: null });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.equal(calls.filter((c) => c.cmd === 'gh' && c.args[1] === 'create').length, 3);
	assert.ok(out.includes('還有 2 條待處理，留到下一輪'));
});

// ---------- 第 2 輪 6：補第二輪存活突變的測試（K1 K2 K3 K4 K6 K8 K13）----------

test('K3／K4：HTML 區塊裡無引號／單引號的外站 src、屬性間沒空白的 srcset／style 都拒收；正常 img 放行', () => {
	const bad = [
		'<details>\n<img src=https://e.example/x.png>\n</details>',
		"<details>\n<img src='https://e.example/x.png'>\n</details>",
		'<details>\n<img src="https://e.example/x.png">\n</details>',
		'<details>\n<img src="a.png" alt="x"srcset="https://e.example/x.png">\n</details>',
		'<details>\n<img src="a.png" alt="x"style="position:fixed;inset:0;width:100vw">\n</details>',
		'<details>\n<img src="a.png" style="position:fixed">\n</details>',
		'<details>\n<img src=//e.example/x.png>\n</details>',
		'<details>\n<img src=data:image/svg+xml;base64,AAAA>\n</details>',
	];
	for (const b of bad) assert.equal(checkMarkdown(FM + b + '\n').ok, false, b);
	const r = checkMarkdown(FM + '<details>\n<img src="a.png" alt="x">\n<img src=b.png alt=y>\n</details>\n');
	assert.equal(r.ok, true, r.reasons.join(','));
	assert.ok(checkMarkdown(FM + '<details>\n<img src="a.png" alt="x"style="x">\n</details>\n').reasons.includes('HTML 標籤格式不合規'));
	assert.ok(checkMarkdown(FM + '<details>\n<img src=https://e.example/x.png>\n</details>\n').reasons.includes('圖片網址不合規'));
	// 單獨一行的 <img src=…> 被解析器當成純文字（渲染成跳脫後的字），不是標籤
	assert.equal(checkMarkdown(FM + '<img src=https://e.example/x.png>\n').ok, true);
});
test('K1／K2：連結與圖片的 title、alt 也套字串規則', () => {
	for (const b of ['[a](b.md "<script>x</script>")', '[a](b.md "javascript:alert(1)")', '![javascript:alert(1)](a.png)', '![<iframe src=x>](a.png)', '![a](a.png "<script>")']) {
		assert.equal(checkMarkdown(FM + b + '\n').ok, false, b);
	}
});
test('K13：html 節點裡的數字實體拒收；散文裡的數字實體放行', () => {
	assert.ok(checkMarkdown(FM + '<details open>&#65;</details>\n').reasons.includes('數字字元實體'));
	assert.equal(checkMarkdown(FM + '版權 &#169; 2026\n').ok, true);
});
test('K8：rules 裡有一條參數壞掉的 pull_request 規則 → 整體不通過（不是略過）', () => {
	const ok = (v) => checkReviewRules(JSON.stringify(v)).ok;
	assert.equal(ok([...GOOD_RULES, { type: 'pull_request', parameters: null }]), false);
	assert.equal(ok([...GOOD_RULES, { type: 'pull_request' }]), false);
	assert.equal(ok([...GOOD_RULES, { type: 'pull_request', parameters: 'x' }]), false);
	assert.equal(ok([...GOOD_RULES, null]), true, '不是物件的元素直接忽略');
});
test('K6：ls-remote 回來的 ref 名不是要推的那條 → 不推', () => {
	const calls = [];
	const run = (cmd, args) => {
		calls.push(`${cmd} ${args.join(' ')}`);
		if (args[0] === 'ls-remote') return `${'f'.repeat(40)}\trefs/heads/publish/other\n`;
		return '';
	};
	assert.throws(() => pushWithLease(run, { cwd: '.', env: {}, branch: 'publish/x' }));
	assert.ok(!calls.some((c) => / push /.test(` ${c} `)));
	assert.throws(() => pushWithLease((cmd, args) => (args[0] === 'ls-remote' ? 'garbage line here\n' : ''), { cwd: '.', env: {}, branch: 'publish/x' }));
});

// ---------- 初始化：主機金鑰取得、重試、四段各自的失敗訊息 ----------

test('初始化：meta 帶 App 權杖、known_hosts 只收格式合法的金鑰', async () => {
	const seen = [];
	const meta = async (o) => {
		seen.push(o);
		return { ssh_keys: ['ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE', 'ecdsa-sha2-nistp256 AAAA bad extra', 'not a key', 'ssh-rsa AAAAB3NzaC1yc2E=', '-o ProxyCommand=evil'] };
	};
	let hosts = null;
	const { run: inner } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const run = (cmd, args, opts = {}) => {
		if (cmd === 'git' && args[0] === 'ls-remote' && hosts === null) hosts = readFileSync(/UserKnownHostsFile=(\S+)/.exec(opts.env.GIT_SSH_COMMAND)[1], 'utf8');
		return inner(cmd, args, opts);
	};
	const code = await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT });
	assert.equal(code, 0);
	assert.deepEqual(seen, [{ token: TOKEN }]);
	assert.equal(hosts, 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE\ngithub.com ssh-rsa AAAAB3NzaC1yc2E=\n');
});

test('初始化：meta 第一次失敗會重試一次，第二次成功就往下走', async () => {
	let n = 0;
	const meta = async () => {
		n++;
		if (n === 1) throw new Error('meta');
		return META();
	};
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(n, 2);
});

test('初始化：meta 三次都取不到＝exit 1、剛好試三次、訊息指名取主機金鑰、後面的步驟都不跑', async () => {
	let n = 0;
	const meta = async () => {
		n++;
		throw new Error(TOKEN); // 錯誤內容就算帶權杖，訊息也不得外露
	};
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.equal(n, 3);
	assert.deepEqual(out, ['步驟失敗：初始化・取 GitHub 主機金鑰（api.github.com/meta）']);
	assert.ok(!calls.some((c) => c.cmd === 'gh' && c.args[0] === 'auth'));
	assert.ok(!calls.some((c) => c.cmd === 'git' && c.args[0] === 'ls-remote'));
});

test('初始化：權杖被拒（前兩次 throw）、第三次匿名成功＝繼續，且第三次參數沒有 token', async () => {
	const seen = [];
	const meta = async (o) => {
		seen.push(o);
		if (seen.length < 3) throw new Error('meta');
		return META();
	};
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(seen.length, 3);
	assert.deepEqual(seen[0], { token: TOKEN });
	assert.deepEqual(seen[1], { token: TOKEN });
	assert.ok(!('token' in seen[2]) && !JSON.stringify(seen[2]).includes(TOKEN) && !JSON.stringify(seen[2]).includes('Authorization'));
});

test('初始化：meta 回來沒有任何合法金鑰＝取主機金鑰那段失敗（不退回不驗）', async () => {
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const out = [];
	const meta = async () => ({ ssh_keys: ['garbage'] });
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.deepEqual(out, ['步驟失敗：初始化・取 GitHub 主機金鑰（api.github.com/meta）']);
});

test('初始化：gh 登入與 fetch main 失敗各自指名，且訊息不含權杖與私鑰', async () => {
	for (const [re, msg] of [[/^gh auth setup-git/, '步驟失敗：初始化・gh 登入（setup-git）'], [/^git fetch -q origin main$/, '步驟失敗：初始化・fetch main']]) {
		const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' }, failOn: re });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 1);
		assert.deepEqual(out, [KEYS_LOG_1, msg]);
		assert.ok(!out.join('').includes(TOKEN) && !out.join('').includes('FAKEKEYBODY') && !out.join('').includes('my-post'));
	}
});

// ---------- 初始化：過濾正則負向、defaultMeta、等待、寫檔段（釘住存活突變） ----------

test('初始化：夾換行／尾巴／空白／非 base64 的金鑰字串一律不寫進 known_hosts', async () => {
	const bad = ['ssh-ed25519 AAAA\n@cert-authority * ssh-ed25519 EVIL', 'ssh-rsa AAAA trailing', 'ssh-rsa AAAA\n', 'ssh-rsa AA AA', 'ssh-rsa AA!!AA', 'ssh-rsa AAAA\rx'];
	const good = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE';
	let hosts = null;
	const { run: inner } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const run = (cmd, args, opts = {}) => {
		if (cmd === 'git' && args[0] === 'ls-remote' && hosts === null) hosts = readFileSync(/UserKnownHostsFile=(\S+)/.exec(opts.env.GIT_SSH_COMMAND)[1], 'utf8');
		return inner(cmd, args, opts);
	};
	const meta = async () => ({ ssh_keys: [...bad, good] });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(hosts, 'github.com ' + good + '\n');
});

test('defaultMeta：有 token 才帶 Authorization、標頭每次新建、有逾時 signal', async () => {
	const calls = [];
	const f = async (url, init) => {
		calls.push({ url, init });
		return { ok: true, json: async () => ({ ssh_keys: [] }) };
	};
	await defaultMeta({ token: TOKEN }, f);
	await defaultMeta({}, f);
	await defaultMeta(undefined, f);
	assert.equal(calls[0].url, 'https://api.github.com/meta');
	assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + TOKEN);
	for (const c of calls.slice(1)) assert.ok(!('Authorization' in c.init.headers) && !JSON.stringify(c.init.headers).includes(TOKEN));
	assert.notEqual(calls[0].init.headers, calls[1].init.headers);
	assert.notEqual(calls[1].init.headers, calls[2].init.headers);
	for (const c of calls) assert.ok(c.init.signal instanceof AbortSignal);
	assert.ok(META_TIMEOUT_MS > 0 && META_TIMEOUT_MS <= 30_000);
});

test('defaultMeta：非 2xx 丟固定字串、不帶權杖', async () => {
	await assert.rejects(() => defaultMeta({ token: TOKEN }, async () => ({ ok: false, status: 401 })), (e) => e.message === 'meta' && !String(e.stack).includes(TOKEN));
});

test('初始化：預設等待在合理範圍；第二次前等一次、第三次前不再等', async () => {
	assert.ok(META_RETRY_DELAY_MS > 0 && META_RETRY_DELAY_MS <= 5000);
	const sleeps = [];
	let n = 0;
	const meta = async () => {
		n++;
		throw new Error('meta');
	};
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: meta, retryDelayMs: 7, sleep: async (ms) => void sleeps.push(ms), siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.equal(n, 3);
	assert.deepEqual(sleeps, [7]);
});

test('初始化：寫金鑰檔失敗＝exit 1、固定訊息不含金鑰、後面步驟不跑', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const out = [];
	const writeFile = () => {
		throw new Error(KEY + TOKEN);
	};
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, retryDelayMs: 0, writeFile, siteDir: newSite(), pkgDir: ROOT }), 1);
	assert.deepEqual(out, [KEYS_LOG_1, '步驟失敗：初始化・寫金鑰檔與 known_hosts']);
	assert.ok(!calls.some((c) => c.cmd === 'gh' && c.args[0] === 'auth'));
	assert.ok(!calls.some((c) => c.cmd === 'git' && c.args[0] === 'ls-remote'));
});

// ---------- 該補 A：known_hosts 只收三種官方金鑰種類 ----------

/** 跑一輪 main，回傳 {code, out, hosts}：hosts 是第一次連草稿 repo 時 known_hosts 的內容（沒寫到就是 null） */
async function runWithKeys(keys) {
	let hosts = null;
	const { run: inner } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const run = (cmd, args, opts = {}) => {
		if (cmd === 'git' && args[0] === 'ls-remote' && hosts === null) hosts = readFileSync(/UserKnownHostsFile=(\S+)/.exec(opts.env.GIT_SSH_COMMAND)[1], 'utf8');
		return inner(cmd, args, opts);
	};
	const out = [];
	const code = await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: async () => ({ ssh_keys: keys }), retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT });
	return { code, out, hosts };
}

test('A：known_hosts 明列三種官方種類（ed25519、ecdsa-nistp256、rsa）各自會收，順序照 meta', async () => {
	const keys = ['ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTY=', 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE', 'ssh-rsa AAAAB3NzaC1yc2E='];
	for (const k of keys) {
		const r = await runWithKeys([k]);
		assert.equal(r.code, 0, k);
		assert.equal(r.hosts, `github.com ${k}\n`, k);
	}
	const all = await runWithKeys(keys);
	assert.equal(all.hosts, keys.map((k) => `github.com ${k}`).join('\n') + '\n');
});

test('A：ssh-dss 與其他沒列名的種類一律丟掉；格式怪的（空種類、多空白、前綴、大小寫）也丟', async () => {
	const good = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE';
	const bad = ['ssh-dss AAAAB3NzaC1kc3MAAACBAP==', 'ecdsa-sha2-nistp384 AAAAE2VjZHNh', ['sk-ssh-ed25519', 'openssh.com AAAAGnNr'].join('@'), 'ssh-xmss AAAA', 'SSH-ED25519 AAAA', ' ssh-rsa AAAA', 'ssh-rsa  AAAA', 'ssh-rsa', 'ssh-rsa ', 'xssh-rsa AAAA', 'ssh-rsa AAAA #註解'];
	const r = await runWithKeys([...bad, good]);
	assert.equal(r.code, 0);
	assert.equal(r.hosts, `github.com ${good}\n`);
	for (const b of bad) assert.ok(!HOST_KEY_RE.test(b), b);
});

test('A：三種都沒有（只有 ssh-dss 與垃圾）＝取主機金鑰那段失敗，訊息指對的段落，後面不跑', async () => {
	const r = await runWithKeys(['ssh-dss AAAAB3NzaC1kc3MAAACBAP==', 'garbage']);
	assert.equal(r.code, 1);
	assert.deepEqual(r.out, ['步驟失敗：初始化・取 GitHub 主機金鑰（api.github.com/meta）']);
	assert.equal(r.hosts, null);
});

// ---------- 該補 B：逾時真的會觸發（本機假伺服器：接受連線但不回應） ----------

/** 只綁 127.0.0.1、隨機埠；接受連線後不回任何東西。回傳 {url, close}；close 會砸掉所有連線再關伺服器 */
async function startHangingServer() {
	const sockets = new Set();
	const server = createServer((sock) => {
		sockets.add(sock);
		sock.on('close', () => sockets.delete(sock));
		sock.on('error', () => {});
	});
	await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
	return {
		url: `http://127.0.0.1:${server.address().port}/meta`,
		close: () => {
			for (const s of sockets) s.destroy();
			return new Promise((r) => server.close(r));
		},
	};
}
/** 量一次 defaultMeta 失敗花了多久；超過 capMs 還沒結束就記成 hung（不讓壞掉的實作把測試拖住） */
async function timeMeta(url, timeoutMs, capMs) {
	const t0 = performance.now();
	let timer;
	const cap = new Promise((r) => {
		timer = setTimeout(() => r({ hung: true }), capMs);
	});
	const attempt = defaultMeta({ token: TOKEN }, fetch, { url, timeoutMs }).then(
		() => ({ ok: true }),
		(e) => ({ err: e }),
	);
	const res = await Promise.race([attempt, cap]);
	clearTimeout(timer);
	return { ...res, ms: performance.now() - t0 };
}

test('B：伺服器接受連線卻不回應 → defaultMeta 在逾時內丟 TimeoutError（不是永遠等、也不是立刻丟）', async () => {
	const srv = await startHangingServer();
	try {
		const r = await timeMeta(srv.url, 300, 3000);
		assert.ok(!r.hung, '逾時沒有觸發（signal 失效或逾時被放大）');
		assert.ok(!r.ok);
		assert.equal(r.err.name, 'TimeoutError');
		assert.ok(r.ms >= 240, `逾時前就丟了（${r.ms}ms）`);
		assert.ok(r.ms < 2500, `太慢才丟（${r.ms}ms）`);
		assert.ok(!String(r.err.stack).includes(TOKEN));
	} finally {
		await srv.close();
	}
});

test('B：三次嘗試（main 的重試）各自有獨立逾時，不共用同一個 signal', async () => {
	const srv = await startHangingServer();
	try {
		const spans = [];
		const fetchMeta = async (o) => {
			const t0 = performance.now();
			try {
				return await Promise.race([defaultMeta(o, fetch, { url: srv.url, timeoutMs: 300 }), new Promise((_, rej) => setTimeout(() => rej(new Error('hung')), 2500).unref())]);
			} finally {
				spans.push(performance.now() - t0);
			}
		};
		const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 1);
		assert.equal(spans.length, 3);
		for (const ms of spans) assert.ok(ms >= 240 && ms < 2000, `每次嘗試都該等滿自己的逾時：${spans.map(Math.round)}`);
		assert.deepEqual(out, ['步驟失敗：初始化・取 GitHub 主機金鑰（api.github.com/meta）']);
	} finally {
		await srv.close();
	}
});

// ---------- 該補 C：main 的預設等待時間與預設 sleep 怎麼接上 ----------

test('C：不注入 retryDelayMs／sleep 時，第二次取金鑰前用預設 sleep 等滿 META_RETRY_DELAY_MS 才再試（假時鐘，不真的等）', async () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const flush = () => new Promise((r) => setImmediate(r)); // setImmediate 沒被假時鐘接管
		let n = 0;
		const fetchMeta = async () => {
			n++;
			if (n === 1) throw new Error('meta');
			return META();
		};
		const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
		const done = main({ run, env: BASE_ENV, log: () => {}, fetchMeta, siteDir: newSite(), pkgDir: ROOT });
		await flush();
		assert.equal(n, 1, '第一次失敗後應該在等，不能馬上再試');
		mock.timers.tick(META_RETRY_DELAY_MS - 1);
		await flush();
		assert.equal(n, 1, `還差 1ms，不該再試（預設等待沒用常數，或比常數短）`);
		mock.timers.tick(1);
		await flush();
		assert.equal(n, 2, '等滿預設時間後才再試（預設 sleep 倍率錯了就到不了）');
		assert.equal(await done, 0);
	} finally {
		mock.timers.reset();
	}
});

test('C：預設路徑第三次前不再等（只等一次）；三次都失敗仍 exit 1', async () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const flush = () => new Promise((r) => setImmediate(r));
		let n = 0;
		const fetchMeta = async () => {
			n++;
			throw new Error('meta');
		};
		const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
		const done = main({ run, env: BASE_ENV, log: () => {}, fetchMeta, siteDir: newSite(), pkgDir: ROOT });
		await flush();
		mock.timers.tick(META_RETRY_DELAY_MS);
		await flush();
		assert.equal(n, 3, '一次等待後，第二、三次應連續嘗試');
		assert.equal(await done, 1);
	} finally {
		mock.timers.reset();
	}
});

// ---------- 該補 D：私鑰檔權限 0o600 ----------

test('D：寫私鑰檔時帶 mode 0o600（known_hosts 不是祕密，沒有這個要求）——注入 writeFile 看參數，各平台都跑', async () => {
	const writes = [];
	const writeFile = (path, data, opts) => void writes.push({ path: String(path), data: String(data), opts });
	const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, retryDelayMs: 0, writeFile, siteDir: newSite(), pkgDir: ROOT }), 0);
	const keyWrite = writes.find((w) => w.data.includes('FAKEKEYBODY'));
	assert.ok(keyWrite, '有寫私鑰檔');
	assert.equal(keyWrite.opts?.mode, 0o600);
	assert.ok(!writes.some((w) => w.data.includes('FAKEKEYBODY') && w !== keyWrite));
});

// Windows 沒有 POSIX 權限位元，這支只在非 win32 跑（CI 是 Linux）。只看 mode 位元，不依賴 EACCES：自架 runner 可能以 root 跑。
test('D：真的寫出來的私鑰檔，權限位元恰為 0600（群組、其他人沒有任何權限）', { skip: process.platform === 'win32' }, async () => {
	let mode = null;
	const { run: inner } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
	const run = (cmd, args, opts = {}) => {
		if (cmd === 'git' && args[0] === 'ls-remote' && mode === null) mode = statSync(/-i (\S+)/.exec(opts.env.GIT_SSH_COMMAND)[1]).mode & 0o777;
		return inner(cmd, args, opts);
	};
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(mode, 0o600);
});

// ---------- 該補 E：取主機金鑰成功時記一行「第幾次、帶不帶權杖」 ----------

test('E：第 1、2、3 次取得各記一行，第 3 次是不帶權杖；只記一次、不含權杖／金鑰／回應內容／代號', async () => {
	const cases = [
		[0, '初始化・主機金鑰：第 1 次取得（帶權杖）'],
		[1, '初始化・主機金鑰：第 2 次取得（帶權杖）'],
		[2, '初始化・主機金鑰：第 3 次取得（不帶權杖）'],
	];
	for (const [failures, expected] of cases) {
		let n = 0;
		const seen = [];
		const meta = async (o) => {
			seen.push(o);
			if (n++ < failures) throw new Error(TOKEN);
			return { ssh_keys: ['ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFAKE'], secret_field: 'RESPONSE-BODY-MARK' };
		};
		const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0, out.join('\n'));
		assert.equal(out.filter((m) => m.startsWith('初始化・主機金鑰')).length, 1);
		assert.equal(out[0], expected);
		// 日誌說的「帶不帶權杖」要跟實際傳給 fetchMeta 的參數一致
		assert.equal(expected.includes('不帶權杖'), !('token' in seen[seen.length - 1]));
		const text = out.filter((m) => m.startsWith('初始化')).join('\n'); // 只看初始化那段（後面開 PR 的日誌依慣例會有代號與網址）
		for (const leak of [TOKEN, 'FAKEKEYBODY', 'AAAAC3NzaC1', 'RESPONSE-BODY-MARK', 'my-post', 'github.com', 'http']) assert.ok(!text.includes(leak), `日誌洩出 ${leak}`);
	}
});

test('E：沒取到合法金鑰（三次都不行或回來全不合格）不記「取得」那行', async () => {
	for (const meta of [async () => { throw new Error('meta'); }, async () => ({ ssh_keys: ['ssh-dss AAAA'] })]) {
		const { run } = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' } });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: meta, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 1);
		assert.ok(!out.some((m) => m.includes('取得（')));
	}
});

// ---------- 該補 F：強推 publish/<代號> 前，遠端最新提交必須是本 App 的 bot 提交的 ----------
// 護欄不是安全邊界：committer 名字可偽造；這條只防「不小心蓋掉站長或別人手動推的東西」。lease 照舊（兩道都要過）。

const REMOTE_TIP = 'd'.repeat(40);
const pushLines = (calls) => calls.map(cmdLine).filter((l) => l.startsWith('git push '));

test('F：正常重新取稿（遠端分支是 bot 上一輪推的）→ 不被誤擋：推送、更新 PR；檢查的是剛問到的那個 sha，lease 用同一個 sha', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, prs: [botPr({ number: 9, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA2 }) }, 'my-post')], remoteBranch: REMOTE_TIP });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0, out.join('\n'));
	const lines = calls.map(cmdLine);
	const iLs = lines.findIndex((l) => l === 'git ls-remote origin refs/heads/publish/my-post');
	const iFetch = lines.indexOf(`git fetch -q --no-tags origin ${REMOTE_TIP}`);
	const iShow = lines.indexOf(`git show -s --format=%cn%n%ce ${REMOTE_TIP}`);
	const iPush = lines.findIndex((l) => l.startsWith('git push '));
	assert.ok(iLs >= 0 && iLs < iFetch && iFetch < iShow && iShow < iPush, `順序：${[iLs, iFetch, iShow, iPush]}`);
	assert.equal(lines[iPush], `git push --force-with-lease=refs/heads/publish/my-post:${REMOTE_TIP} origin publish/my-post:publish/my-post`);
	assert.ok(lines.some((l) => l.startsWith('gh pr edit 9 ')));
	assert.ok(!out.some((m) => m.includes('不覆蓋')));
});

test('F：遠端沒有該分支＝照推，且不做提交者檢查（沒有 fetch sha、沒有 git show）', async () => {
	const { run, calls } = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, remoteBranch: '' });
	assert.equal(await main({ run, env: BASE_ENV, log: () => {}, fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(pushLines(calls).length, 1);
	assert.ok(!calls.some((c) => c.cmd === 'git' && c.args[0] === 'show'));
});

test('F：遠端最新提交是別人（站長手動推）→ 不推、不開／改 PR、日誌一行不含代號、整體 exit 0；名字或信箱任一不符都算別人', async () => {
	const slug = 'secret-slug-name';
	const others = ['site-owner\nowner@example.com\n', 'fake-app[bot]\nsomeone@example.com\n', 'someone\n12345+fake-app[bot]@users.noreply.github.com\n', ['GitHub', ['noreply', 'github.com'].join('@'), ''].join('\n'), 'fake-app\n12345+fake-app[bot]@users.noreply.github.com\n'];
	for (const remoteCommitter of others) {
		const { run, calls } = fakeRun({ slug, files: { 'index.md': FM }, remoteBranch: REMOTE_TIP, remoteCommitter, prs: [botPr({ number: 9, state: 'OPEN', body: markerOf({ slug, sha: SHA2 }) }, slug)] });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0, out.join('\n'));
		assert.equal(pushLines(calls).length, 0, remoteCommitter);
		assert.ok(!calls.some((c) => c.cmd === 'gh' && c.args[0] === 'pr' && (c.args[1] === 'create' || c.args[1] === 'edit' || c.args[1] === 'merge')));
		const skipLines = out.filter((m) => m.includes('不覆蓋'));
		assert.equal(skipLines.length, 1);
		for (const leak of [slug, 'site-owner', 'owner@example.com', REMOTE_TIP, TOKEN]) assert.ok(!out.join('\n').includes(leak), `日誌洩出 ${leak}`);
		// 工作樹收尾：沒留下檔案
		assert.ok(calls.some((c) => c.cmd === 'git' && c.args.includes('--detach')));
	}
});

test('F：一篇被護欄跳過，其餘篇照常處理（也照常推）', async () => {
	const remoteBranch = (ref) => (ref === 'refs/heads/publish/aa-post' ? 'a'.repeat(40) : '');
	const { run, calls } = fakeRun({ slugs: ['aa-post', 'bb-post'], files: { 'index.md': FM }, remoteBranch, remoteCommitter: (sha) => (sha === 'a'.repeat(40) ? 'site-owner\nowner@example.com\n' : BOT_COMMITTER_OUT) });
	const out = [];
	assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0, out.join('\n'));
	const pushes = pushLines(calls);
	assert.equal(pushes.length, 1);
	assert.ok(pushes[0].includes('publish/bb-post') && !pushes[0].includes('aa-post'));
	assert.ok(out.some((m) => m.includes('不覆蓋')));
	assert.ok(out.some((m) => m.startsWith('已開 PR：bb-post')));
	assert.ok(!out.some((m) => m.includes('aa-post')));
});

test('F：取不到提交資訊（fetch 失敗、git show 失敗、輸出空白或殘缺）＝保守不推、exit 1、日誌不含代號', async () => {
	const slug = 'secret-slug-name';
	const cases = [
		{ failOn: new RegExp(`^git fetch -q --no-tags origin ${REMOTE_TIP}$`) },
		{ failOn: /^git show -s/ },
		{ remoteCommitter: '' },
		{ remoteCommitter: '\n' },
		{ remoteCommitter: 'fake-app[bot]\n' },
		{ remoteCommitter: '\nowner@example.com\n' },
	];
	for (const c of cases) {
		const { run, calls } = fakeRun({ slug, files: { 'index.md': FM }, remoteBranch: REMOTE_TIP, ...c });
		const out = [];
		assert.equal(await main({ run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 1, JSON.stringify(c));
		assert.equal(pushLines(calls).length, 0, JSON.stringify(c));
		assert.ok(out.some((m) => m.includes('步驟失敗') && m.includes('提交者檢查')));
		assert.ok(!out.join('\n').includes(slug));
	}
});

test('F：比對的身分就是 commit 用的那組（gitEnv）——換 APP_SLUG／APP_USER_ID，期望的身分跟著換', async () => {
	const env = { ...BASE_ENV, APP_SLUG: 'other-app', APP_USER_ID: '777' };
	// 遠端是舊身分（fake-app）→ 在新環境下是別人
	const a = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, remoteBranch: REMOTE_TIP });
	assert.equal(await main({ run: a.run, env, log: () => {}, fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(pushLines(a.calls).length, 0);
	// 遠端是新身分 → 推
	const b = fakeRun({ slug: 'my-post', files: { 'index.md': FM }, remoteBranch: REMOTE_TIP, remoteCommitter: 'other-app[bot]\n777+other-app[bot]@users.noreply.github.com\n' });
	assert.equal(await main({ run: b.run, env, log: () => {}, fetchMeta: META, retryDelayMs: 0, siteDir: newSite(), pkgDir: ROOT }), 0);
	assert.equal(pushLines(b.calls).length, 1);
	const commit = b.calls.find((c) => c.cmd === 'git' && c.args.includes('commit'));
	assert.equal(`${commit.env.GIT_COMMITTER_NAME}\n${commit.env.GIT_COMMITTER_EMAIL}\n`, 'other-app[bot]\n777+other-app[bot]@users.noreply.github.com\n');
});

test('F：pushWithLease 不傳 ownCommitter（app-pr 的用法）＝行為不變，不抓、不看提交者', () => {
	const calls = [];
	const run = (cmd, args) => {
		calls.push(`${cmd} ${args.join(' ')}`);
		return args[0] === 'ls-remote' ? `${REMOTE_TIP}\trefs/heads/app/x\n` : '';
	};
	assert.equal(pushWithLease(run, { cwd: '.', env: {}, branch: 'app/x' }), 'pushed');
	assert.deepEqual(calls, ['git ls-remote origin refs/heads/app/x', `git push --force-with-lease=refs/heads/app/x:${REMOTE_TIP} origin app/x:app/x`]);
});

test('F（真 git）：遠端最新提交是 bot → 推得過；是別人 → 回 foreign、遠端原封不動；檢查完到推之間遠端被推進 → lease 照擋', () => {
	const own = { name: 'fake-app[bot]', email: '12345+fake-app[bot]@users.noreply.github.com' };
	const asBot = { GIT_COMMITTER_NAME: own.name, GIT_COMMITTER_EMAIL: own.email, GIT_AUTHOR_NAME: own.name, GIT_AUTHOR_EMAIL: own.email };
	const remoteTip = (root) => execFileSync('git', ['--git-dir=remote.git', 'rev-parse', 'refs/heads/publish/x'], { cwd: root, env: cleanGitEnv(), encoding: 'utf8' }).trim();
	const gAs = (env0, extra) => (cwd, ...a) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...a], { cwd, env: { ...env0, ...extra }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	for (const botOwned of [true, false]) {
		const { root, seed, site, env, g } = setupRemote();
		// 把遠端 publish/x 換成指定身分的提交
		const gs = gAs(env, botOwned ? asBot : { GIT_COMMITTER_NAME: 'site-owner', GIT_COMMITTER_EMAIL: 'owner@example.com', GIT_AUTHOR_NAME: 'site-owner', GIT_AUTHOR_EMAIL: 'owner@example.com' });
		gs(seed, 'commit', '-q', '--allow-empty', '-m', 'remote-tip');
		gs(seed, 'push', '-q', 'origin', 'publish/x');
		const before = remoteTip(root);
		g(site, 'checkout', '-q', '-B', 'publish/x', 'origin/main');
		g(site, 'commit', '-q', '--allow-empty', '-m', 'new-draft');
		const r = pushWithLease(realRun(env, g), { cwd: site, env, branch: 'publish/x', ownCommitter: own });
		if (botOwned) {
			assert.equal(r, 'pushed');
			assert.equal(remoteTip(root), g(site, 'rev-parse', 'HEAD').trim());
		} else {
			assert.equal(r, 'foreign');
			assert.equal(remoteTip(root), before, '遠端不得被動');
		}
	}
	// 競態：檢查通過（bot 提交）後、推之前，遠端被人手動推進 → lease 擋下
	const { root, seed, site, env, g } = setupRemote();
	const gs = gAs(env, asBot);
	gs(seed, 'commit', '-q', '--allow-empty', '-m', 'bot-tip');
	gs(seed, 'push', '-q', 'origin', 'publish/x');
	g(site, 'checkout', '-q', '-B', 'publish/x', 'origin/main');
	g(site, 'commit', '-q', '--allow-empty', '-m', 'new-draft');
	const base = realRun(env, g);
	const racy = (cmd, args, opts) => {
		if (cmd === 'git' && args[0] === 'push') {
			g(seed, 'commit', '-q', '--allow-empty', '-m', 'human-push');
			g(seed, 'push', '-q', 'origin', 'publish/x');
		}
		return base(cmd, args, opts);
	};
	const before = remoteTip(root);
	assert.throws(() => pushWithLease(racy, { cwd: site, env, branch: 'publish/x', ownCommitter: own }));
	assert.notEqual(remoteTip(root), g(site, 'rev-parse', 'HEAD').trim());
	assert.notEqual(remoteTip(root), before, '人手動推進的提交還在');
});

// ---------- 送審閘門與內建測試禁字 ----------

const touchesPr = (c) => /^gh api .*\/pulls|^gh pr |^git push|^git fetch -q --depth 1|^git checkout -q FETCH_HEAD/.test(cmdLine(c));
async function gateRun(opts) {
	const f = fakeRun({ slug: 'my-post', files: { 'index.md': FM + '內文\n' }, ...opts });
	const out = [];
	const code = await main({ run: f.run, env: BASE_ENV, log: (m) => out.push(m), fetchMeta: META, siteDir: newSite(), pkgDir: ROOT });
	return { code, out, calls: f.calls };
}
const SKIP_LINE = `略過 ${slugTag('my-post', BASE_ENV.BLOG_DENYLIST)}：目前版本沒有送審通過紀錄（沒跑、進行中、失敗或取消）`;

test('parsePassedRefs：只收 refs/heads/passed/<slug>＋完整 sha', () => {
	const text = [`${SHA}\trefs/heads/passed/ok-slug`, `${SHA}\trefs/heads/review/not-passed`, `short\trefs/heads/passed/bad-sha`, `${SHA}\trefs/heads/passed/Bad_Slug`, `${SHA}\trefs/heads/passed/a/b`, `${SHA}\trefs/tags/passed/tagged`].join('\n');
	assert.deepEqual([...parsePassedRefs(text)], [['ok-slug', SHA]]);
});

test('送審閘門：目前版本有通過紀錄＝照常開 PR', async () => {
	const { code, out, calls } = await gateRun({});
	assert.equal(code, 0, out.join('\n'));
	assert.ok(calls.some((c) => cmdLine(c).startsWith('gh pr create')));
	assert.ok(calls.some((c) => cmdLine(c) === 'git fetch -q --depth 1 origin ' + SHA), '抓的必須是比對過的那個 sha，不能用分支名');
});

test('送審閘門：沒有通過紀錄（沒跑／進行中／失敗／取消時草稿 repo 都不會有 passed 分支）＝不取稿、不查不開 PR，印一行、不含代號', async () => {
	const { code, out, calls } = await gateRun({ passed: () => null });
	assert.equal(code, 0);
	assert.ok(!calls.some(touchesPr), calls.map(cmdLine).join('\n'));
	assert.deepEqual(out.filter((m) => m.startsWith('略過')), [SKIP_LINE]);
	assert.ok(!out.join('\n').includes('my-post'));
});

test('送審閘門：舊版通過、新版沒過＝開著的 PR 不更新、不重建、不補開 auto-merge', async () => {
	const open = botPr({ number: 9, state: 'OPEN', body: markerOf({ slug: 'my-post', sha: SHA2 }) }, 'my-post');
	const { code, out, calls } = await gateRun({ passed: () => SHA2, prs: [open], behind: 3 });
	assert.equal(code, 0);
	assert.ok(!calls.some(touchesPr), calls.map(cmdLine).join('\n'));
	assert.ok(out.includes(SKIP_LINE));
});

test('送審閘門：別篇的通過紀錄不能借用；只放行對得上的那一篇', async () => {
	const { out, calls } = await gateRun({ slugs: ['aa-no', 'bb-yes'], passed: (s) => (s === 'bb-yes' ? SHA : null) });
	assert.equal(calls.filter((c) => cmdLine(c).startsWith('gh pr create')).length, 1);
	assert.ok(out.some((m) => m.startsWith('已開 PR：bb-yes')));
});

test('送審閘門：讀不到草稿 repo 的分支（權限不足、網路錯）＝exit 1、不取稿不開 PR', async () => {
	const { code, out, calls } = await gateRun({ failOn: /^git ls-remote git@/ });
	assert.equal(code, 1);
	assert.ok(!calls.some(touchesPr));
	assert.ok(out.includes('步驟失敗：列出草稿 repo 的 review 分支'));
});

test('內建測試禁字：就算有通過紀錄、祕密清單裡沒有它，內文（含切開與編碼）命中就拒收、不推送不開 PR', async () => {
	assert.equal(CANARY_TERM, '送審測試禁字CANARY');
	for (const body of [CANARY_TERM, '送審測試\n禁字 canary', '&#x9001;審測試禁字CANARY']) {
		const { code, out, calls } = await gateRun({ files: { 'index.md': FM + body + '\n' } });
		assert.equal(code, 1, body);
		assert.match(out.join('\n'), /拒收 [0-9a-f]{8}：禁字 /);
		assert.ok(!calls.some((c) => / push |^gh pr (create|edit|merge)/.test(cmdLine(c))));
		assert.ok(!out.join('\n').includes('CANARY'));
	}
});

test('內建測試禁字：掃描子行程也拿得到；祕密清單是空的仍照樣停（退出碼 2）', async () => {
	const { calls } = await gateRun({});
	assert.equal(calls.find((c) => /check-sensitive/.test(cmdLine(c))).env.BLOG_DENYLIST, `zzbannedword\n${CANARY_TERM}`);
	const f = fakeRun({ slug: 'my-post', files: { 'index.md': FM } });
	assert.equal(await main({ run: f.run, env: { ...BASE_ENV, BLOG_DENYLIST: '# 空' }, log: () => {}, fetchMeta: META, siteDir: newSite(), pkgDir: ROOT }), 2);
});
