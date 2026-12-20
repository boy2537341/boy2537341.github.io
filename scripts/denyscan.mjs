#!/usr/bin/env node
// 禁字比對（取稿送審用）：比逐行子字串更嚴，擋跨行與零寬字元的繞法。
// 來源：草稿 repo（blog-drafts）的 tools/denyscan.mjs。🔴 兩邊的 squash／parseTerms／findDenyLines 要同步修改；
//   差別只有詞條來源——這裡讀 BLOG_DENYLIST 環境變數（一行一個）或 BLOG_DENYLIST_FILE 指的檔案。
//
// 比對前：整行 NFKC → 小寫 → 去零寬字元（U+200B–U+200D、U+2060、U+FEFF、U+00AD）→ 去掉所有空白；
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

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

export function squash(s) {
	return s.normalize('NFKC').toLowerCase().replace(ZERO_WIDTH, '').replace(/\s+/g, '');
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
