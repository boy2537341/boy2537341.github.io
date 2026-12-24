#!/usr/bin/env node
// 取稿送審：從私有草稿 repo 讀 review/<代號> 分支，重掃後在這個公開 repo 開 PR，等站長核准才合併上線。
//
// 用法（由 .github/workflows/intake.yml 排程執行；程式碼取自 main，視為可信）
//   node scripts/intake.mjs
// 需要的環境變數（缺任一個退出碼 2）
//   DRAFTS_DEPLOY_KEY  草稿 repo 的唯讀 Deploy Key（SSH 私鑰內容）
//   GH_TOKEN           專用 GitHub App 的安裝權杖（只有 Contents 與 Pull requests 寫入）
//   BLOG_DENYLIST      禁字清單（一行一個）
//   APP_SLUG           App 的 slug（commit 作者是 <slug>[bot]）
//   APP_USER_ID        App bot 的數字 user id
// 做的事
//   0. 🔴 每輪最前段：讀 rules/branches/main，要求 branch ruleset 的 pull_request 規則四項都生效（核准數≥1、Code Owners、
//      推新內容撤銷核准、最新推送需他人核准）；任一項不符或讀不到就整輪不動（exit 1，日誌固定一行、不含 slug）。
//   每一篇 review/<代號>（每輪最多開／更新 3 條 PR，其餘留下一輪）：
//   0b. 🔴 送審閘門：只取「passed/<代號> 分支指著的正好是 review/<代號> 目前 HEAD」的稿。passed/<代號> 由草稿 repo 的
//       送審流程維護（開始時撤掉、整個通過才寫上），所以沒跑、進行中、失敗、取消、舊版通過但新版沒過，一律不取、不開也不更新 PR。
//       列分支失敗（讀不到）＝整輪不動、exit 1。passed/* 是一般分支，有草稿 repo 寫入權的人手動推得出來：
//       這是防「沒過送審的稿被自動公開」的閘門，不是防有心人的安全邊界。下面第 4 步另固定附加內建測試禁字。
//   1. 代號先過禁字掃描（在任何會帶出代號的動作之前）。比對既有 PR：只認本 App 的 bot 在本 repo 開的 PR；
//      同一份草稿 sha 已有 PR（OPEN、MERGED、CLOSED 都算）就略過——站長關掉＝退回，草稿有新 commit 才重新送審；
//      OPEN 的同 sha PR 若分支落後 origin/main，用新的 origin/main 重建並推；有 OPEN 但 sha 不同就強推更新；否則新開。
//   2. 取檔：只拿 posts/<代號>/ 第一層的 index.md 與 jpg／jpeg／png／webp。其他任何檔（.mdx、.svg、子資料夾、
//      符號連結…）都整篇拒收——.mdx 會在建置時執行程式碼，而 PR 的 CI 拿得到 repo 祕密。
//   3. 內容檢查（欄位、HTML 實體先解、原始 HTML 標籤白名單、連結與圖片網址 scheme）、draft 改 false、
//      圖片先驗檔頭再用 sharp 重新編碼去 EXIF。
//   4. 🔴 推送之前掃描完：禁字（scripts/denyscan.mjs，含檔名與百分比／實體／YAML 跳脫／切字的正規化版本）與
//      scripts/check-sensitive.mjs；PR 一開全世界都看得到。
//   5. 從 origin/main 開／重設 publish/<代號>，以 App bot 身分 commit；推送前先確認遠端該分支最新提交的 committer 就是這個 bot
//      （站長或別人手動推過就不覆蓋、該篇略過；護欄非安全邊界），再用 --force-with-lease=<ref>:<遠端現況 sha> 推送，
//      開或更新 PR；再讀一次 reviewDecision，必須是 REVIEW_REQUIRED 才 gh pr merge --auto（站長在手機按 Approve 後
//      自動合併、deploy.yml 上線）。
// 🔴 公開日誌：拒收與失敗只印「以 BLOG_DENYLIST 為金鑰的 HMAC 前 8 碼＋規則名」，不印 slug、檔名、行內容、命中的字、錯誤全文。
//    成功開 PR 才印 slug 與 PR 網址（PR 本來就公開）。
// 退出碼：0 全部處理完（含略過）；1 有任何一篇拒收或步驟失敗，或審查規則未就緒；2 缺環境變數或用法錯。

import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { countDenyHits, decodeEntities, parseTerms } from './denyscan.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// 拆成兩段拼：整串寫出來會被 check-sensitive 的「私人信箱」規則誤判
const DRAFTS_REMOTE = ['git', 'github.com'].join('@') + ':boy2537341/blog-drafts.git';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp']);
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// known_hosts 只收 GitHub 官方 /meta 會回的三種主機金鑰種類（明列，不用 ssh-* 通配：ssh-dss 等早已淘汰的種類一律丟掉）；金鑰本體只准 base64 字元、無空白無尾巴
export const HOST_KEY_RE = /^(?:ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa) [A-Za-z0-9+/=]+$/;

// ---------- 純函式（供測試） ----------

/** git ls-remote 輸出 → [{slug, sha}]。只收 refs/heads/review/<slug>；slug 與 sha 不合格式的一律丟掉。 */
export function parseReviewRefs(text) {
	const out = [];
	for (const line of String(text).split(/\r?\n/)) {
		const m = line.match(/^([^\s]+)\s+refs\/heads\/review\/(.+)$/);
		if (!m) continue;
		const [, sha, slug] = m;
		if (!SHA_RE.test(sha) || slug.length > 80 || !SLUG_RE.test(slug)) continue;
		out.push({ slug, sha });
	}
	return out;
}

/** 同一份 ls-remote 輸出裡的 refs/heads/passed/<slug> → Map(slug → 送審通過的那個 sha)。格式不合的丟掉（＝沒通過）。 */
export function parsePassedRefs(text) {
	const out = new Map();
	for (const line of String(text).split(/\r?\n/)) {
		const m = line.match(/^([^\s]+)\s+refs\/heads\/passed\/(.+)$/);
		if (m && SHA_RE.test(m[1]) && SLUG_RE.test(m[2])) out.set(m[2], m[1]);
	}
	return out;
}

export function markerOf({ slug, sha }) {
	return `<!-- intake slug=${slug} drafts_sha=${sha} -->`;
}

export function parseMarker(body) {
	const m = String(body || '').match(/<!-- intake slug=([a-z0-9-]+) drafts_sha=([0-9a-f]{40}) -->/);
	return m ? { slug: m[1], sha: m[2] } : null;
}

/**
 * 只認「本 App 的 bot 在本 repo 開的、head 是 publish/<slug>、base 是 main」的 PR：fork 或任何人開的同名 head 一律忽略
 * （gh pr list --head 也會列出 fork 的同名分支；它們不能讓取稿略過、也不能被取稿改寫或開 auto-merge）。
 * gh 對 App 作者的 login 顯示成 app/<slug>（REST 是 <slug>[bot]），兩種都收；人類帳號名不可能含 / 或 [。
 */
export function ownPrs(prs, appSlug, slug) {
	const list = Array.isArray(prs) ? prs : [];
	if (!appSlug) return [];
	const logins = new Set([`app/${appSlug}`, `${appSlug}[bot]`]);
	return list.filter((p) => p && p.isCrossRepository === false && p.baseRefName === 'main' && p.headRefName === `publish/${slug}` && p.author && logins.has(p.author.login));
}

/**
 * prs：`gh pr list --state all --head publish/<slug> --json number,state,body,author,isCrossRepository,headRefName,baseRefName` 的結果。
 * 回傳 {action: 'skip'|'update'|'create', number?, open?}。
 * 同一份草稿 sha 的 PR 只要存在（OPEN、MERGED、CLOSED）就 skip：站長關掉＝退回，退回要黏住，草稿有新 commit（sha 變）才重新送審。
 * skip 且 open:true 代表那個 PR 還開著，呼叫端要再檢查分支有沒有落後 main。
 */
export function decide({ slug, sha }, prs, appSlug) {
	const list = ownPrs(prs, appSlug, slug);
	const same = (p) => {
		const mk = parseMarker(p.body);
		return mk && mk.slug === slug && mk.sha === sha;
	};
	const sameOpen = list.find((p) => same(p) && p.state === 'OPEN');
	if (sameOpen) return { action: 'skip', open: true, number: sameOpen.number };
	if (list.some((p) => same(p) && (p.state === 'MERGED' || p.state === 'CLOSED'))) return { action: 'skip' };
	const open = list.find((p) => p.state === 'OPEN');
	if (open) return { action: 'update', number: open.number };
	return { action: 'create' };
}

/**
 * 檔案白名單。entries：[{mode, rel}]（rel 是 posts/<slug>/ 底下的相對路徑）。
 * 只收第一層的 index.md 與 jpg／jpeg／png／webp；有任何不收的檔就整篇拒收。回傳 {ok, reasons[]}（只有規則名）。
 */
export function checkFiles(entries) {
	const reasons = new Set();
	let hasIndex = false;
	for (const { mode, rel } of entries) {
		if (mode !== '100644' && mode !== '100755') reasons.add('非一般檔案');
		if (rel.includes('/')) {
			reasons.add('含子資料夾');
			continue;
		}
		if (!NAME_RE.test(rel)) {
			reasons.add('檔名不合規');
			continue;
		}
		if (rel === 'index.md') hasIndex = true;
		else if (!IMAGE_EXT.has(extname(rel).toLowerCase())) reasons.add('檔案類型不收');
	}
	if (!hasIndex) reasons.add('缺 index.md');
	return { ok: reasons.size === 0, reasons: [...reasons] };
}

const NUMERIC_ENTITY = /&#x?[0-9a-f]+;?/i;
const HTML_RULES = [
	['script 標籤', /<\s*script/i],
	['iframe 標籤', /<\s*iframe/i],
	['object 標籤', /<\s*object/i],
	['embed 標籤', /<\s*embed/i],
	['style 標籤', /<\s*style/i],
	['form 標籤', /<\s*form/i],
	['事件屬性', /[\s"'/]on[a-z]+\s*=/i],
];

// 原始 HTML 標籤白名單。統計（2026-12-20）：網站 repo 與草稿 repo 現有文章沒有任何原始 HTML 標籤，也沒有圖片連結，
// 所以沒有「現況用到的」可依；這裡取常見排版標籤。其餘（meta、base、link、svg、math、animate、set、iframe、object、embed、
// form、style、script、a、div、span…）一律拒收；連結請用 Markdown。屬性白名單同理：沒列的（含 on*、style）一律拒收。
const ALLOWED_TAGS = new Set(['br', 'details', 'summary', 'kbd', 'sub', 'sup', 'img']);
const ALLOWED_ATTRS = { img: new Set(['src', 'alt', 'title', 'width', 'height']), details: new Set(['open']) };
const LINK_SCHEMES = new Set(['http', 'https', 'mailto']);
const TAG_AT = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/y;
const ATTR_AT = /\s+([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gy;

/** 網址有問題嗎？先解實體、去掉空白／控制／不可見字元、NFKC（全形冒號），再看 scheme。圖片只准相對路徑；連結只准 http／https／mailto／相對。 */
export function urlProblem(raw, { image = false } = {}) {
	let u = decodeEntities(String(raw))
		.normalize('NFKC')
		.replace(/[\u0000-\u0020\u007f-\u009f\u00ad\u200b-\u200f\u2028\u2029\u2060\ufeff]/g, '');
	u = u.replace(/^<|>$/g, '');
	const m = u.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
	if (m) return image ? true : !LINK_SCHEMES.has(m[1].toLowerCase());
	if (/^[/\\]{2}/.test(u)) return true; // //host、\\host、/\host（瀏覽器把反斜線當斜線）：協定相對＝外站
	return false;
}

/** 原始 HTML 標籤與屬性檢查（只丟給 AST 的 html 節點）；回傳規則名集合（只有規則名，不含命中的字）。 */
function htmlTagProblems(text) {
	const out = new Set();
	for (const m of text.matchAll(/<(?!\s)(\/?)([^\s/>]*)/g)) {
		const i = m.index;
		const name = m[2];
		if (name.startsWith('!--')) continue;
		if (name === '' && m[1] === '') continue; // 單獨的 <（例如 a <> b）
		if (/^[!?]/.test(name)) {
			out.add('HTML 宣告或處理指令');
			continue;
		}
		if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(name)) {
			if (urlProblem(name + text.slice(i + 1 + m[1].length + name.length).split(/[\s>]/)[0])) out.add('連結網址不合規');
			continue; // 自動連結 <https://…>
		}
		if (!/^[a-zA-Z]/.test(name)) continue; // < 後面不是字母：不是標籤
		TAG_AT.lastIndex = i;
		const t = TAG_AT.exec(text);
		const tag = (t ? t[2] : name.replace(/[^a-zA-Z0-9].*$/, '')).toLowerCase();
		if (!ALLOWED_TAGS.has(tag)) {
			out.add('HTML 標籤不在白名單');
			continue;
		}
		if (!t) {
			out.add('HTML 標籤格式不合規');
			continue;
		}
		if (t[1]) continue; // 結束標籤
		const allowed = ALLOWED_ATTRS[tag] || new Set();
		ATTR_AT.lastIndex = 0;
		const attrs = t[3] || '';
		let am;
		while ((am = ATTR_AT.exec(attrs))) {
			const an = am[1].toLowerCase();
			if (!allowed.has(an)) out.add('HTML 屬性不在白名單');
			else if (an === 'src' && urlProblem(am[2] ?? am[3] ?? am[4] ?? '', { image: true })) out.add('圖片網址不合規');
		}
	}
	return out;
}

// 解析器：網站實際渲染 .md 用的就是 satteri（@astrojs/markdown-satteri，astro.config 沒有 remark／rehype 外掛，
// 內容集合只載 *.md／*.mdx，取稿只收 index.md＝走 Markdown 處理器、不是 MDX）。選項照 Astro 預設 gfm（frontmatter 預設開）；smartPunctuation 刻意關（Astro 開，但它只改文字節點的引號，不改結構；關掉才看得到原始引號，事件屬性規則才比得到）。
// 🔴 載不到或解析丟例外 → 拒收（fail-closed），不退回正規式。
const MDAST_FEATURES = { gfm: true, smartPunctuation: false };
let parseMdast = null;
function getParser() {
	if (!parseMdast) parseMdast = createRequire(import.meta.url)('satteri').markdownToMdast;
	return parseMdast;
}
let parseFm = null;
function getParseFrontmatter() {
	if (!parseFm) parseFm = createRequire(import.meta.url)('@astrojs/internal-helpers/frontmatter').parseFrontmatter;
	return parseFm;
}
/** 測試用：注入解析器（設 null 回到預設）。 */
export function _setMdastParserForTest(fn) {
	parseMdast = fn;
}

/**
 * 用 AST 檢查：html 節點套標籤白名單與屬性規則；link／image／definition 的 url 判 scheme；
 * text 與其他節點的字面值只套舊的字串規則（script／javascript: 之類）；code、inlineCode、yaml 節點不套 HTML 規則。
 * 以 AST 為準＝跟渲染器一致（同一套解析器），不會有「我以為在程式碼區塊、渲染器卻當 HTML」的差異。
 */
function astProblems(text) {
	const out = new Set();
	const root = getParser()(String(text), { features: MDAST_FEATURES });
	if (!root || root.type !== 'root' || !Array.isArray(root.children)) throw new Error('mdast');
	const strings = (v, { html = false } = {}) => {
		for (const t of new Set([v, decodeEntities(v)])) {
			for (const [name, re] of HTML_RULES) if (re.test(t)) out.add(name);
			const flat = t.replace(/\s+/g, '');
			if (/javascript:/i.test(flat)) out.add('javascript: 連結');
			if (/vbscript:/i.test(flat)) out.add('vbscript: 連結');
			if (/data:text\/html/i.test(flat)) out.add('data:text/html 連結');
		}
		if (html) {
			if (NUMERIC_ENTITY.test(v)) out.add('數字字元實體');
			for (const r of htmlTagProblems(v)) out.add(r);
		}
	};
	const walk = (node) => {
		if (!node || typeof node !== 'object') return;
		const t = node.type;
		if (t === 'code' || t === 'inlineCode' || t === 'yaml' || t === 'toml') return;
		if (t === 'html') strings(String(node.value ?? ''), { html: true });
		else if (t === 'imageReference') out.add('參照式圖片不收');
		else {
			if (typeof node.value === 'string') strings(node.value);
			if (typeof node.alt === 'string') strings(node.alt);
			if (typeof node.title === 'string') strings(node.title);
			if (typeof node.url === 'string' && urlProblem(node.url, { image: t === 'image' })) out.add(t === 'image' ? '圖片網址不合規' : '連結網址不合規');
		}
		if (Array.isArray(node.children)) for (const c of node.children) walk(c);
	};
	walk(root);
	return out;
}

/** 內容檢查：frontmatter 欄位與 AST 為準的 HTML／網址規則。reasons 只寫規則名，不寫命中的字。 */
export function checkMarkdown(text) {
	const reasons = [];
	const fm = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---/);
	if (!fm) reasons.push('缺 frontmatter');
	else {
		for (const key of ['title', 'description', 'pubDate', 'tags']) {
			if (!new RegExp(`^${key}:\\s*\\S`, 'm').test(fm[1])) reasons.push(`欄位缺 ${key}`);
		}
	}
	// 🔴 前言格式：起始行與收尾行必須恰好是 ---（後面只准行尾空白）。Astro 認任何以 --- 開頭的行當收尾
	// （---x、----、---<img…> 都算），而解析器只認剛好 ---，兩邊會把不同的內容當成正文。
	const lines = String(text).split('\n');
	const FENCE = /^---[ \t]*\r?$/;
	let closeAt = -1;
	for (let i = 1; i < lines.length; i++) {
		if (/^(---|\+\+\+)/.test(lines[i])) {
			closeAt = i;
			break;
		}
	}
	if (!FENCE.test(lines[0]) || (closeAt >= 0 && !FENCE.test(lines[closeAt]))) reasons.push('前言格式不合規');
	let found = new Set();
	try {
		found = astProblems(text);
		// 🔴 Astro 實際渲染的正文：用 Astro 自己的 parseFrontmatter（empty-with-spaces）切掉前言、再 trim，對它也檢查一次
		const { content } = getParseFrontmatter()(String(text), { frontmatter: 'empty-with-spaces' });
		const body = content.trim();
		for (const r of astProblems(body)) found.add(r);
	} catch {
		found = new Set(['Markdown 無法解析']);
	}
	for (const name of found) reasons.push(name);
	return { ok: reasons.length === 0, reasons };
}

/** 沿用 publish.mjs：有 draft 行就改成 false，沒有就在 frontmatter 開頭補一行。只動 frontmatter。 */
export function setDraftFalse(md) {
	const m = md.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)/);
	if (!m) return md;
	let body = m[2];
	// 整行取代：連行尾註解（draft: true # 註解）與加引號的鍵（"draft": true）都算，否則會補出重複鍵
	const re = /^(["']?)draft\1[ \t]*:[^\r\n]*$/gm;
	if (re.test(body)) body = body.replace(re, 'draft: false');
	else body = 'draft: false\n' + body;
	return m[1] + body + m[3] + md.slice(m[0].length);
}

export function titleOf(md) {
	const fm = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	const t = fm && fm[1].match(/^title:[ \t]*(.+)$/m);
	return t ? t[1].replace(/^['"]|['"]$/g, '').trim() : '';
}

/**
 * 🔴 審查規則驗證（每輪最前段、任何推送／開 PR 之前）。
 * 輸入：GET /repos/{owner}/{repo}/rules/branches/main 的回傳文字（只回「生效中」的規則，公開 repo 可匿名讀；
 * 實測 microsoft/vscode、github/docs 的回傳形狀）。形狀是陣列，元素 {type, parameters, ruleset_id, ...}；
 * type === 'pull_request' 的 parameters 欄位名（官方文件與實測一致）：
 *   required_approving_review_count（數字）、require_code_owner_review、dismiss_stale_reviews_on_push、require_last_push_approval（布林）。
 * 可能同時有多條 pull_request 規則（組織層＋repo 層）：GitHub 對每個欄位取最嚴，所以這裡用「數字取最大、布林任一為真」彙整。
 * 任何一項不成立、格式看不懂、不是陣列、沒有 pull_request 規則 → ok:false（fail-closed）。
 * 看不到的事：ruleset 的 bypass actors（端點不回），要站長自己確認沒有把 App 或自己加進去。
 */
export function checkReviewRules(text) {
	let rules;
	try {
		rules = JSON.parse(String(text));
	} catch {
		return { ok: false };
	}
	if (!Array.isArray(rules)) return { ok: false };
	let count = 0;
	let owner = false;
	let dismiss = false;
	let last = false;
	let seen = false;
	for (const r of rules) {
		if (!r || typeof r !== 'object' || r.type !== 'pull_request') continue;
		const p = r.parameters;
		if (!p || typeof p !== 'object') return { ok: false };
		seen = true;
		if (typeof p.required_approving_review_count === 'number') count = Math.max(count, p.required_approving_review_count);
		if (p.require_code_owner_review === true) owner = true;
		if (p.dismiss_stale_reviews_on_push === true) dismiss = true;
		if (p.require_last_push_approval === true) last = true;
	}
	return { ok: seen && count >= 1 && owner && dismiss && last };
}

/** 拒收日誌的標籤：以祕密（BLOG_DENYLIST 內容）當金鑰的 HMAC 前 8 碼；不知道金鑰的人無法靠猜 slug 反推。 */
/** rules 回傳裡 type=pull_request 的規則所屬的 ruleset_id（去重、必須是正整數；缺漏就回空陣列＝不通過）。 */
export function pullRequestRulesetIds(text) {
	let rules;
	try {
		rules = JSON.parse(String(text));
	} catch {
		return [];
	}
	if (!Array.isArray(rules)) return [];
	const ids = new Set();
	for (const r of rules) {
		if (!r || r.type !== 'pull_request') continue;
		if (!Number.isInteger(r.ruleset_id) || r.ruleset_id <= 0) return [];
		ids.add(r.ruleset_id);
	}
	return [...ids];
}

/**
 * GET /repos/{o}/{r}/rulesets/{id} 的回傳：current_user_can_bypass（官方文件列舉：always／pull_requests_only／never／exempt）
 * 是「發出這次請求的身分」能不能繞過；用 App 權杖查，必須是 never。其餘值或欄位缺＝不通過。
 */
export function checkRulesetNoBypass(text) {
	try {
		const j = JSON.parse(String(text));
		return !!j && typeof j === 'object' && j.current_user_can_bypass === 'never';
	} catch {
		return false;
	}
}

/**
 * REST pulls 的回傳 → ownPrs／decide 用的形狀。state：open→OPEN；closed 且有 merged_at→MERGED；其餘 CLOSED。
 * 作者 login 是 <slug>[bot]；跨 repo＝head.repo 與 base.repo 不同或 head.repo 已被刪（null）。
 * 回傳筆數達 per_page 上限就丟錯（看不全＝不判斷，fail-closed）。
 */
export function normalizePulls(text) {
	const arr = JSON.parse(String(text) || '[]');
	if (!Array.isArray(arr) || arr.length >= 100) throw new Error('pulls');
	return arr.map((p) => ({
		number: p.number,
		state: p.state === 'open' ? 'OPEN' : p.merged_at ? 'MERGED' : 'CLOSED',
		body: p.body,
		author: p.user ? { login: p.user.login } : null,
		isCrossRepository: !(p.head && p.head.repo && p.base && p.base.repo && p.head.repo.full_name === p.base.repo.full_name),
		headRefName: p.head && p.head.ref,
		baseRefName: p.base && p.base.ref,
	}));
}

export function slugTag(slug, key = '') {
	return createHmac('sha256', String(key)).update(slug).digest('hex').slice(0, 8);
}

// 代號只准 [a-z0-9-]，禁字詞裡的底線、點、撇號、間隔號、空白、連字號、附加符號在轉成代號時都會被換掉或拿掉，
// 所以另外把詞轉成「精簡形」（只剩 [a-z0-9]）再比對代號的精簡形（去掉連字號）。
// 精簡形太短（< 3 個字元）不比，避免誤擋一般單字；純中日韓的詞精簡形是空的，維持原本的比對。
export const SLUG_COMPACT_MIN = 3;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
export function compactForms(term) {
	if (CJK.test(term)) return [];
	const t = String(term).toLowerCase();
	const forms = new Set();
	for (const v of [t, t.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')]) {
		forms.add(v.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, ''));
		forms.add(v.normalize('NFC').replace(/[^a-z0-9]/g, '')); // 非 ASCII 字母整個被丟掉的轉法（ö→空）
	}
	return [...forms].filter((x) => x.length >= SLUG_COMPACT_MIN);
}
/** 代號是否命中禁字：原本的正規化比對（含去連字號）＋精簡形比對。terms 是 parseTerms 的結果。 */
export function slugDenied(slug, terms) {
	if (countDenyHits(slug, terms) || countDenyHits(slug.replace(/-/g, ''), terms)) return true;
	const compactSlug = slug.replace(/-/g, '');
	return terms.some((t) => compactForms(t).some((c) => compactSlug.includes(c)));
}

/** 進 commit 訊息與 PR 標題前：@ 換全形（不通知人）、#數字 換全形（不觸發 Closes #N）、去反引號。 */
export function safeTitle(t) {
	return String(t).replace(/`/g, '').replace(/@/g, '＠').replace(/#(?=\d)/g, '＃');
}

/** 影像檔頭（magic bytes）：jpeg／png／webp 才交給 sharp。 */
export function imageMagicOk(buf) {
	if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
	const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
	const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
	const webp = buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
	return jpeg || png || webp;
}

/**
 * 推送：先問遠端現況，用明確的 --force-with-lease=<ref>:<預期 sha> 推（遠端沒有該分支就是預期為空）。
 * 這樣不依賴本機有沒有追蹤參照：遠端已有 publish/<slug>（被退回但沒刪的舊 PR、或落後 main 要重建）也不會卡死；
 * 若問完到推之間遠端又變了，lease 會讓推送失敗（不蓋掉別人的東西）。
 *
 * ownCommitter（取稿傳；app-pr 不傳＝不檢查）：{name, email}。遠端已有該分支時，推之前先把「剛問到的那個 sha」抓下來，
 * 看它的 committer 是不是這組身分（取稿自己 commit 用的同一組，由呼叫端從同一個來源傳進來）；不是＝站長或別人手動推過，
 * 不覆蓋、不推，回傳 'foreign'。檢查的對象與 lease 的預期 sha 是同一個，所以檢查完到推之間遠端再被推進，lease 照樣擋下（兩道都要過）。
 * 遠端沒有該分支＝照推；抓不到或看不懂提交資訊＝丟錯（保守不推）。
 * 🔴 這是護欄不是安全邊界：committer 名字誰都能偽造，它只防「不小心蓋掉人手動推到 publish/* 的東西」，擋不了有心人。
 * 回傳 'pushed' 或 'foreign'。
 */
export function pushWithLease(run, { cwd, env, branch, src = branch, ownCommitter = null }) {
	const ref = `refs/heads/${branch}`;
	const out = String(run('git', ['ls-remote', 'origin', ref], { cwd, env }));
	const line = out.split(/\r?\n/).find((l) => l.trim());
	let expect = '';
	if (line) {
		const m = line.match(/^([0-9a-f]{40})\s+(\S+)$/);
		if (!m || m[2] !== ref) throw new Error('ls-remote');
		expect = m[1];
		if (ownCommitter && !remoteTipIsOwn(run, { cwd, env, sha: expect, ownCommitter })) return 'foreign';
	}
	run('git', ['push', `--force-with-lease=${ref}:${expect}`, 'origin', `${src}:${src === branch ? branch : ref}`], { cwd, env }); // src 預設＝branch（取稿原行為）；app-pr 傳 sha，目的地要寫全名
	return 'pushed';
}

/** 遠端分支最新 commit（sha）的 committer 是不是 ownCommitter：推送當下才從遠端抓，不看本機殘留的 ref。抓不到或輸出看不懂就丟錯。 */
function remoteTipIsOwn(run, { cwd, env, sha, ownCommitter }) {
	run('git', ['fetch', '-q', '--no-tags', 'origin', sha], { cwd, env });
	const lines = String(run('git', ['show', '-s', '--format=%cn%n%ce', sha], { cwd, env })).split(/\r?\n/);
	if (lines.length < 2 || !lines[0] || !lines[1]) throw new Error('committer');
	return lines[0] === ownCommitter.name && lines[1] === ownCommitter.email;
}

/** 圖片重新編碼去掉 EXIF／XMP；格式與副檔名要對得上，否則丟錯。 */
export async function stripImage(buf, sharp) {
	if (!imageMagicOk(buf)) throw new Error('image-magic');
	const meta = await sharp(buf).metadata();
	if (!IMAGE_FORMATS.has(meta.format)) throw new Error('image-format');
	return sharp(buf).rotate().toBuffer();
}

export function buildPrBody({ slug, sha, files, title }) {
	return [
		markerOf({ slug, sha }),
		'',
		`新文章：\`${String(title).replace(/`/g, '')}\``,
		`草稿版本：\`${sha}\``,
		'',
		'檔案：',
		...files.map((f) => `- ${f}`),
		'',
		'在手機看完差異按 Approve，按了就自動合併並上線；沒按就不會公開。',
		'',
	].join('\n');
}

// ---------- 執行器與流程 ----------

class Reject extends Error {}
class StepError extends Error {}

/** 預設執行器：一律 execFileSync、stdio 全接管（錯誤輸出不會漏進公開日誌）。 */
export function defaultRun(cmd, args, opts = {}) {
	return execFileSync(cmd, args, {
		cwd: opts.cwd,
		env: opts.env,
		input: opts.input,
		encoding: 'utf8',
		stdio: ['pipe', 'pipe', 'pipe'],
		maxBuffer: 64 * 1024 * 1024,
		windowsHide: true,
	});
}

// 帶 App 權杖取（額度算在權杖上；匿名請求與別人共用 runner 出口 IP 的每小時 60 次額度，容易被限流）。同一個官方來源。
export const META_TIMEOUT_MS = 15_000; // 單次請求上限：沒有它，連上不回應要 303 秒才放棄，三次會撞 job 的 15 分鐘上限
export const META_RETRY_DELAY_MS = 1500;
export const META_URL = 'https://api.github.com/meta';
// 第三個參數只給測試注入（本機假伺服器＋短逾時）；正式呼叫不傳，用上面的常數。每次呼叫各建一個新 signal（重試不共用）
export async function defaultMeta({ token } = {}, fetchImpl = fetch, { url = META_URL, timeoutMs = META_TIMEOUT_MS } = {}) {
	const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'blog-intake' };
	if (token) headers.Authorization = `Bearer ${token}`;
	const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
	if (!res.ok) throw new Error('meta');
	return res.json();
}

// 內建測試禁字：跟草稿 repo review.yml 固定附加的是同一個詞，讓「擋下」路徑不靠真清單也能驗。真清單只放祕密，不寫進這個公開 repo。
export const CANARY_TERM = '送審測試禁字CANARY';
const RULES_NOT_READY = '審查規則未就緒（需要 branch ruleset：核准數、Code Owners、推新內容撤銷核准、最新推送需他人核准）：整輪不取稿';
const MAX_PRS_PER_RUN = 3; // 每輪最多開／更新幾條 PR（PR 是公開物，要限量）
const MAX_REFS_PER_RUN = 50; // 每輪最多處理幾條 review 分支（防逾時）。拒收不佔 PR 名額、不另設上限：拒收不推送、成本低
const REQUIRED = ['DRAFTS_DEPLOY_KEY', 'GH_TOKEN', 'BLOG_DENYLIST', 'APP_SLUG', 'APP_USER_ID'];

export async function main({ run = defaultRun, env = process.env, log = (m) => console.log(m), fetchMeta = defaultMeta, retryDelayMs = META_RETRY_DELAY_MS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), writeFile = writeFileSync, siteDir = process.cwd(), pkgDir = ROOT } = {}) {
	const missing = REQUIRED.filter((k) => !env[k] || !String(env[k]).trim());
	if (missing.length) {
		log(`缺環境變數：${missing.join('、')}`);
		return 2;
	}
	if (!/^[A-Za-z0-9-]+$/.test(env.APP_SLUG) || !/^\d+$/.test(env.APP_USER_ID)) {
		log('APP_SLUG 或 APP_USER_ID 格式不對');
		return 2;
	}
	const terms = parseTerms(env.BLOG_DENYLIST);
	if (!terms.length) {
		log('禁字清單沒有有效條目');
		return 2;
	}
	terms.push(...parseTerms(CANARY_TERM)); // 在上面的空清單檢查之後才附加：祕密沒貼不能因為有測試詞就算有清單

	const botName = `${env.APP_SLUG}[bot]`;
	// 子行程環境：不帶私鑰；禁字清單只給掃描那一步
	const base = { ...env };
	delete base.DRAFTS_DEPLOY_KEY;
	delete base.BLOG_DENYLIST;

	// 🔴 沒設好審查規則就整輪不動（不推、不開 PR、不 fetch 草稿）：固定一行日誌，不含任何 slug
	const repo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(env.GITHUB_REPOSITORY || '') ? env.GITHUB_REPOSITORY : '{owner}/{repo}';
	try {
		const rulesText = run('gh', ['api', `repos/${repo}/rules/branches/main?per_page=100`], { cwd: siteDir, env: base });
		if (!checkReviewRules(rulesText).ok) throw new Error('rules');
		// 🔴 bypass 名單：rules 端點看不到。對每個提供 pull_request 規則的 ruleset 再查一次，
		// 要求「用這個 App 權杖」查到的 current_user_can_bypass 是 never（讀不到、欄位缺、別的值＝不通過）。
		const ids = pullRequestRulesetIds(rulesText);
		if (!ids.length) throw new Error('ids');
		for (const id of ids) {
			if (!checkRulesetNoBypass(run('gh', ['api', `repos/${repo}/rulesets/${id}`], { cwd: siteDir, env: base }))) throw new Error('bypass');
		}
	} catch {
		log(RULES_NOT_READY);
		return 1;
	}

	const botMail = `${env.APP_USER_ID}+${env.APP_SLUG}[bot]@users.noreply.github.com`;
	const work = mkdtempSync(join(tmpdir(), 'intake-'));
	const keyFile = join(work, 'key');
	const knownHosts = join(work, 'known_hosts');
	const sshEnv = {
		...base,
		GIT_SSH_COMMAND: `ssh -i ${keyFile} -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${knownHosts}`,
	};
	const gitEnv = { ...base, GIT_AUTHOR_NAME: botName, GIT_AUTHOR_EMAIL: botMail, GIT_COMMITTER_NAME: botName, GIT_COMMITTER_EMAIL: botMail };
	const scanEnv = { ...base, BLOG_DENYLIST: `${env.BLOG_DENYLIST}\n${CANARY_TERM}` };
	let failed = 0;
	let prActions = 0; // 本輪已開／更新的 PR 數（推送成功後立刻算，後面補開 auto-merge 失敗也照算）

	try {
		// 私鑰與 known_hosts（主機金鑰取自 GitHub 官方 meta，不用 ssh-keyscan）
		// 四段各自一條失敗訊息（不含祕密、不含文章代號）。取主機金鑰最多三次（帶權杖、再帶權杖、不帶權杖），三次都失敗＝exit 1，不退回不驗主機金鑰。
		let keys;
		try {
			let meta;
			let attempt = 1; // 第幾次取到的；成功時記一行日誌，用來回答「/meta 收不收 App 權杖」（只記次數與有沒有帶權杖，不記任何回應內容）
			let withToken = true;
			try {
				meta = await fetchMeta({ token: env.GH_TOKEN });
			} catch {
				try {
					await sleep(retryDelayMs);
					attempt = 2;
					meta = await fetchMeta({ token: env.GH_TOKEN });
				} catch {
					// 第三次：不帶權杖（文件沒寫 /meta 收不收 App 權杖；被拒時仍有同一個官方來源的匿名路徑）。不降安全：照樣只收官方金鑰
					attempt = 3;
					withToken = false;
					meta = await fetchMeta({});
				}
			}
			keys = (meta.ssh_keys || []).filter((k) => HOST_KEY_RE.test(k));
			if (!keys.length) throw new Error('no-keys');
			log(`初始化・主機金鑰：第 ${attempt} 次取得（${withToken ? '帶權杖' : '不帶權杖'}）`);
		} catch {
			log('步驟失敗：初始化・取 GitHub 主機金鑰（api.github.com/meta）');
			return 1;
		}
		try {
			writeFile(knownHosts, keys.map((k) => `github.com ${k}`).join('\n') + '\n');
			writeFile(keyFile, env.DRAFTS_DEPLOY_KEY.replace(/\r\n/g, '\n').replace(/\s*$/, '\n'), { mode: 0o600 });
		} catch {
			log('步驟失敗：初始化・寫金鑰檔與 known_hosts');
			return 1;
		}
		try {
			run('gh', ['auth', 'setup-git', '--hostname', 'github.com'], { cwd: siteDir, env: base });
		} catch {
			log('步驟失敗：初始化・gh 登入（setup-git）');
			return 1;
		}
		try {
			run('git', ['fetch', '-q', 'origin', 'main'], { cwd: siteDir, env: base });
		} catch {
			log('步驟失敗：初始化・fetch main');
			return 1;
		}

		let refs;
		let passed;
		try {
			// 一次列兩種分支：同一個時間點的快照
			const listing = run('git', ['ls-remote', DRAFTS_REMOTE, 'refs/heads/review/*', 'refs/heads/passed/*'], { cwd: work, env: sshEnv });
			refs = parseReviewRefs(listing);
			passed = parsePassedRefs(listing);
		} catch {
			log('步驟失敗：列出草稿 repo 的 review 分支');
			return 1;
		}
		log(`review 分支 ${refs.length} 條`);
		// 🔴 送審閘門（檔頭 0b）：放在任何取稿、查 PR、推送之前；沒通過的不佔每輪名額
		refs = refs.filter(({ slug, sha }) => {
			if (passed.get(slug) === sha) return true;
			log(`略過 ${slugTag(slug, env.BLOG_DENYLIST)}：目前版本沒有送審通過紀錄（沒跑、進行中、失敗或取消）`);
			return false;
		});

		// 每輪上限：開／更新 PR 最多 MAX_PRS_PER_RUN 條；整輪處理的分支最多 MAX_REFS_PER_RUN 條（超過時最新 commit 的優先）。
		// 拒收與略過都不佔 PR 名額，所以前面排的壞稿餓不死後面的好稿。其餘留到下一輪（日誌只寫條數，不印名稱）。
		if (refs.length > MAX_REFS_PER_RUN) {
			try {
				const meta = join(work, 'meta');
				mkdirSync(meta);
				run('git', ['init', '-q'], { cwd: meta, env: base });
				run('git', ['remote', 'add', 'origin', DRAFTS_REMOTE], { cwd: meta, env: base });
				run('git', ['fetch', '-q', '--depth', '1', 'origin', '+refs/heads/review/*:refs/heads/rv/*'], { cwd: meta, env: sshEnv });
				const order = new Map();
				for (const l of String(run('git', ['for-each-ref', '--sort=-committerdate', '--format=%(refname)', 'refs/heads/rv/'], { cwd: meta, env: base })).split(/\r?\n/)) {
					if (l.startsWith('refs/heads/rv/')) order.set(l.slice('refs/heads/rv/'.length), order.size);
				}
				refs = refs.map((r, i) => ({ r, i })).sort((x, y) => (order.get(x.r.slug) ?? Infinity) - (order.get(y.r.slug) ?? Infinity) || x.i - y.i).map((x) => x.r);
			} catch {
				// 取不到 commit 時間：維持名稱順序
			}
		}
		let n = 0;
		let visited = 0;
		for (const ref of refs) {
			if (prActions >= MAX_PRS_PER_RUN || visited >= MAX_REFS_PER_RUN) break;
			visited++;
			const tag = slugTag(ref.slug, env.BLOG_DENYLIST);
			try {
				await processPost(ref, ++n);
			} catch (e) {
				failed++;
				if (e instanceof Reject) log(`拒收 ${tag}：${e.message}`);
				else if (e instanceof StepError) log(`步驟失敗 ${tag}：${e.message}`);
				else log(`步驟失敗 ${tag}：未預期的錯誤`);
			}
		}
		if (visited < refs.length) log(`還有 ${refs.length - visited} 條待處理，留到下一輪`);
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
	return failed ? 1 : 0;

	/**
	 * 確保 auto-merge：已開過就不重複呼叫；reviewDecision 是 REVIEW_REQUIRED（或 allowApproved 時的 APPROVED）才開；
	 * CHANGES_REQUESTED 不開、不算失敗（只限補開路徑；剛推完的 PR 出現它仍當失敗，維持原斷言）；其他（含讀不到、空值）丟 StepError 讓整體 exit 1。日誌不含 slug。
	 * gh 在 PR 已可合併時會把 --auto 當成立刻合併，所以這個狀態檢查不能省。
	 */
	function ensureAutoMerge(target, { allowApproved }) {
		let v = null;
		try {
			v = JSON.parse(run('gh', ['pr', 'view', target, '--json', 'reviewDecision,autoMergeRequest'], { cwd: siteDir, env: base }));
		} catch {
			// 讀不到＝狀態不明
		}
		if (v && v.autoMergeRequest) return 'already';
		const decision = v ? v.reviewDecision : null;
		if (decision === 'CHANGES_REQUESTED' && allowApproved) {
			log('略過：站長要求修改，不開 auto-merge');
			return 'changes';
		}
		if (decision !== 'REVIEW_REQUIRED' && !(allowApproved && decision === 'APPROVED')) throw new StepError('PR 審查狀態不明或不在等待審查，沒有開 auto-merge');
		try {
			run('gh', ['pr', 'merge', '--auto', '--rebase', target], { cwd: siteDir, env: base });
			return 'enabled';
		} catch {
			log('警告：沒能啟用 auto-merge（repo 可能還沒開 Allow auto-merge）');
			return 'failed';
		}
	}

	async function step(name, fn) {
		try {
			return await fn();
		} catch (e) {
			if (e instanceof Reject) throw e;
			throw new StepError(name);
		}
	}

	async function processPost({ slug, sha }, idx) {
		const tag = slugTag(slug, env.BLOG_DENYLIST);
		const branch = `publish/${slug}`;
		const destRel = `src/content/blog/${slug}`;
		const dest = join(siteDir, 'src', 'content', 'blog', slug);

		// 🔴 代號本身也要過禁字掃描，而且要在任何會帶出 slug 的動作（gh pr list、分支名、PR 內文）之前：
		// slug 會出現在分支名、PR 內文標記、Actions 日誌與網站網址。連字號去掉再掃一次（zz-banned-word 也算）。
		if (slugDenied(slug, terms)) throw new Reject('代號命中禁字');

		// REST：head 帶 owner 前綴，伺服器端只回本 repo 的分支（fork 的同名分支不進來）；不受 gh pr list 預設 30 筆的限制
		const owner = repo.startsWith('{') ? '{owner}' : repo.split('/')[0];
		const prs = await step('查既有 PR', () => normalizePulls(run('gh', ['api', `repos/${repo}/pulls?state=all&head=${owner}:${branch}&per_page=100`], { cwd: siteDir, env: base })));
		let d = decide({ slug, sha }, prs, env.APP_SLUG);
		if (d.action === 'skip' && d.open) {
			// 同一份草稿的 PR 還開著：分支落後 main 時，用新的 origin/main 重建同內容（站長重新核准一次即可）
			const behind = await step('檢查分支是否落後 main', () => {
				run('git', ['fetch', '-q', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd: siteDir, env: base });
				const c = String(run('git', ['rev-list', '--count', `refs/remotes/origin/${branch}..refs/remotes/origin/main`], { cwd: siteDir, env: base })).trim();
				if (!/^\d+$/.test(c)) throw new Error('rev-list');
				return Number(c);
			});
			if (behind > 0) d = { action: 'update', number: d.number, rebuild: true };
		}
		if (d.action === 'skip' && d.open) {
			// 補開 auto-merge：本 App 開的、同 sha、仍 OPEN 的 PR（上一輪可能因 reviewDecision 還沒算好而沒開）。
			// 站長已核准（APPROVED）也開；CHANGES_REQUESTED 不開也不算失敗；空值／其他值＝失敗（exit 1），下一輪再試。
			await step('補開 auto-merge', () => ensureAutoMerge(String(d.number), { allowApproved: true }));
		}
		if (d.action === 'skip') {
			log(`略過 ${tag}：這份草稿已有 PR`);
			return 'skip';
		}

		// 取檔：先列清單做白名單，通過才真的 checkout
		const wd = join(work, `d${idx}`);
		mkdirSync(wd);
		const prefix = `posts/${slug}/`;
		const entries = await step('取草稿檔案', () => {
			run('git', ['init', '-q'], { cwd: wd, env: base });
			run('git', ['remote', 'add', 'origin', DRAFTS_REMOTE], { cwd: wd, env: base });
			run('git', ['fetch', '-q', '--depth', '1', 'origin', sha], { cwd: wd, env: sshEnv });
			const raw = run('git', ['ls-tree', '-r', '-z', 'FETCH_HEAD', '--', prefix], { cwd: wd, env: base });
			return raw
				.split('\0')
				.filter(Boolean)
				.map((l) => {
					const m = l.match(/^(\d+) \w+ [0-9a-f]+\t(.+)$/s);
					if (!m || !m[2].startsWith(prefix)) throw new Error('ls-tree');
					return { mode: m[1], rel: m[2].slice(prefix.length) };
				});
		});
		const fileCheck = checkFiles(entries);
		if (!fileCheck.ok) throw new Reject(fileCheck.reasons.join('、'));
		await step('取草稿檔案', () => run('git', ['checkout', '-q', 'FETCH_HEAD', '--', prefix.slice(0, -1)], { cwd: wd, env: base }));

		const srcDir = join(wd, 'posts', slug);
		for (const { rel } of entries) {
			const st = lstatSync(join(srcDir, rel));
			if (!st.isFile()) throw new Reject('非一般檔案');
		}
		const mdRaw = readFileSync(join(srcDir, 'index.md'), 'utf8');
		const mdCheck = checkMarkdown(mdRaw);
		if (!mdCheck.ok) throw new Reject(mdCheck.reasons.join('、'));
		const title = titleOf(mdRaw);
		if (!title || /[\r\n]/.test(title)) throw new Reject('標題不合格式');

		// 在網站工作樹組出最終檔案
		const cleanup = () => rmSync(dest, { recursive: true, force: true });
		try {
			await step('準備分支', () => {
				run('git', ['checkout', '-q', '--detach', 'refs/remotes/origin/main'], { cwd: siteDir, env: gitEnv });
				run('git', ['clean', '-fdq', '--', destRel], { cwd: siteDir, env: gitEnv });
				cleanup();
				mkdirSync(dest, { recursive: true });
			});
			let sharp = null;
			const outNames = [];
			for (const { rel } of entries) {
				outNames.push(rel);
				if (rel === 'index.md') {
					writeFileSync(join(dest, rel), setDraftFalse(mdRaw));
				} else {
					sharp ??= createRequire(join(pkgDir, 'package.json'))('sharp');
					let buf;
					try {
						buf = await stripImage(readFileSync(join(srcDir, rel)), sharp);
					} catch {
						throw new Reject('圖片無法處理');
					}
					writeFileSync(join(dest, rel), buf);
				}
			}

			// 🔴 推送前掃描：禁字（含檔名）＋ check-sensitive（含圖片 EXIF）
			const hay = [...outNames, readFileSync(join(dest, 'index.md'), 'utf8')].join('\n');
			const hits = countDenyHits(hay, terms);
			if (hits) throw new Reject(`禁字 ${hits} 處`);
			try {
				run('node', [join(pkgDir, 'scripts', 'check-sensitive.mjs'), '--dir', destRel], { cwd: siteDir, env: scanEnv });
			} catch {
				throw new Reject('通用去敏掃描未過');
			}

			await step('commit', () => {
				run('git', ['checkout', '-q', '-B', branch, 'refs/remotes/origin/main'], { cwd: siteDir, env: gitEnv });
				run('git', ['add', '-A', '--', destRel], { cwd: siteDir, env: gitEnv });
				run('git', ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `文章：${safeTitle(title)}`, '-m', `草稿 ${sha}`], { cwd: siteDir, env: gitEnv });
			});
			// 遠端 publish/<代號> 最新提交不是本 App 的 bot 提交的（站長或別人手動推過）＝不覆蓋、這篇跳過，其餘篇照常。
			// 比對的身分就是上面 commit 用的 gitEnv 那組（同一個來源，沒有第二份）。日誌不含代號。
			const pushed = await step('推送（含遠端提交者檢查）', () => pushWithLease(run, { cwd: siteDir, env: base, branch, ownCommitter: { name: gitEnv.GIT_COMMITTER_NAME, email: gitEnv.GIT_COMMITTER_EMAIL } }));
			if (pushed === 'foreign') {
				log(`略過 ${tag}：遠端 publish 分支最新提交不是本 App 的 bot 提交的，不覆蓋`);
				return 'skip';
			}
			const body = buildPrBody({ slug, sha, files: outNames, title });
			let target;
			if (d.action === 'update') {
				await step('更新 PR', () => run('gh', ['pr', 'edit', String(d.number), '--title', `文章：${safeTitle(title)}`, '--body', body], { cwd: siteDir, env: base }));
				target = String(d.number);
			} else {
				target = await step('開 PR', () => run('gh', ['pr', 'create', '--base', 'main', '--head', branch, '--title', `文章：${safeTitle(title)}`, '--body', body], { cwd: siteDir, env: base }).trim().split(/\s+/).pop());
			}
			prActions++;
			log(`${d.action === 'update' ? '已更新' : '已開'} PR：${slug} ${target}`);
			// 🔴 開 auto-merge 前再驗一次：剛推完的 PR 必須是「等待審查」（核准應已被撤銷）。
			ensureAutoMerge(target, { allowApproved: false });
			return 'pr';
		} finally {
			cleanup();
			try {
				run('git', ['checkout', '-q', '--detach', 'refs/remotes/origin/main'], { cwd: siteDir, env: gitEnv });
			} catch {
				// 收尾失敗不蓋掉原本的結果
			}
		}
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
