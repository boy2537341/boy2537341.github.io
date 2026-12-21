// 「讓 AI 搜尋與引用」的檢查（只驗東西在、格式對、抓得到；不驗「有沒有被 AI 引用」，那個沒有可靠數字）：
//   1. /llms.txt：有站名與一句簡介，每篇已發布文章各一行（網址對、帶摘要），裡面的站內連結都指得到
//   2. robots.txt：AI 搜尋、使用者當下讀取、模型訓練三類爬蟲都寫明放行，整個檔沒有 Disallow
//   3. sitemap：文章頁有更新日期，而且跟頁面上結構化資料的日期一致；其他頁不標
//   4. 文章頁結構化資料：作者帶對外個人頁（sameAs）；有三句摘要的文章帶 abstract，內容跟 llms.txt 那一行一致
// 頁面清單從 dist/ 自動產生，新文章不用另外登記。

import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { oneLine } from '../src/lib/llms-text.mjs';

const SITE = 'https://chungyuluo.com';
const SITE_TITLE = '駱忠宇 Chung-Yu Luo';

// 已發布文章的代號：dist/blog 底下每個有 index.html 的目錄（含巢狀），不含 blog 首頁本身
const walkIds = (dir, prefix = '') =>
	readdirSync(dir)
		.filter((n) => statSync(join(dir, n)).isDirectory())
		.flatMap((n) => [...(existsSync(join(dir, n, 'index.html')) ? [prefix + n] : []), ...walkIds(join(dir, n), prefix + n + '/')]);
const posts = existsSync('dist/blog') ? walkIds('dist/blog') : [];
const ldOf = (id) => {
	const html = readFileSync(join('dist/blog', id, 'index.html'), 'utf8');
	const m = html.match(/<script type="application\/ld\+json">([^<]*)<\/script>/);
	return m ? JSON.parse(m[1]) : null;
};
const resolves = (urlPath) => {
	const p = join('dist', decodeURIComponent(urlPath));
	return urlPath.endsWith('/') ? existsSync(join(p, 'index.html')) : existsSync(p);
};

test('至少有一篇已發布文章可以驗', () => {
	expect(posts.length).toBeGreaterThan(0);
});

test('llms.txt：站名、簡介、每篇文章一行，站內連結都指得到', async ({ request }) => {
	const res = await request.get('/llms.txt');
	expect(res.status()).toBe(200);
	expect(res.headers()['content-type']).toContain('text/plain');
	const t = await res.text();
	expect(t).toBe(readFileSync('dist/llms.txt', 'utf8'));
	const lines = t.split('\n');
	expect(lines[0]).toBe(`# ${SITE_TITLE}`);
	expect(lines.filter((l) => l.startsWith('> ')).length, '一句簡介（> 開頭）').toBe(1);
	expect(lines.filter((l) => l.startsWith('# ')).length, '只有一個大標題').toBe(1);
	expect(t).toContain('\n## 文章\n');
	for (const id of posts) {
		const url = `${SITE}/blog/${id}/`;
		const mine = lines.filter((l) => l.includes(`](${url})`));
		expect(mine.length, `${id} 在 llms.txt 剛好一行`).toBe(1);
		expect(mine[0]).toMatch(/^- \[.+\]\(https:\/\/[^)\s]+\): .+（\d{4}-\d{2}-\d{2} 發布(、\d{4}-\d{2}-\d{2} 更新)?）$/);
	}
	// 文章節裡的行數＝已發布文章數（草稿不會出現、也不會多列）
	const from = lines.indexOf('## 文章');
	const to = lines.indexOf('## 其他頁面');
	expect(lines.slice(from + 1, to).filter((l) => l.startsWith('- ')).length).toBe(posts.length);
	const links = [...t.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
	expect(links.length).toBeGreaterThan(posts.length + 3);
	for (const u of links) {
		expect(u.startsWith(`${SITE}/`), `${u} 是正式網域的絕對網址`).toBe(true);
		expect(resolves(new URL(u).pathname), `${u} 指得到`).toBe(true);
	}
});

test('robots.txt：三類 AI 爬蟲都寫明放行，沒有任何 Disallow', () => {
	const t = readFileSync('dist/robots.txt', 'utf8');
	expect(t).not.toMatch(/^\s*Disallow/im);
	// 逐組解析：每個 User-agent 屬於哪一組、那一組的規則是什麼
	const groups = [];
	let cur = null;
	for (const raw of t.split(/\r?\n/)) {
		const line = raw.replace(/#.*$/, '').trim();
		if (!line) continue;
		const [k, ...rest] = line.split(':');
		const key = k.trim().toLowerCase();
		const val = rest.join(':').trim();
		if (key === 'user-agent') {
			if (!cur || cur.rules.length) groups.push((cur = { agents: [], rules: [] }));
			cur.agents.push(val);
		} else if (key === 'allow' || key === 'disallow') {
			expect(cur, `規則「${line}」前面要有 User-agent`).not.toBeNull();
			cur.rules.push([key, val]);
		}
	}
	const ruleOf = (ua) => groups.find((g) => g.agents.includes(ua));
	const bots = [
		'OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', // AI 搜尋
		'ChatGPT-User', 'Claude-User', 'Perplexity-User', // 使用者當下要求的讀取
		'GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot', 'Applebot-Extended', // 模型訓練
	];
	for (const ua of ['*', ...bots]) {
		const g = ruleOf(ua);
		expect(g, `${ua} 有自己的規則`).toBeTruthy();
		expect(g.rules, `${ua} 放行全站`).toEqual([['allow', '/']]);
	}
	expect(t).toContain(`Sitemap: ${SITE}/sitemap-index.xml`);
});

test('sitemap：文章頁有更新日期、跟結構化資料一致；其他頁不標', () => {
	const xml = readdirSync('dist')
		.filter((n) => /^sitemap-\d+\.xml$/.test(n))
		.map((n) => readFileSync(join('dist', n), 'utf8'))
		.join('');
	const urls = [...xml.matchAll(/<url>(.*?)<\/url>/gs)].map((m) => ({
		loc: (m[1].match(/<loc>([^<]+)<\/loc>/) || [])[1],
		lastmod: (m[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1],
	}));
	expect(urls.length).toBeGreaterThan(posts.length);
	for (const id of posts) {
		const u = urls.find((x) => x.loc === `${SITE}/blog/${id}/`);
		expect(u, `${id} 在 sitemap 裡`).toBeTruthy();
		// 代號是一般寫法（小寫英數與連字號）就一定要有；對不上的（巢狀、大寫等）可以不標，但標了就不能錯
		if (/^[a-z0-9-]+$/.test(id)) expect(u.lastmod, `${id} 有更新日期`).toBeTruthy();
		if (u.lastmod) {
			const ld = ldOf(id);
			expect(Date.parse(u.lastmod)).toBe(Date.parse(ld.dateModified || ld.datePublished));
		}
	}
	for (const u of urls.filter((x) => !/\/blog\/.+\/$/.test(x.loc))) expect(u.lastmod, `${u.loc} 不標日期`).toBeUndefined();
});

test('文章頁結構化資料：作者帶對外個人頁；有三句摘要的帶 abstract，跟 llms.txt 一致', () => {
	const llms = readFileSync('dist/llms.txt', 'utf8');
	let withAbstract = 0;
	for (const id of posts) {
		const ld = ldOf(id);
		expect(ld, `${id} 有結構化資料`).toBeTruthy();
		expect(ld.author.sameAs, `${id} 作者的 sameAs`).toEqual(['https://www.linkedin.com/in/chungyuluo']);
		const html = readFileSync(join('dist/blog', id, 'index.html'), 'utf8');
		const hasSummary = html.includes('三句話看懂');
		expect(typeof ld.abstract === 'string' && ld.abstract.length > 0, `${id}：有「三句話看懂」就要有 abstract，沒有就不放`).toBe(hasSummary);
		if (ld.abstract) {
			withAbstract++;
			expect(llms, `${id} 的摘要也在 llms.txt`).toContain(`](${SITE}/blog/${id}/): ${oneLine(ld.abstract)}（`);
		}
	}
	expect(withAbstract, '至少一篇有三句摘要').toBeGreaterThan(0);
});
