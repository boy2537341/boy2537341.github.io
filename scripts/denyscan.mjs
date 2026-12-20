#!/usr/bin/env node
// 禁字比對（取稿送審用）：比逐行子字串更嚴，擋跨行與零寬字元的繞法。
// 來源：草稿 repo（blog-drafts）的 tools/denyscan.mjs。🔴 兩邊的 squash／parseTerms／findDenyLines 要同步修改；
//   差別只有詞條來源——這裡讀 BLOG_DENYLIST 環境變數（一行一個）或 BLOG_DENYLIST_FILE 指的檔案。
//
// 比對前：整行 NFKC → 小寫 → 去不可見字元（Default_Ignorable_Code_Point）→ 去掉所有空白；
//   取稿送審另用 scanVariants／countDenyHits 先做百分比解碼、HTML 實體、YAML 跳脫、去標記與強調記號（原字串一定也掃）；
//   各行接起來整篇比對，所以「詞被換行或空白切開」「字中夾零寬字元」「全形／NFD」都會命中。
//   （代價：很短的詞可能跨詞邊界誤報，誤報只會多擋、不會漏。）
// 🔴 只回報「檔:行」（命中起點所在行），絕不印命中的字或清單內容。
//
// CLI
//   node scripts/denyscan.mjs --dir <資料夾>        掃文字檔（html／xml／txt／js／css／json／md／mdx／svg…），詞條來自 BLOG_DENYLIST 或 BLOG_DENYLIST_FILE
//   node scripts/denyscan.mjs --count-terms <檔>    印出「去掉註解與空白行後的有效條目數」
// 退出碼：0 乾淨；1 有命中；2 用法錯或讀不到。

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// 不可見字元：用 Unicode 的 Default_Ignorable_Code_Point（含 U+00AD、U+034F、U+180E、U+200B–U+200F、U+2060–U+206F、
// U+FE00–U+FE0F 異體選擇符、U+FEFF、U+3164…），不再手列清單。
const IGNORABLE = /\p{Default_Ignorable_Code_Point}/gu;

export function squash(s) {
	return s.normalize('NFKC').toLowerCase().replace(IGNORABLE, '').replace(/\s+/g, '');
}

// ---------- 掃描前的正規化（取稿送審用）----------
// 具名實體：只收「解出來是 ASCII 單一字元」的全部（HTML5 規格的完整集合，攻擊者能用來拼 scheme／標籤的就只有這些）
// 加上常見的非 ASCII 幾個；不認得的具名實體保留原樣（不會解成 ASCII，所以拼不出 scheme）。
const NAMED_ENTITIES = {
	Tab: '\t', NewLine: '\n', excl: '!', quot: '"', QUOT: '"', num: '#', dollar: '$', percnt: '%', amp: '&', AMP: '&',
	apos: "'", lpar: '(', rpar: ')', ast: '*', midast: '*', plus: '+', comma: ',', period: '.', sol: '/', colon: ':',
	semi: ';', lt: '<', LT: '<', equals: '=', gt: '>', GT: '>', quest: '?', commat: '@', lsqb: '[', lbrack: '[',
	bsol: '\\', rsqb: ']', rbrack: ']', Hat: '^', lowbar: '_', UnderBar: '_', grave: '`', DiacriticalGrave: '`',
	lcub: '{', lbrace: '{', verbar: '|', vert: '|', VerticalLine: '|', rcub: '}', rbrace: '}',
	nbsp: '\u00a0', shy: '\u00ad', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200c', zwj: '\u200d',
};
const LEGACY_NO_SEMI = new Set(['amp', 'AMP', 'lt', 'LT', 'gt', 'GT', 'quot', 'QUOT']);

function cp(n) {
	return Number.isInteger(n) && n >= 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
}

/** 解 HTML 實體（具名＋十進位／十六進位數字，分號可省略）。重複解到穩定（最多 4 輪），擋雙重編碼。 */
export function decodeEntities(s) {
	let cur = String(s);
	for (let i = 0; i < 4; i++) {
		const next = cur.replace(/&(?:#[xX]([0-9a-fA-F]{1,8});?|#([0-9]{1,10});?|([A-Za-z][A-Za-z0-9]{1,31});|(amp|AMP|lt|LT|gt|GT|quot|QUOT))/g, (m, hex, dec, name, legacy) => {
			if (hex) return cp(parseInt(hex, 16));
			if (dec) return cp(parseInt(dec, 10));
			if (name && Object.hasOwn(NAMED_ENTITIES, name)) return NAMED_ENTITIES[name];
			if (legacy && LEGACY_NO_SEMI.has(legacy)) return NAMED_ENTITIES[legacy];
			return m;
		});
		if (next === cur) break;
		cur = next;
	}
	return cur;
}

/** 百分比編碼：整串解；解不了（壞序列）就逐段容錯解、段落解不了保留原樣。 */
export function decodePercent(s) {
	try {
		return decodeURIComponent(s);
	} catch {
		return s.replace(/(?:%[0-9a-fA-F]{2})+/g, (g) => {
			try {
				return decodeURIComponent(g);
			} catch {
				return g;
			}
		});
	}
}

/** YAML 雙引號字串的 \xHH、\uHHHH、\UHHHHHHHH 跳脫還原（整檔過一遍，寧可多還原）。 */
export function decodeYamlEscapes(s) {
	return s.replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))/g, (m, a, b, c) => cp(parseInt(a ?? b ?? c, 16)));
}

/** 去掉 HTML 註解、標籤與 Markdown 強調／行內碼記號。 */
export function stripMarkup(s) {
	return s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, '').replace(/[*_~`]/g, '');
}

/** 掃描用的所有版本：原字串＋（百分比解碼）×（YAML 跳脫、HTML 實體、去標記）逐步累加。🔴 原字串一定在內。 */
export function scanVariants(text) {
	const out = new Set([text]);
	for (const pct of [false, true]) {
		let cur = pct ? decodePercent(text) : text;
		out.add(cur);
		for (const f of [decodeYamlEscapes, decodeEntities, stripMarkup]) {
			cur = f(cur);
			out.add(cur);
		}
	}
	return [...out];
}

/** 禁字檔文字 → 有效詞條（去註解與空白行、正規化後仍非空）。回傳已 squash 的詞。 */
export function parseTerms(text) {
	return text
		.split(/\r?\n/)
		.map((s) => s.trim())
		.filter((s) => s && !s.startsWith('#'))
		.map(squash)
		.filter(Boolean);
}

/** 回傳命中的行號（1 起算、去重、遞增）。terms 需為 parseTerms 的結果。 */
export function findDenyLines(text, terms) {
	let hay = '';
	const lineOf = [];
	text.split(/\r?\n/).forEach((line, i) => {
		const s = squash(line);
		hay += s;
		for (let k = 0; k < s.length; k++) lineOf.push(i + 1);
	});
	const lines = new Set();
	for (const t of terms) {
		let from = 0;
		for (;;) {
			const p = hay.indexOf(t, from);
			if (p < 0) break;
			lines.add(lineOf[p]);
			from = p + 1;
		}
	}
	return [...lines].sort((a, b) => a - b);
}

/** 所有版本都掃；回傳各版本命中行數的最大值（只當「有幾處」的粗略計數，行號不可信所以不回傳）。 */
export function countDenyHits(text, terms) {
	let max = 0;
	for (const v of scanVariants(text)) max = Math.max(max, findDenyLines(v, terms).length);
	return max;
}

/** 從環境讀詞條：BLOG_DENYLIST（一行一個）加上 BLOG_DENYLIST_FILE 指的檔案；檔案指了卻讀不到就丟錯。 */
export function loadTermsFromEnv(env = process.env) {
	let text = env.BLOG_DENYLIST || '';
	const f = env.BLOG_DENYLIST_FILE;
	if (f) {
		if (!existsSync(f)) throw new Error('讀不到 BLOG_DENYLIST_FILE');
		text += '\n' + readFileSync(f, 'utf8');
	}
	return parseTerms(text);
}

const TEXT_EXT = new Set(['.html', '.htm', '.xml', '.txt', '.js', '.mjs', '.css', '.json', '.md', '.mdx', '.svg', '.webmanifest', '.map', '.xsl']);

function walk(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) out.push(...walk(p));
		else out.push(p);
	}
	return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const a = process.argv.slice(2);
	if (a[0] === '--count-terms' && a[1]) {
		if (!existsSync(a[1])) process.exit(2);
		console.log(parseTerms(readFileSync(a[1], 'utf8')).length);
	} else if (a[0] === '--dir' && a[1]) {
		let terms = [];
		try {
			terms = loadTermsFromEnv();
		} catch {
			console.error('✗ 讀不到禁字檔');
			process.exit(2);
		}
		if (!existsSync(a[1])) {
			console.error('✗ 讀不到要掃的資料夾');
			process.exit(2);
		}
		if (!terms.length) {
			console.error('✗ 禁字清單沒有有效條目');
			process.exit(2);
		}
		const hits = [];
		let n = 0;
		for (const p of walk(a[1])) {
			if (!TEXT_EXT.has(extname(p).toLowerCase())) continue;
			n++;
			const label = relative(process.cwd(), p).replace(/\\/g, '/');
			for (const ln of findDenyLines(readFileSync(p, 'utf8'), terms)) hits.push(`${label}:${ln} 禁字清單（正規化跨行比對）`);
		}
		if (hits.length) {
			console.error(`禁字正規化掃描：${hits.length} 處要處理（只列位置，不印內容）`);
			for (const h of hits) console.error('  ' + h);
			process.exit(1);
		}
		console.log(`禁字正規化掃描：${n} 個文字檔，沒有命中`);
	} else {
		console.error('用法：node scripts/denyscan.mjs --dir <資料夾> | --count-terms <檔>');
		process.exit(2);
	}
}
