// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { postDates } from './src/lib/post-dates.mjs';

// sitemap 的更新日期：文章頁用 updatedDate，沒有就用 pubDate；其他頁、對不上文章代號的頁不標（沒有可靠的日期就不寫）。
const LASTMOD = postDates();

// https://astro.build/config
export default defineConfig({
	site: 'https://chungyuluo.com',
	// 「關於」併進首頁，舊網址帶到首頁那一區（靜態網站：建置時產出一頁自動跳轉）
	redirects: { '/about/': '/#about' },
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
