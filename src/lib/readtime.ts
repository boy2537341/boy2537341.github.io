// 閱讀時間：中文字數 ÷ 每分鐘約 400 字，取整數，最少 1 分鐘。
// 只算看得到的字：去掉程式碼區塊、行內程式碼、MDX 的 import／標籤、網址、圖片語法。
export const CHARS_PER_MINUTE = 400;

export function countChars(md: string): number {
	const text = md
		.replace(/^---[\s\S]*?\n---/, '') // frontmatter（render 回來的 body 通常已沒有，保險）
		.replace(/```[\s\S]*?```/g, '')
		.replace(/`[^`]*`/g, '')
		.replace(/^\s*(import|export)\s.*$/gm, '')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
		.replace(/\]\([^)]*\)/g, ']')
		.replace(/<[^>]+>/g, '');
	// 中文字（含全形標點以外的漢字）逐字算；英數字詞算一個字，大約等於一個中文字的閱讀量
	const han = (text.match(/\p{Script=Han}/gu) ?? []).length;
	const words = (text.replace(/\p{Script=Han}/gu, ' ').match(/[A-Za-z0-9]+/g) ?? []).length;
	return han + words;
}

export function readMinutes(chars: number): number {
	return Math.max(1, Math.round(chars / CHARS_PER_MINUTE));
}
