// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// sitemap 的更新日期：文章頁用開頭欄位的 updatedDate，沒有就用 pubDate；其他頁不標（沒有可靠的日期就不寫）。
// 設定檔裡拿不到內容集合，直接讀文章開頭那幾行。
function postDates() {
	const base = 'src/content/blog';
	/** @type {Record<string, string>} */
	const out = {};
	if (!existsSync(base)) return out;
	const read = (/** @type {string} */ f, /** @type {string} */ id) => {
		const fm = (readFileSync(f, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
		const pick = (/** @type {string} */ k) => (fm.match(new RegExp('^' + k + ':\\s*[\'"]?(\\d{4}-\\d{2}-\\d{2}[^\'"\\s]*)', 'm')) || [])[1];
		const d = new Date(pick('updatedDate') || pick('pubDate') || '');
		if (!Number.isNaN(d.valueOf())) out['/blog/' + id + '/'] = d.toISOString();
	};
	for (const name of readdirSync(base)) {
		// 兩種放法：<代號>/index.md(x)，或直接 <代號>.md(x)
		const single = name.match(/^(.+)\.mdx?$/);
		if (single) read(join(base, name), single[1]);
		else for (const idx of ['index.md', 'index.mdx']) if (existsSync(join(base, name, idx))) read(join(base, name, idx), name);
	}
	return out;
}
const LASTMOD = postDates();

// https://astro.build/config
export default defineConfig({
	site: 'https://chungyuluo.com',
	integrations: [
		mdx(),
		sitemap({
			serialize(item) {
				const lastmod = LASTMOD[new URL(item.url).pathname];
				return lastmod ? { ...item, lastmod } : item;
			},
		}),
	],
});
