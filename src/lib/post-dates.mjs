// @ts-check
// sitemap 的文章更新日期：用 Astro 自己的前言解析，再照內容集合 schema 一樣的方式（z.coerce.date＝new Date）轉成日期，
// 所以跟文章頁結構化資料（JSON-LD）的 dateModified／datePublished 是同一個瞬間，不受建置機器時區影響。
// 設定檔裡拿不到內容集合，只好自己讀檔；對不上 Astro 文章代號的（slug 覆寫、檔名有大寫或特殊字元）一律不標（寧缺勿錯）。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

/** @type {((code: string) => { frontmatter: Record<string, any> }) | null} */
let parse = null;
const getParse = () => (parse ??= createRequire(import.meta.url)('@astrojs/internal-helpers/frontmatter').parseFrontmatter);

// 檔名（代號）只要全是小寫英數與連字號，Astro 產生的 id 就跟檔名一樣；其他寫法 id 會被改寫，我們對不上就不標
const SAFE_ID = /^[a-z0-9][a-z0-9-]*$/;

/**
 * 一篇文章的 sitemap 日期（ISO 字串）；沒有可用日期、或 id 會被覆寫時回傳 undefined。
 * @param {string} text 整份 .md／.mdx
 * @returns {string | undefined}
 */
export function lastmodOf(text) {
	let fm;
	try {
		fm = getParse()(text).frontmatter;
	} catch {
		return undefined;
	}
	if (typeof fm.slug === 'string' && fm.slug) return undefined;
	const raw = fm.updatedDate ?? fm.pubDate;
	if (raw === undefined || raw === null || raw === '') return undefined;
	const d = new Date(raw);
	return Number.isNaN(d.valueOf()) ? undefined : d.toISOString();
}

/**
 * 掃文章目錄，回傳 { '/blog/<代號>/': 日期 }。
 * @param {string} [base]
 * @returns {Record<string, string>}
 */
export function postDates(base = 'src/content/blog') {
	/** @type {Record<string, string>} */
	const out = {};
	if (!existsSync(base)) return out;
	/** @param {string} f @param {string} id */
	const read = (f, id) => {
		if (!SAFE_ID.test(id)) return;
		const d = lastmodOf(readFileSync(f, 'utf8'));
		if (d) out['/blog/' + id + '/'] = d;
	};
	for (const name of readdirSync(base)) {
		// 兩種放法：<代號>/index.md(x)，或直接 <代號>.md(x)
		const single = name.match(/^(.+)\.mdx?$/);
		if (single) read(join(base, name), single[1]);
		else for (const idx of ['index.md', 'index.mdx']) if (existsSync(join(base, name, idx))) read(join(base, name, idx), name);
	}
	return out;
}
