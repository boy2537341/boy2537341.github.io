#!/usr/bin/env node
// 站內連結檢查：對 astro build 後的 dist/ 跑，確認每個站內 href／src 都指到真的檔案。
// 外部連結（http、mailto 等）不查。退出碼：0 全通；1 有壞連結；2 沒有 dist。

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname, posix } from 'node:path';

const DIST = 'dist';
if (!existsSync(DIST)) {
	console.error('沒有 dist/，先跑 npm run build');
	process.exit(2);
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

function resolves(urlPath) {
	const clean = decodeURIComponent(urlPath.split('#')[0].split('?')[0]);
	if (clean === '' || clean === '/') return existsSync(join(DIST, 'index.html'));
	const p = join(DIST, clean);
	if (clean.endsWith('/')) return existsSync(join(p, 'index.html'));
	return existsSync(p) || existsSync(join(p, 'index.html')) || existsSync(p + '.html');
}

const pages = walk(DIST).filter((f) => f.endsWith('.html'));
const bad = [];
let checked = 0;
for (const file of pages) {
	const html = readFileSync(file, 'utf8');
	const pagePath = '/' + relative(DIST, dirname(file)).replace(/\\/g, '/');
	for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
		const raw = m[1];
		if (/^(?:[a-z]+:)?\/\//i.test(raw) || /^(?:mailto|tel|data|javascript):/i.test(raw) || raw.startsWith('#')) continue;
		const target = raw.startsWith('/') ? raw : posix.join(pagePath.endsWith('/') ? pagePath : pagePath + '/', raw);
		checked++;
		if (!resolves(target)) bad.push(`${relative(DIST, file).replace(/\\/g, '/')} → ${raw}`);
	}
}

if (bad.length) {
	console.error(`站內連結：${bad.length} 個壞掉`);
	for (const b of bad) console.error('  ' + b);
	process.exit(1);
}
console.log(`站內連結：${pages.length} 頁、${checked} 個連結，全部指得到`);
