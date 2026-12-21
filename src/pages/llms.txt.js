// /llms.txt：給 AI 搜尋與助理看的網站索引（格式照 llmstxt.org：標題、一句簡介、分節的連結清單）。
// 建置時產生：每篇已發布文章一行＝標題、網址、發布日期、三句摘要（沒有摘要就用說明文字）。草稿不會出現。
// 效果沒有可靠數字（多數 AI 搜尋目前不讀這個檔）；成本低，放著當選項。
import { AUTHOR, LANG, SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { getPublishedPosts } from '../lib/posts';

// 清單項目是一行：把換行收成空白，免得一篇摘要斷成好幾個項目
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ').trim();
const ymd = (d) => d.toISOString().slice(0, 10);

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
		...posts.map((post) => {
			const { title, description, pubDate, updatedDate, summary } = post.data;
			const dates = `${ymd(pubDate)} 發布${updatedDate ? `、${ymd(updatedDate)} 更新` : ''}`;
			const text = summary && summary.length ? summary.join('') : description;
			return `- [${oneLine(title)}](${abs(`/blog/${post.id}/`)})：${oneLine(text)}（${dates}）`;
		}),
		'',
		'## 其他頁面',
		'',
		`- [關於我](${abs('/about/')})：駱忠宇是誰，這個網站在記什麼。`,
		`- [連載](${abs('/series/')})：iThome 鐵人賽 30 天連載：在家裡 NAS 上架 AI 代理人的過程。`,
		`- [成品](${abs('/works/')})：和 Claude 一起做、發布在 Claude 上的互動頁面。`,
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
