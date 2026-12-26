// /llms.txt：給 AI 搜尋與助理看的網站索引（格式照 llmstxt.org：標題、一句簡介、分節的連結清單）。
// 建置時產生：每篇已發布文章一行＝標題、網址、發布日期、三句摘要（沒有摘要就用說明文字）。草稿不會出現。
// 效果沒有可靠數字（多數 AI 搜尋目前不讀這個檔）；成本低，放著當選項。
import { AUTHOR, LANG, PAGE_DESC, SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { oneLine, postLine } from '../lib/llms-text.mjs';
import { getPublishedPosts } from '../lib/posts';

export async function GET(context) {
	const abs = (p) => new URL(p, context.site).href;
	const posts = await getPublishedPosts();
	const lines = [
		`# ${SITE_TITLE}`,
		'',
		`> ${oneLine(SITE_DESCRIPTION)}`,
		'',
		`作者：${AUTHOR}。語言：繁體中文（${LANG}）。個人網站，內容是作者自己的實作筆記。`,
		'',
		'## 文章',
		'',
		...posts.map((post) => postLine(post.data, abs(`/blog/${post.id}/`))),
		'',
		'## 其他頁面',
		'',
		`- [關於我](${abs('/about/')}): ${PAGE_DESC.about}`,
		`- [鐵人賽](${abs('/series/')}): ${PAGE_DESC.series}`,
		`- [成品](${abs('/works/')}): ${PAGE_DESC.works}`,
		`- [權利聲明](${abs('/rights/')}): ${PAGE_DESC.rights}`,
		`- [全部文章](${abs('/blog/')})`,
		'',
		'## 訂閱與索引',
		'',
		`- [RSS](${abs('/rss.xml')})`,
		`- [Sitemap](${abs('/sitemap-index.xml')})`,
		'',
	];
	return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
