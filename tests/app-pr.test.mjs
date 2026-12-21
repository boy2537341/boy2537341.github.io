// node --test tests/*.test.mjs
// App 代開 PR 的單元測試：純函式與用注入的假執行器跑 main（不碰網路、不碰真 git）。權杖一律自造假值。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validBranch, validSha, appBranchOf, githubPathHits, parsePaths, commitCountOk, markerOf, parseMarker, ownAppPrs, decideAppPr, buildPrBody, main } from '../scripts/app-pr.mjs';
import { decide as intakeDecide, ownPrs as intakeOwnPrs, parseMarker as intakeParseMarker, pushWithLease } from '../scripts/intake.mjs';

const SHA = 'a'.repeat(40);
const SHA2 = 'b'.repeat(40);
const BRANCH = 'post/my-article';
const APP_BRANCH = 'app/post-my-article';
const APP = 'fake-app';
const TOKEN = ['ghs', 'FAKETOKEN0123456789abcdefghijklmnop'].join('_');
const PR_URL = 'https://github.com/boy2537341/boy2537341.github.io/pull/11';
const ENV = { GH_TOKEN: TOKEN, APP_SLUG: APP, INPUT_BRANCH: BRANCH, INPUT_SHA: SHA, GITHUB_REPOSITORY: 'boy2537341/boy2537341.github.io', PATH: process.env.PATH };

test('validBranch：白名單前綴、小寫英數與連字號、長度 ≤80', () => {
	for (const ok of ['post/foo', 'fix/a-b-c', 'content/x1', 'feat/a', 'chore/a-1', 'style/z', `post/${'a'.repeat(75)}`]) assert.equal(validBranch(ok), true, ok);
	for (const bad of ['', 'main', 'post/', 'post/Foo', 'post/foo_bar', 'post/foo--bar', 'post/-foo', 'post/foo-', 'post/a/b', 'app/post-foo', 'publish/foo', 'review/foo', 'refs/heads/post/foo', 'post/foo bar', 'post/foo\n', '../post/foo', 'post/..', `post/${'a'.repeat(76)}`, null, undefined, 5]) assert.equal(validBranch(bad), false, String(bad));
});

test('validSha：40 碼小寫十六進位', () => {
	assert.equal(validSha(SHA), true);
	for (const bad of ['A'.repeat(40), 'a'.repeat(39), 'a'.repeat(41), 'g'.repeat(40), 'HEAD', '', null, `${SHA}\n`]) assert.equal(validSha(bad), false);
});

test('appBranchOf：只換第一個斜線；不合規回 null', () => {
	assert.equal(appBranchOf('post/foo'), 'app/post-foo');
	assert.equal(appBranchOf('feat/a-b'), 'app/feat-a-b');
	assert.equal(appBranchOf('main'), null);
	assert.equal(appBranchOf('post/Foo'), null);
});

test('githubPathHits：.github/ 底下任何路徑（含大小寫、./、反斜線、.github 本身）都算；相似名稱不算', () => {
	assert.equal(githubPathHits(['src/a.md', 'README.md']), 0);
	assert.equal(githubPathHits(['.github/workflows/x.yml']), 1);
	assert.equal(githubPathHits(['src/a.md', '.GitHub/CODEOWNERS', './.github/x', '.github\\workflows\\y.yml', '.github']), 4);
	assert.equal(githubPathHits(['docs/.github/x', '.githubx/y', 'github/z', '.git/hooks/pre-commit']), 0);
});

test('parsePaths：NUL 與換行都當分隔、去重、去空', () => {
	assert.deepEqual(parsePaths('a.md\0b.md\0\n\0a.md\0'), ['a.md', 'b.md']);
	assert.deepEqual(parsePaths('x\n.github/y\0'), ['x', '.github/y']);
	assert.deepEqual(parsePaths(''), []);
});

test('commitCountOk：1～10；0、11、非數字都不通過', () => {
	for (const ok of ['1\n', '10', ' 5 ']) assert.equal(commitCountOk(ok), true, ok);
	for (const bad of ['0', '11', '', 'x', '-1', '1.5', '1\n2']) assert.equal(commitCountOk(bad), false, bad);
});

test('marker 往返；找不到、壞格式回 null；與取稿標記互不認得', () => {
	const m = markerOf({ branch: BRANCH, sha: SHA });
	assert.equal(m, `<!-- app-pr branch=${BRANCH} sha=${SHA} -->`);
	assert.deepEqual(parseMarker(`前文\n${m}\n後文`), { branch: BRANCH, sha: SHA });
	assert.equal(parseMarker('沒有標記'), null);
	assert.equal(parseMarker(null), null);
	assert.equal(parseMarker(`<!-- app-pr branch=${BRANCH} sha=short -->`), null);
	assert.equal(parseMarker(`<!-- intake slug=foo drafts_sha=${SHA} -->`), null);
	assert.equal(intakeParseMarker(m), null);
});

const botPr = (p) => ({ number: 11, state: 'OPEN', body: markerOf({ branch: BRANCH, sha: SHA }), author: { login: `app/${APP}` }, isCrossRepository: false, baseRefName: 'main', headRefName: APP_BRANCH, ...p });

test('ownAppPrs：fork、非 bot、錯的 base／head 一律忽略；gh 與 REST 兩種 login 都收', () => {
	const prs = [botPr({}), botPr({ number: 2, author: { login: `${APP}[bot]` } }), botPr({ number: 3, author: { login: 'someone' } }), botPr({ number: 4, isCrossRepository: true }), botPr({ number: 5, baseRefName: 'dev' }), botPr({ number: 6, headRefName: 'app/other' }), botPr({ number: 7, author: null }), null];
	assert.deepEqual(ownAppPrs(prs, APP, APP_BRANCH).map((p) => p.number), [11, 2]);
	assert.deepEqual(ownAppPrs(prs, '', APP_BRANCH), []);
});

test('decideAppPr：新開／更新／沿用／略過／衝突', () => {
	const d = (prs) => decideAppPr({ branch: BRANCH, sha: SHA }, prs, APP);
	assert.deepEqual(d([]), { action: 'create' });
	assert.deepEqual(d([botPr({})]), { action: 'keep', number: 11 });
	assert.deepEqual(d([botPr({ body: markerOf({ branch: BRANCH, sha: SHA2 }) })]), { action: 'update', number: 11 });
	assert.deepEqual(d([botPr({ body: '沒有標記' })]), { action: 'conflict', number: 11 });
	assert.deepEqual(d([botPr({ body: markerOf({ branch: 'fix/other', sha: SHA }) })]), { action: 'conflict', number: 11 });
	assert.deepEqual(d([botPr({ state: 'CLOSED' })]), { action: 'skip' });
	assert.deepEqual(d([botPr({ state: 'MERGED' })]), { action: 'skip' });
	assert.deepEqual(d([botPr({ state: 'CLOSED', body: markerOf({ branch: BRANCH, sha: SHA2 }) })]), { action: 'create' }, '舊 sha 的已關 PR 不擋新提交');
	assert.deepEqual(d([botPr({ author: { login: 'someone' } })]), { action: 'create' }, '別人開的同名 head 不算');
});

test('buildPrBody：標記、來源分支、提交、只列路徑、固定一句；@ 與 #數字 不會生效', () => {
	const b = buildPrBody({ branch: BRANCH, sha: SHA, files: ['src/a.md', '@user/x', 'n#12'] });
	const lines = b.split('\n');
	assert.equal(lines[0], markerOf({ branch: BRANCH, sha: SHA }));
	assert.ok(b.includes(`來源分支：\`${BRANCH}\``) && b.includes(`提交：\`${SHA}\``));
	assert.ok(b.includes('- src/a.md') && b.includes('- ＠user/x') && b.includes('- n＃12'));
	assert.ok(b.includes('在手機看完差異按 Approve，按了就自動合併並上線；沒按就不會公開。'));
	const many = buildPrBody({ branch: BRANCH, sha: SHA, files: Array.from({ length: 150 }, (_, i) => `f${i}.md`) });
	assert.ok(many.includes('…另 50 個檔') && !many.includes('f120.md'));
});

// ---------- main：假執行器 ----------

const GOOD_RULES = [{ type: 'pull_request', ruleset_id: 1, parameters: { required_approving_review_count: 1, dismiss_stale_reviews_on_push: true, require_code_owner_review: true, require_last_push_approval: true } }];
const toRest = (p) => ({
	number: p.number,
	state: p.state === 'OPEN' ? 'open' : 'closed',
	merged_at: p.state === 'MERGED' ? '2026-12-21T00:00:00Z' : null,
	body: p.body,
	user: { login: String(p.author.login).replace(/^app\/(.+)$/, '$1[bot]') },
	head: { ref: p.headRefName, repo: { full_name: 'o/r' } },
	base: { ref: p.baseRefName, repo: { full_name: 'o/r' } },
});
function fakeRun({ rules = GOOD_RULES, rulesRaw = null, bypass = 'never', remoteSha = SHA, fetchedSha = SHA, ancestor = true, count = '2\n', merges = '', paths = 'src/content/blog/a/index.md\0', subject = '文章：@測試 #12', prs = [], appRemote = '', decision = 'REVIEW_REQUIRED', autoMerge = null, failOn = null } = {}) {
	const calls = [];
	const run = (cmd, args, opts = {}) => {
		calls.push({ cmd, args, env: opts.env, cwd: opts.cwd });
		const line = `${cmd} ${args.join(' ')}`;
		if (failOn && failOn.test(line)) throw new Error('boom');
		if (cmd === 'gh' && args[0] === 'api') {
			if (/\/rulesets\/\d+$/.test(args[1])) return JSON.stringify({ current_user_can_bypass: bypass });
			if (/\/pulls\?/.test(args[1])) return JSON.stringify(prs.map(toRest));
			return rulesRaw ?? JSON.stringify(rules);
		}
		if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ reviewDecision: decision, autoMergeRequest: autoMerge });
		if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') return `${PR_URL}\n`;
		if (cmd === 'git' && args[0] === 'ls-remote') return args[2] === `refs/heads/${BRANCH}` ? (remoteSha ? `${remoteSha}\t${args[2]}\n` : '') : appRemote ? `${appRemote}\t${args[2]}\n` : '';
		if (cmd === 'git' && args[0] === 'rev-parse') return `${fetchedSha}\n`;
		if (cmd === 'git' && args[0] === 'merge-base') {
			if (!ancestor) throw new Error('not ancestor');
			return '';
		}
		if (cmd === 'git' && args[0] === 'rev-list' && args[1] === '--count') return count;
		if (cmd === 'git' && args[0] === 'rev-list' && args[1] === '--merges') return merges;
		if (cmd === 'git' && args[0] === 'log' && args.includes('--name-only')) return paths;
		if (cmd === 'git' && args[0] === 'log') return `${subject}\n`;
		return '';
	};
	return { run, calls };
}
const cmdLine = (c) => `${c.cmd} ${c.args.join(' ')}`;
const go = async (opts, env = ENV) => {
	const f = fakeRun(opts);
	const out = [];
	const code = await main({ run: f.run, env, log: (m) => out.push(m), siteDir: process.cwd() });
	return { code, out, lines: f.calls.map(cmdLine), calls: f.calls };
};
const wrote = (lines) => lines.filter((l) => /^git push |^gh pr (create|edit|merge)/.test(l));

test('main 正常新開：依序 fetch → 檢查 → push（force-with-lease、sha→全名 ref）→ pr create → view → auto-merge；日誌只有分支與網址', async () => {
	const r = await go({});
	assert.equal(r.code, 0, r.out.join('\n'));
	const i = (re) => r.lines.findIndex((l) => re.test(l));
	assert.ok(i(/^gh api repos\/.+\/rules\/branches\/main/) === 0, '規則檢查是第一個動作');
	assert.ok(i(/^gh api repos\/.+\/rulesets\/1$/) > 0);
	assert.ok(i(/^git ls-remote origin refs\/heads\/post\/my-article$/) < i(/^git merge-base --is-ancestor origin\/main a{40}$/));
	assert.ok(i(/^git merge-base/) < i(/^git push /) && i(/^git push /) < i(/^gh pr create /) && i(/^gh pr create /) < i(/^gh pr view /) && i(/^gh pr view /) < i(/^gh pr merge /));
	assert.ok(r.lines.includes(`git push --force-with-lease=refs/heads/${APP_BRANCH}: origin ${SHA}:refs/heads/${APP_BRANCH}`));
	assert.ok(r.lines.some((l) => l.startsWith(`gh pr create --base main --head ${APP_BRANCH} --title 文章：＠測試 ＃12 --body <!-- app-pr branch=${BRANCH} sha=${SHA} -->`)));
	assert.ok(r.lines.includes(`gh pr merge --auto --rebase ${PR_URL}`));
	assert.ok(r.lines.includes(`git rev-list --count origin/main..${SHA}`));
	assert.ok(r.lines.some((l) => l.startsWith('git log --no-renames --format= --name-only -z')));
	assert.deepEqual(r.out, [`已開 PR：${APP_BRANCH} ${PR_URL}`]);
	for (const c of r.calls) assert.ok(!c.args.join('\n').includes(TOKEN), '權杖不出現在引數');
	const gitSubs = new Set(r.calls.filter((c) => c.cmd === 'git').map((c) => c.args[0]));
	assert.deepEqual([...gitSubs].sort(), ['fetch', 'log', 'ls-remote', 'merge-base', 'push', 'rev-list', 'rev-parse'], '只用唯讀 git 加 fetch／push：不 checkout、不改寫提交、不執行來源內容');
	assert.ok(r.calls.every((c) => c.cmd === 'git' || c.cmd === 'gh'));
});

test('main：遠端已有 app/ 分支 → lease 預期該 sha', async () => {
	const r = await go({ appRemote: SHA2 });
	assert.equal(r.code, 0);
	assert.ok(r.lines.includes(`git push --force-with-lease=refs/heads/${APP_BRANCH}:${SHA2} origin ${SHA}:refs/heads/${APP_BRANCH}`));
});

test('main 規則沒生效（四項各缺一、讀不到、看不懂、bypass 非 never）→ 不 fetch、不推、不開 PR，exit 1，固定一行', async () => {
	const cases = [
		{ rules: [{ type: 'pull_request', ruleset_id: 1, parameters: { ...GOOD_RULES[0].parameters, required_approving_review_count: 0 } }] },
		{ rules: [{ type: 'pull_request', ruleset_id: 1, parameters: { ...GOOD_RULES[0].parameters, require_code_owner_review: false } }] },
		{ rules: [{ type: 'pull_request', ruleset_id: 1, parameters: { ...GOOD_RULES[0].parameters, dismiss_stale_reviews_on_push: false } }] },
		{ rules: [{ type: 'pull_request', ruleset_id: 1, parameters: { ...GOOD_RULES[0].parameters, require_last_push_approval: false } }] },
		{ rules: [] },
		{ rulesRaw: 'not json' },
		{ failOn: /rules\/branches/ },
		{ bypass: 'always' },
		{ bypass: 'pull_requests_only' },
		{ bypass: 'exempt' },
		{ failOn: /rulesets\/1$/ },
	];
	for (const c of cases) {
		const r = await go(c);
		assert.equal(r.code, 1, JSON.stringify(c));
		assert.equal(r.out.length, 1);
		assert.ok(r.out[0].startsWith('審查規則未就緒'));
		assert.deepEqual(wrote(r.lines), []);
		assert.ok(!r.lines.some((l) => /^git fetch|^gh auth/.test(l)), '規則不符時連 fetch 都不做');
		assert.ok(!r.out.join('').includes(BRANCH));
	}
});

const NO_WRITE = (r) => assert.deepEqual(wrote(r.lines), [], '不推、不開、不改、不合');

test('main sha 對不上（遠端現況不同、分支不存在、fetch 後又變）→ 不動', async () => {
	for (const o of [{ remoteSha: SHA2 }, { remoteSha: '' }, { fetchedSha: SHA2 }]) {
		const r = await go(o);
		assert.equal(r.code, 1, JSON.stringify(o));
		NO_WRITE(r);
		assert.ok(/^拒絕：/.test(r.out[0]));
		assert.ok(!r.out.join('').includes(BRANCH));
	}
});

test('main 不是建立在 origin/main 之上／提交數不在 1～10／含合併提交 → 不動', async () => {
	for (const o of [{ ancestor: false }, { count: '0\n' }, { count: '11\n' }, { count: 'x' }, { merges: `${SHA2}\n` }]) {
		const r = await go(o);
		assert.equal(r.code, 1, JSON.stringify(o));
		NO_WRITE(r);
	}
});

test('main 碰到 .github/（任何提交、任何大小寫）→ 不動；沒有變更檔案也不動', async () => {
	for (const paths of ['.github/workflows/x.yml\0', 'src/a.md\0.GitHub/CODEOWNERS\0', '']) {
		const r = await go({ paths });
		assert.equal(r.code, 1, paths);
		NO_WRITE(r);
	}
});

test('main 輸入不合規 → exit 2，不呼叫任何指令（先擋再說）；缺環境變數也是 2', async () => {
	for (const e of [{ INPUT_BRANCH: 'main' }, { INPUT_BRANCH: 'post/Bad' }, { INPUT_BRANCH: `post/${'a'.repeat(80)}` }, { INPUT_SHA: 'abc' }, { INPUT_SHA: 'A'.repeat(40) }, { GH_TOKEN: '' }, { APP_SLUG: 'bad slug' }]) {
		const r = await go({}, { ...ENV, ...e });
		assert.equal(r.code, 2, JSON.stringify(e));
		assert.deepEqual(r.lines, []);
	}
});

test('main 已有同 head 的 OPEN PR：異 sha＝更新說明、不重開（仍推送）；同 sha＝不重推不重編，只補檢 auto-merge', async () => {
	const upd = await go({ prs: [botPr({ body: markerOf({ branch: BRANCH, sha: SHA2 }) })], appRemote: SHA2 });
	assert.equal(upd.code, 0, upd.out.join('\n'));
	assert.ok(!upd.lines.some((l) => l.startsWith('gh pr create')));
	assert.ok(upd.lines.some((l) => l.startsWith('git push --force-with-lease=') && l.includes(`:${SHA2} origin`)));
	assert.ok(upd.lines.some((l) => l.startsWith('gh pr edit 11 --title ')));
	assert.ok(upd.lines.includes('gh pr merge --auto --rebase 11'));
	assert.deepEqual(upd.out, [`已更新 PR：${APP_BRANCH} 11`]);

	const keep = await go({ prs: [botPr({})], appRemote: SHA });
	assert.equal(keep.code, 0);
	assert.ok(!keep.lines.some((l) => /^git push |^gh pr (create|edit)/.test(l)));
	assert.ok(keep.lines.includes('gh pr merge --auto --rebase 11'));
	const kept = await go({ prs: [botPr({})], decision: 'APPROVED' });
	assert.equal(kept.code, 0);
	assert.ok(kept.lines.includes('gh pr merge --auto --rebase 11'), '沿用（內容沒動）時已核准也補開');
	const done = await go({ prs: [botPr({})], autoMerge: { enabledBy: {} } });
	assert.equal(done.code, 0);
	assert.ok(!done.lines.some((l) => l.startsWith('gh pr merge')));
});

test('main 同名 head 的 PR 不屬於這個分支（無標記）→ 衝突不動；同 sha 已關閉＝略過、exit 0、不推', async () => {
	const c = await go({ prs: [botPr({ body: '手寫的' })] });
	assert.equal(c.code, 1);
	NO_WRITE(c);
	const s = await go({ prs: [botPr({ state: 'CLOSED' })] });
	assert.equal(s.code, 0);
	NO_WRITE(s);
});

test('main reviewDecision 不是 REVIEW_REQUIRED（APPROVED／CHANGES_REQUESTED／空／讀不到）→ 不呼叫 gh pr merge、exit 1', async () => {
	for (const o of [{ decision: 'APPROVED' }, { decision: 'CHANGES_REQUESTED' }, { decision: '' }, { decision: null }, { failOn: /^gh pr view/ }]) {
		const r = await go(o);
		assert.equal(r.code, 1, JSON.stringify(o));
		assert.ok(!r.lines.some((l) => l.startsWith('gh pr merge')));
		assert.ok(r.lines.some((l) => l.startsWith('gh pr create')), '已開的 PR 保留，下次觸發沿用');
	}
});

test('main auto-merge 呼叫失敗只警告、仍 exit 0', async () => {
	const r = await go({ failOn: /^gh pr merge/ });
	assert.equal(r.code, 0);
	assert.ok(r.out.some((m) => m.startsWith('警告：')));
});

test('main 步驟失敗的日誌是固定規則名，不含權杖、分支名與錯誤全文', async () => {
	for (const failOn of [/^git push/, /^gh pr create/, /^git fetch -q origin \+refs/, /^gh auth/]) {
		const r = await go({ failOn });
		assert.equal(r.code, 1);
		assert.equal(r.out.length, 1);
		assert.ok(/^步驟失敗：/.test(r.out[0]));
		const all = r.out.join('\n');
		assert.ok(!all.includes(TOKEN) && !all.includes(BRANCH) && !all.includes('boom'));
	}
});

// ---------- 與取稿互不干擾 ----------

test('取稿的 ownPrs／decide 不認 app/ 分支與 app-pr 標記的 PR（不會誤認、略過、更新）', () => {
	const pr = botPr({});
	for (const slug of ['post-my-article', 'my-article', 'post/my-article']) {
		assert.deepEqual(intakeOwnPrs([pr], APP, slug), [], slug);
		assert.deepEqual(intakeDecide({ slug, sha: SHA }, [pr], APP), { action: 'create' }, slug);
	}
	// 即使有人把 head 偽裝成 publish/<slug>，沒有 intake 標記的也只會被當成「OPEN 異 sha＝update」之外的……：標記不符不會被當同 sha 略過
	const disguised = botPr({ headRefName: 'publish/x' });
	assert.equal(intakeDecide({ slug: 'x', sha: SHA }, [disguised], APP).action, 'update');
});

test('反向：本流程的 decideAppPr 不認取稿的 publish/ 分支與 intake 標記', () => {
	const intakePr = botPr({ headRefName: 'publish/my-article', body: `<!-- intake slug=my-article drafts_sha=${SHA} -->` });
	assert.deepEqual(decideAppPr({ branch: BRANCH, sha: SHA }, [intakePr], APP), { action: 'create' });
});

// ---------- pushWithLease 的 src 參數（真 git） ----------

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' }).trim();
test('pushWithLease（真 git）：用 sha 當來源推成 refs/heads/app/…；預設行為（分支推分支）不變；遠端被別人推進時 lease 擋下', () => {
	const root = mkdtempSync(join(tmpdir(), 'apppr-'));
	try {
		const remote = join(root, 'remote.git');
		const work = join(root, 'work');
		const other = join(root, 'other');
		execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
		execFileSync('git', ['init', '-q', '-b', 'main', work]);
		git(work, 'remote', 'add', 'origin', remote);
		writeFileSync(join(work, 'a.txt'), '1');
		git(work, 'add', '.');
		git(work, 'commit', '-q', '-m', 'one');
		git(work, 'push', '-q', 'origin', 'main');
		git(work, 'checkout', '-q', '-b', 'post/x');
		writeFileSync(join(work, 'b.txt'), '2');
		git(work, 'add', '.');
		git(work, 'commit', '-q', '-m', 'two');
		const sha = git(work, 'rev-parse', 'HEAD');
		const run = (cmd, args, o = {}) => execFileSync(cmd, args, { cwd: o.cwd, encoding: 'utf8' });
		pushWithLease(run, { cwd: work, env: process.env, branch: 'app/post-x', src: sha });
		assert.equal(git(work, 'ls-remote', 'origin', 'refs/heads/app/post-x').split('\t')[0], sha);
		// 預設（不帶 src）：本機分支推同名遠端分支
		pushWithLease(run, { cwd: work, env: process.env, branch: 'post/x' });
		assert.equal(git(work, 'ls-remote', 'origin', 'refs/heads/post/x').split('\t')[0], sha);
		// 問完遠端到推之間遠端又被別人推進 → 擋下
		execFileSync('git', ['clone', '-q', remote, other]);
		git(other, 'checkout', '-q', 'app/post-x');
		writeFileSync(join(other, 'c.txt'), '3');
		git(other, 'add', '.');
		git(other, 'commit', '-q', '-m', 'three');
		const sneaky = (cmd, args, o = {}) => {
			if (args[0] === 'ls-remote') {
				const out = execFileSync(cmd, args, { cwd: o.cwd, encoding: 'utf8' });
				git(other, 'push', '-q', 'origin', 'app/post-x');
				return out;
			}
			return execFileSync(cmd, args, { cwd: o.cwd, encoding: 'utf8' });
		};
		assert.throws(() => pushWithLease(sneaky, { cwd: work, env: process.env, branch: 'app/post-x', src: sha }));
		assert.notEqual(git(work, 'ls-remote', 'origin', 'refs/heads/app/post-x').split('\t')[0], sha);
	} finally {
		rmSync(root, { recursive: true, force: true });
		assert.equal(existsSync(root), false);
	}
});
