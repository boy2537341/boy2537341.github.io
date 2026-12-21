#!/usr/bin/env node
// 由專用 GitHub App 代開 PR：把 AI 在桌機推上來的分支（作者與最後推送者都是站長本人，站長無法核准自己的 PR），
// 用 App 權杖原樣（同一個 sha，不 amend、不重簽）推成 app/<分支名>，再以 App 身分開 PR；站長在手機核准後自動合併上線。
//
// 用法（由 .github/workflows/app-pr.yml 手動觸發；程式碼取自 main，視為可信；來源分支只當資料讀，不執行、不建置）
//   node scripts/app-pr.mjs
// 需要的環境變數（缺任一個退出碼 2）
//   GH_TOKEN         專用 GitHub App 的安裝權杖（只有 Contents 與 Pull requests 寫入）
//   APP_SLUG         App 的 slug（PR 作者是 <slug>[bot]）
//   INPUT_BRANCH     來源分支名（^(post|fix|content|feat|chore|style)/[a-z0-9]+(-[a-z0-9]+)*$，≤80 字）
//   INPUT_SHA        觸發當下該分支的提交（40 碼小寫十六進位）
//   GITHUB_REPOSITORY（Actions 內建）
// 順序（任一步不符就整個不動）
//   0. 🔴 最前段：與取稿相同的審查規則檢查（四項生效＋用 App 權杖查 bypass 必須是 never），重用 intake.mjs 的純函式。
//   1. 遠端分支現況 sha 必須等於 INPUT_SHA（不等＝觸發之後又被推過）。
//   2. 來源提交直接建立在目前 origin/main 之上（refs/remotes/origin/main 是祖先、其..sha 為 1～10 個非合併提交），
//      且任何一個提交都不碰 .github/**。
//   3. 以 App 權杖把同一個 sha 推成 refs/heads/app/<分支名把 / 換成 ->（明確的 --force-with-lease）。
//   4. 開 PR（已有同 head 的 OPEN PR 就更新說明）；再讀 reviewDecision，是 REVIEW_REQUIRED 才 gh pr merge --auto --rebase --match-head-commit <sha>。
//      沿用同 sha 的舊 PR 時不重推也不補開 auto-merge（站長可能手動關掉它當暫停）。
//   檔案檢查：符號連結／子模組、檔名含控制字元／換行／反引號／<>|／過長，一律整輪不動。
// 與取稿（intake.mjs）互不干擾：取稿只認 head 是 publish/<代號> 且有 `<!-- intake slug=… -->` 標記的 PR，這裡的 head 是 app/…、標記是 app-pr。
// 🔴 公開日誌：成功才印分支與 PR 網址（本來就公開）；失敗只印固定的規則名，不印權杖、不印錯誤全文。
// 退出碼：0 完成；1 任一規則不符或步驟失敗；2 缺環境變數或輸入格式錯。

import { pathToFileURL } from 'node:url';
import { checkReviewRules, checkRulesetNoBypass, defaultRun, normalizePulls, pullRequestRulesetIds, pushWithLease, safeTitle } from './intake.mjs';

const BRANCH_RE = /^(post|fix|content|feat|chore|style)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const MIN_COMMITS = 1;
const MAX_COMMITS = 10;
const MAX_FILES_LISTED = 100;
const MAX_PATH_LEN = 200;
// 🔴 一律用完整 ref：短名 origin/main 會先被解析成同名的 tag（refs/tags/origin/main），攻擊者推一個 tag 就能讓檢查對錯的基準比。
const MAIN_REF = 'refs/remotes/origin/main';

// ---------- 純函式（供測試） ----------

export function validBranch(b) {
	return typeof b === 'string' && b.length <= 80 && BRANCH_RE.test(b);
}
export function validSha(s) {
	return typeof s === 'string' && SHA_RE.test(s);
}

/** post/foo-bar → app/post-foo-bar（輸入必須先過 validBranch；否則回 null） */
export function appBranchOf(branch) {
	return validBranch(branch) ? `app/${branch.replace('/', '-')}` : null;
}

/** 路徑清單裡有沒有碰 .github/（大小寫不分、先把反斜線與 ./ 正規化）。回傳命中的筆數，只給呼叫端判斷，不印路徑。 */
export function githubPathHits(paths) {
	let n = 0;
	for (const p of paths) {
		const t = String(p).replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '').toLowerCase();
		if (t === '.github' || t.startsWith('.github/')) n++;
	}
	return n;
}

/**
 * git diff-tree -r --raw -z --no-renames 的輸出 → [{src, dst, status, path}]（mode 為六位字串）。
 * 格式：`:<src mode> <dst mode> <src sha> <dst sha> <狀態>\0<路徑>\0`（沒有改名／複製，所以每筆只有一個路徑）。看不懂的格式丟錯。
 */
export function parseRaw(text) {
	const toks = String(text).split('\0');
	const out = [];
	for (let i = 0; i < toks.length; i++) {
		const t = toks[i];
		if (t === '') continue;
		const m = t.match(/^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])$/);
		if (!m || i + 1 >= toks.length || toks[i + 1] === '') throw new Error('raw');
		out.push({ src: m[1], dst: m[2], status: m[3], path: toks[++i] });
	}
	return out;
}

/** 符號連結（120000）與子模組（160000）：新增、修改、刪除任一端是它們都算。 */
export function specialModeHits(entries) {
	return entries.filter((e) => ['120000', '160000'].includes(e.src) || ['120000', '160000'].includes(e.dst)).length;
}

/** 檔名會騙人或太長：控制字元（含換行與 C1）、看不見的格式字元（零寬、文字方向反轉等，可偽裝副檔名）、反引號、<、>、|、長度 > 200。回傳命中筆數（不印路徑）。 */
export function oddNameHits(paths) {
	return paths.filter((p) => String(p).length > MAX_PATH_LEN || /[\u0000-\u001f\u007f-\u009f`<>|]|\p{Cf}/u.test(p)).length;
}

/** 提交數是否在 1～10（rev-list --count 的輸出）。看不懂＝不通過。 */
export function commitCountOk(text) {
	const t = String(text).trim();
	if (!/^\d+$/.test(t)) return false;
	const n = Number(t);
	return n >= MIN_COMMITS && n <= MAX_COMMITS;
}

export function markerOf({ branch, sha }) {
	return `<!-- app-pr branch=${branch} sha=${sha} -->`;
}

export function parseMarker(body) {
	const m = String(body || '').match(/<!-- app-pr branch=([a-z0-9/-]+) sha=([0-9a-f]{40}) -->/);
	return m ? { branch: m[1], sha: m[2] } : null;
}

/** 只認「本 App 的 bot 在本 repo 開的、head 是 appBranch、base 是 main」的 PR（gh 顯示 app/<slug>，REST 是 <slug>[bot]，兩種都收）。 */
export function ownAppPrs(prs, appSlug, appBranch) {
	const list = Array.isArray(prs) ? prs : [];
	if (!appSlug || !appBranch) return [];
	const logins = new Set([`app/${appSlug}`, `${appSlug}[bot]`]);
	return list.filter((p) => p && p.isCrossRepository === false && p.baseRefName === 'main' && p.headRefName === appBranch && p.author && logins.has(p.author.login));
}

/**
 * 決策：回傳 {action: 'create'|'update'|'keep'|'skip'|'conflict', number?}
 *   OPEN 且標記相符：同 sha＝keep（說明不動，仍補檢 auto-merge）；異 sha＝update；
 *   OPEN 但沒有標記或標記的分支不是這個＝conflict（不碰別人的 PR）；
 *   沒有 OPEN 但同 sha 的 PR 曾被關掉／合併＝skip（退回要黏住，要重新送審就得有新的提交）；其餘＝create。
 */
export function decideAppPr({ branch, sha }, prs, appSlug) {
	const list = ownAppPrs(prs, appSlug, appBranchOf(branch));
	const open = list.find((p) => p.state === 'OPEN');
	if (open) {
		const mk = parseMarker(open.body);
		if (!mk || mk.branch !== branch) return { action: 'conflict', number: open.number };
		return mk.sha === sha ? { action: 'keep', number: open.number } : { action: 'update', number: open.number };
	}
	if (list.some((p) => {
		const mk = parseMarker(p.body);
		return mk && mk.branch === branch && mk.sha === sha;
	})) return { action: 'skip' };
	return { action: 'create' };
}

/** 檔名一律放在程式碼格式裡（呼叫端已擋掉反引號、換行、控制字元、<、>、|）；只列前 100 個並寫明總數。 */
export function buildPrBody({ branch, sha, files }) {
	const shown = files.slice(0, MAX_FILES_LISTED).map((f) => `- \`${f}\``);
	if (files.length > MAX_FILES_LISTED) shown.push(`- …另 ${files.length - MAX_FILES_LISTED} 個檔（只列前 ${MAX_FILES_LISTED} 個）`);
	return [
		markerOf({ branch, sha }),
		'',
		`來源分支：\`${branch}\``,
		`提交：\`${sha}\``,
		'',
		`檔案（共 ${files.length} 個）：`,
		...shown,
		'',
		'在手機看完差異按 Approve，按了就自動合併並上線；沒按就不會公開。',
		'',
	].join('\n');
}

// ---------- 流程 ----------

const RULES_NOT_READY = '審查規則未就緒（需要 branch ruleset：核准數、Code Owners、推新內容撤銷核准、最新推送需他人核准、且 App 無 bypass）：不動';
const REQUIRED = ['GH_TOKEN', 'APP_SLUG', 'INPUT_BRANCH', 'INPUT_SHA'];

class Reject extends Error {}

export async function main({ run = defaultRun, env = process.env, log = (m) => console.log(m), siteDir = process.cwd() } = {}) {
	const missing = REQUIRED.filter((k) => !env[k] || !String(env[k]).trim());
	if (missing.length) {
		log(`缺環境變數：${missing.join('、')}`);
		return 2;
	}
	if (!/^[A-Za-z0-9-]+$/.test(env.APP_SLUG)) {
		log('APP_SLUG 格式不對');
		return 2;
	}
	const branch = env.INPUT_BRANCH;
	const sha = env.INPUT_SHA;
	if (!validBranch(branch)) {
		log('輸入不合規：branch');
		return 2;
	}
	if (!validSha(sha)) {
		log('輸入不合規：sha');
		return 2;
	}
	const appBranch = appBranchOf(branch);
	const base = { ...env };
	const git = (args) => String(run('git', args, { cwd: siteDir, env: base }));
	const gh = (args) => String(run('gh', args, { cwd: siteDir, env: base }));

	// 🔴 最前段：審查規則（與取稿相同）。不符、讀不到＝整個不動。
	const repo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(env.GITHUB_REPOSITORY || '') ? env.GITHUB_REPOSITORY : '{owner}/{repo}';
	try {
		const rulesText = gh(['api', `repos/${repo}/rules/branches/main?per_page=100`]);
		if (!checkReviewRules(rulesText).ok) throw new Error('rules');
		const ids = pullRequestRulesetIds(rulesText);
		if (!ids.length) throw new Error('ids');
		for (const id of ids) {
			if (!checkRulesetNoBypass(gh(['api', `repos/${repo}/rulesets/${id}`]))) throw new Error('bypass');
		}
	} catch {
		log(RULES_NOT_READY);
		return 1;
	}

	let step = '初始化';
	try {
		step = 'gh 登入（setup-git）';
		gh(['auth', 'setup-git', '--hostname', 'github.com']);

		step = 'fetch main';
		git(['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main']);

		// 遠端分支現況必須等於觸發時給的 sha
		step = '查來源分支現況';
		const ref = `refs/heads/${branch}`;
		const line = git(['ls-remote', 'origin', ref]).split(/\r?\n/).find((l) => l.trim());
		const m = line && line.match(/^([0-9a-f]{40})\s+(\S+)$/);
		if (!m || m[2] !== ref) throw new Reject('來源分支不存在或讀不懂');
		if (m[1] !== sha) throw new Reject('來源分支已變動（現況 sha 與輸入不符）');

		// 只取物件（不 checkout、不執行任何內容）
		step = '取來源分支';
		git(['fetch', '-q', 'origin', `+${ref}:refs/remotes/origin/${branch}`]);
		if (git(['rev-parse', '--verify', `refs/remotes/origin/${branch}^{commit}`]).trim() !== sha) throw new Reject('來源分支已變動（現況 sha 與輸入不符）');

		step = '檢查是否建立在 main 之上';
		try {
			git(['merge-base', '--is-ancestor', MAIN_REF, sha]);
		} catch {
			throw new Reject('來源提交不是建立在目前的 origin/main 之上，請先 rebase');
		}
		if (!commitCountOk(git(['rev-list', '--count', `${MAIN_REF}..${sha}`]))) throw new Reject('提交數不在 1～10');
		if (git(['rev-list', '--merges', `${MAIN_REF}..${sha}`]).trim()) throw new Reject('含合併提交');

		step = '檢查變更檔案';
		// 逐個提交看（最多 10 個）：中間提交動過又改回的也算。-z 的 raw 格式不會被檔名裡的換行打亂。
		const commits = git(['rev-list', '--reverse', `${MAIN_REF}..${sha}`]).split(/\r?\n/).filter(Boolean);
		if (commits.length < MIN_COMMITS || commits.length > MAX_COMMITS || !commits.every((c) => SHA_RE.test(c))) throw new Reject('提交數不在 1～10');
		const entries = commits.flatMap((c) => parseRaw(git(['diff-tree', '-r', '--raw', '-z', '--no-renames', '--no-commit-id', c])));
		const files = [...new Set(entries.map((e) => e.path))].sort();
		if (!files.length) throw new Reject('沒有變更檔案');
		if (githubPathHits(files) > 0) throw new Reject('變更含 .github/（改流程與規則的 PR 不走這條）');
		if (specialModeHits(entries) > 0) throw new Reject('變更含符號連結或子模組');
		if (oddNameHits(files) > 0) throw new Reject('檔名含控制字元、換行、反引號、<、>、| 或過長');

		step = '讀提交標題';
		const subject = git(['log', '-1', '--format=%s', sha]).split(/\r?\n/)[0].trim().slice(0, 200);
		if (!subject) throw new Reject('提交標題為空');
		const title = safeTitle(subject);

		// 既有 PR（REST，head 帶 owner 前綴：只回本 repo 的分支）
		step = '查既有 PR';
		const owner = repo.startsWith('{') ? '{owner}' : repo.split('/')[0];
		const prs = normalizePulls(gh(['api', `repos/${repo}/pulls?state=all&head=${owner}:${appBranch}&per_page=100`]));
		const d = decideAppPr({ branch, sha }, prs, env.APP_SLUG);
		if (d.action === 'conflict') throw new Reject('同名 head 已有不屬於這個分支的 PR');
		if (d.action === 'skip') {
			log('略過：這個提交的 PR 已被關閉或合併過（要重新送審請先有新的提交）');
			return 0;
		}

		if (d.action === 'keep') {
			// 沿用舊 PR：內容沒動，也不替站長補開 auto-merge（分不出「從沒開過」與「站長手動關掉」；關掉就是暫停）
			log(`沿用 PR：${appBranch} ${d.number}（沒有重推，也不動 auto-merge）`);
			return 0;
		}
		{
			step = '推送';
			pushWithLease(run, { cwd: siteDir, env: base, branch: appBranch, src: sha });
		}
		const body = buildPrBody({ branch, sha, files });
		let target;
		if (d.action === 'create') {
			step = '開 PR';
			target = gh(['pr', 'create', '--base', 'main', '--head', appBranch, '--title', title, '--body', body]).trim().split(/\s+/).pop();
		} else {
			target = String(d.number);
			if (d.action === 'update') {
				step = '更新 PR';
				gh(['pr', 'edit', target, '--title', title, '--body', body]);
			}
		}
		log(`${d.action === 'create' ? '已開' : '已更新'} PR：${appBranch} ${target}`);

		// 🔴 開 auto-merge 前再驗：必須是「等待審查」（gh 在可合併時會把 --auto 當成立刻合併）。只在這一輪剛推或剛開時才走到這裡。
		step = 'auto-merge';
		let v = null;
		try {
			v = JSON.parse(gh(['pr', 'view', target, '--json', 'reviewDecision,autoMergeRequest']));
		} catch {
			// 讀不到＝狀態不明
		}
		if (v && v.autoMergeRequest) return 0;
		const decision = v ? v.reviewDecision : null;
		if (decision !== 'REVIEW_REQUIRED') throw new Reject('PR 審查狀態不明或不在等待審查，沒有開 auto-merge');
		try {
			gh(['pr', 'merge', '--auto', '--rebase', '--match-head-commit', sha, target]);
		} catch {
			log('警告：沒能啟用 auto-merge（repo 可能還沒開 Allow auto-merge）');
		}
		return 0;
	} catch (e) {
		log(e instanceof Reject ? `拒絕：${e.message}` : `步驟失敗：${step}`);
		return 1;
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().then(
		(code) => process.exit(code),
		() => {
			console.log('步驟失敗：未預期的錯誤');
			process.exit(1);
		},
	);
}
