#!/usr/bin/env node
// 去敏掃描：發布前擋掉不該公開的內容。
//
// 掃什麼
//   - 預設：git 追蹤中的檔案（含暫存區）。
//   - --range <base>..<head>：這段 commit 新增或改動的檔案內容，以及每個 commit 的訊息。
//   - --dir <資料夾>：掃整個資料夾（例如 dist）。
// 規則
//   - 通用規則寫在下面（私有網段、本機使用者路徑、權杖格式、私人信箱、手機號碼）。
//   - 個別禁字不寫進公開 repo：從環境變數 BLOG_DENYLIST（一行一個）或
//     BLOG_DENYLIST_FILE 指的檔案讀入，比對時不分大小寫。
//   - 圖片：JPEG／PNG／WebP／HEIC 帶 EXIF（拍攝地點、裝置）就擋，要先去除。
// 輸出只寫「檔案:行號 規則名」，不印命中的字。
// 退出碼：0 乾淨；1 有命中；2 用法錯或讀不到要掃的東西。

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const RULES = [
	{ name: '私有網段 IPv4', re: /\b(?:10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/ },
	{ name: '本機使用者路徑', re: /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s'"`]+|\/(?:Users|home)\/[a-z0-9._-]+\//i },
	{ name: 'GitHub 權杖', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/ },
	{ name: 'API 金鑰格式', re: /\b(?:sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})\b/ },
	{ name: 'Telegram bot 權杖', re: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/ },
	{ name: 'Telegram 群組 ID', re: /-100\d{10}\b/ },
	{ name: '私鑰', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
	{ name: '台灣手機號碼', re: /(?<![\d-])09\d{2}-?\d{3}-?\d{3}(?!\d)/ },
	{
		name: '私人信箱',
		re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
		allow: (m) => /@users\.noreply\.github\.com$|@noreply\.github\.com$|@example\.(?:com|org)$/i.test(m),
	},
];

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.tif', '.tiff']);
const SKIP_EXT = new Set(['.woff', '.woff2', '.ico', '.gif', '.svgz', '.zip', '.pdf']);
const SKIP_PATH = [/^package-lock\.json$/, /(^|\/)node_modules\//, /(^|\/)\.git\//];

function loadDenylist() {
	const raw = [];
	if (process.env.BLOG_DENYLIST) raw.push(...process.env.BLOG_DENYLIST.split(/\r?\n/));
	const f = process.env.BLOG_DENYLIST_FILE;
	if (f) {
		if (!existsSync(f)) {
			console.error(`讀不到 BLOG_DENYLIST_FILE 指的檔案`);
			process.exit(2);
		}
		raw.push(...readFileSync(f, 'utf8').split(/\r?\n/));
	}
	return raw.map((s) => s.trim()).filter((s) => s && !s.startsWith('#')).map((s) => s.toLowerCase());
}

function git(args) {
	return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function walk(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) out.push(...walk(p));
		else out.push(p);
	}
	return out;
}

/** 回傳 [{label, read(): Buffer}] */
function collectTargets(argv) {
	const i = argv.indexOf('--range');
	if (i >= 0) {
		const range = argv[i + 1];
		if (!range || !range.includes('..')) {
			console.error('用法：--range <base>..<head>');
			process.exit(2);
		}
		// 逐個 commit 掃：中途加進來、後來又刪掉的內容一樣留在公開歷史裡
		const commits = git(['rev-list', '--reverse', range]).split('\n').filter(Boolean);
		const out = [];
		for (const c of commits) {
			const files = git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', '--diff-filter=ACMR', c])
				.split('\n')
				.filter(Boolean);
			for (const f of files) {
				out.push({ label: `${f}@${c.slice(0, 8)}`, path: f, read: () => execFileSync('git', ['show', `${c}:${f}`], { maxBuffer: 64 * 1024 * 1024 }) });
			}
			out.push({ label: `commit ${c.slice(0, 8)} 訊息`, read: () => Buffer.from(git(['log', '-1', '--format=%B', c])) });
		}
		return out;
	}
	const d = argv.indexOf('--dir');
	if (d >= 0) {
		const dir = argv[d + 1];
		if (!dir || !existsSync(dir)) {
			console.error('讀不到 --dir 指的資料夾');
			process.exit(2);
		}
		return walk(dir).map((p) => ({ label: relative(process.cwd(), p).replace(/\\/g, '/'), read: () => readFileSync(p) }));
	}
	const files = git(['ls-files', '--cached']).split('\n').filter(Boolean);
	return files.map((f) => ({ label: f, read: () => readFileSync(f) }));
}

async function hasExif(buf) {
	const sharp = (await import('sharp')).default;
	const meta = await sharp(buf).metadata();
	return Boolean(meta.exif || meta.xmp || meta.iptc);
}

async function main() {
	const deny = loadDenylist();
	const targets = collectTargets(process.argv.slice(2));
	const hits = [];
	for (const t of targets) {
		const ext = extname(t.path || t.label).toLowerCase();
		if (SKIP_PATH.some((re) => re.test(t.path || t.label)) || SKIP_EXT.has(ext)) continue;
		let buf;
		try {
			buf = t.read();
		} catch {
			hits.push(`${t.label} 讀不到`);
			continue;
		}
		if (IMAGE_EXT.has(ext)) {
			try {
				if (await hasExif(buf)) hits.push(`${t.label} 圖片帶 EXIF／XMP（先去除再發）`);
			} catch {
				hits.push(`${t.label} 圖片讀不出中繼資料`);
			}
			continue;
		}
		const text = buf.toString('utf8');
		const lines = text.split(/\r?\n/);
		lines.forEach((line, idx) => {
			for (const r of RULES) {
				const m = line.match(new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g'));
				if (!m) continue;
				if (r.allow && m.every((x) => r.allow(x))) continue;
				hits.push(`${t.label}:${idx + 1} ${r.name}`);
			}
			const low = line.toLowerCase();
			if (deny.some((w) => low.includes(w))) hits.push(`${t.label}:${idx + 1} 禁字清單`);
		});
	}
	if (hits.length) {
		console.error(`去敏掃描：${hits.length} 處要處理（只列位置，不印內容）`);
		for (const h of hits) console.error('  ' + h);
		process.exit(1);
	}
	console.log(`去敏掃描：${targets.length} 個項目，沒有命中${deny.length ? `（含禁字 ${deny.length} 條）` : '（沒有載入禁字清單）'}`);
}

main().catch((e) => {
	console.error('去敏掃描失敗：' + e.message);
	process.exit(2);
});
