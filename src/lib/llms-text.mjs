// @ts-check
// llms.txt 文章清單那一行的組裝（純函式，tests/llms-text.test.mjs 直接測）。
// 格式照 llmstxt.org：- [標題](網址): 說明（半形冒號加空白）。

/** 清單項目是一行：把換行收成空白，免得一篇摘要斷成好幾個項目。 @param {unknown} s */
export const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ').trim();

/** 連結文字裡的方括號會破壞連結語法，換成全形。 @param {unknown} s */
export const linkText = (s) => oneLine(s).replace(/\[/g, '［').replace(/\]/g, '］');

/** @param {Date} d */
export const ymd = (d) => d.toISOString().slice(0, 10);

/**
 * @param {{ title: string, description: string, pubDate: Date, updatedDate?: Date, summary?: string[] }} data
 * @param {string} url 文章的絕對網址
 */
export function postLine(data, url) {
	const { title, description, pubDate, updatedDate, summary } = data;
	const dates = `${ymd(pubDate)} 發布${updatedDate ? `、${ymd(updatedDate)} 更新` : ''}`;
	const text = summary && summary.length ? summary.join('') : description;
	return `- [${linkText(title)}](${url}): ${oneLine(text)}（${dates}）`;
}
