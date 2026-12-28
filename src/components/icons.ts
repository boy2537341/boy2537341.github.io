// 系列小圖示（24×24 viewBox 的 SVG 內容，照設計稿），顏色走模式變數。
// 對應：nas＝架構、wrench＝實作解法、chat＝AI 討論、flag＝鐵人賽、cert＝考照、seed＝緣由、bulb＝重點、book＝文章、map＝地圖
export const ICONS = {
	nas: '<rect x="5" y="3" width="14" height="18" rx="3" fill="var(--acc)"/><circle cx="9.5" cy="8" r="1.6" fill="var(--card)"/><circle cx="14.5" cy="8" r="1.6" fill="var(--card)"/><rect x="8" y="14" width="8" height="1.6" rx=".8" fill="var(--card)"/><rect x="8" y="17" width="8" height="1.6" rx=".8" fill="var(--card)"/>',
	book: '<path d="M3 5c3-1.5 6-1.5 9 0v14c-3-1.5-6-1.5-9 0z" fill="var(--acc)"/><path d="M21 5c-3-1.5-6-1.5-9 0v14c3-1.5 6-1.5 9 0z" fill="var(--acc2)"/>',
	map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="var(--tag)" stroke="var(--acc)" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="var(--acc)" stroke-width="1.6"/>',
	flag: '<path d="M6 3v18" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/><path d="M7 4h11l-3 4 3 4H7z" fill="var(--acc2)"/>',
	bulb: '<circle cx="12" cy="10" r="6.5" fill="var(--mark)" stroke="var(--acc2)" stroke-width="1.6"/><rect x="9" y="16" width="6" height="4" rx="1.5" fill="var(--acc)"/>',
	seed: '<path d="M12 21v-8" stroke="var(--acc)" stroke-width="2" stroke-linecap="round"/><path d="M12 13c0-5-4-7-8-7 0 5 3 7 8 7zM12 11c0-4 3-6 7-6 0 4-3 6-7 6z" fill="var(--acc)"/>',
	wrench: '<path d="M14.5 3.5a5 5 0 0 0-5 6.6L3.8 15.8a2 2 0 0 0 2.8 2.8l5.7-5.7a5 5 0 0 0 6.6-5l-3 3-2.8-.6-.6-2.8z" fill="var(--acc2)"/>',
	chat: '<path d="M4 5h16v10H10l-5 4v-4H4z" fill="var(--acc)" stroke-linejoin="round"/><circle cx="9" cy="10" r="1.3" fill="var(--card)"/><circle cx="12" cy="10" r="1.3" fill="var(--card)"/><circle cx="15" cy="10" r="1.3" fill="var(--card)"/>',
	cert: '<circle cx="12" cy="9" r="6" fill="var(--acc2)"/><path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5" fill="var(--acc)"/><path d="M9.5 9l1.8 1.8 3.4-3.6" stroke="var(--card)" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
} as const;

export type IconKey = keyof typeof ICONS;

// 單篇文章自己的小圖示（96×80 viewBox），文章用 frontmatter 的 icon 填代號（content.config.ts 的列舉要同步）。
// album＝相簿、kid＝蠟筆小人（另外畫的，不是小朋友的原作）、bot＝機器人、team＝一個帶多個（多 AI 分工）、gauge＝指針快到底的壓力表（壓測）。
// 🔴 每篇文章一張、不重複（tests/post-image.test.mjs 會擋）：寫新文章就在這裡照主題多畫一張。沒填會退回系列的圖示，同系列第二篇沒填就算重複。
export const POST_ICONS = {
	album: '<rect x="22" y="6" width="60" height="48" rx="7" fill="var(--acc2)" transform="rotate(9 52 30)"/><rect x="10" y="16" width="68" height="54" rx="8" fill="var(--acc)"/><rect x="16" y="22" width="56" height="42" rx="4" fill="var(--card)"/><circle cx="30" cy="34" r="5.5" fill="var(--acc2)"/><path d="M16 60V56L32 43L42 51L56 36L72 50V60Q72 64 68 64H20Q16 64 16 60Z" fill="var(--acc)"/>',
	kid: '<g fill="none" stroke="var(--acc)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M34 9C24 8 17 15 18 24C19 33 26 37 34 36C43 36 49 30 48 21C47 13 42 9 32 10"/><path d="M27 29Q33 34 40 28"/><path d="M33 37L21 61L47 60Z"/><path d="M29 45L12 36M37 45L53 40"/><path d="M29 62L28 73M39 62L41 73"/></g><circle cx="28" cy="21" r="2.6" fill="var(--acc)"/><circle cx="38" cy="20.5" r="2.6" fill="var(--acc)"/><path d="M52 75Q62 69 69 73" fill="none" stroke="var(--acc2)" stroke-width="4.5" stroke-linecap="round"/><g transform="translate(70 72) rotate(24)"><path d="M0 0L-7 -13H7Z" fill="var(--acc2)"/><rect x="-8" y="-52" width="16" height="40" rx="2.5" fill="var(--acc2)"/><path d="M-8 -45H8M-8 -20H8" stroke="var(--card)" stroke-width="3"/></g>',
	bot: '<rect x="22" y="7" width="52" height="66" rx="10" fill="var(--acc)"/><g fill="var(--card)"><circle cx="38" cy="26" r="6"/><circle cx="58" cy="26" r="6"/><rect x="33" y="46" width="30" height="5.5" rx="2.7"/><rect x="33" y="57" width="30" height="5.5" rx="2.7"/></g>',
	team: '<path d="M48 34V46M16 54V46H80V54M48 46V54" fill="none" stroke="var(--ink)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><rect x="31" y="2" width="34" height="36.7" rx="6.5" fill="var(--acc)"/><g fill="var(--card)"><circle cx="41.5" cy="14.9" r="4.1"/><circle cx="54.5" cy="14.9" r="4.1"/><rect x="39.2" y="25.8" width="17.7" height="4.4" rx="2.2"/></g><rect x="4" y="52" width="24" height="25.9" rx="4.6" fill="var(--fig-blue)"/><g fill="var(--card)"><circle cx="11.4" cy="61.1" r="2.9"/><circle cx="20.6" cy="61.1" r="2.9"/><rect x="9.8" y="68.8" width="12.5" height="3.1" rx="1.6"/></g><rect x="36" y="52" width="24" height="25.9" rx="4.6" fill="var(--acc2)"/><g fill="var(--card)"><circle cx="43.4" cy="61.1" r="2.9"/><circle cx="52.6" cy="61.1" r="2.9"/><rect x="41.8" y="68.8" width="12.5" height="3.1" rx="1.6"/></g><rect x="68" y="52" width="24" height="25.9" rx="4.6" fill="var(--acc)"/><g fill="var(--card)"><circle cx="75.4" cy="61.1" r="2.9"/><circle cx="84.6" cy="61.1" r="2.9"/><rect x="73.8" y="68.8" width="12.5" height="3.1" rx="1.6"/></g>',
	gauge: '<g fill="none" stroke-width="13"><path d="M12.0 58.0A36 36 0 0 1 28.9 27.5" stroke="var(--acc)"/><path d="M31.1 26.2A36 36 0 0 1 64.9 26.2" stroke="var(--acc2)"/><path d="M67.1 27.5A36 36 0 0 1 84.0 58.0" stroke="#c4512d"/></g><path d="M48 58L71.8 45.3" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/><circle cx="48" cy="58" r="7" fill="var(--ink)"/><rect x="28" y="70" width="40" height="6" rx="3" fill="var(--ink)"/>',
	talk: '<path d="M12 6H50Q58 6 58 14V34Q58 42 50 42H30L18 53V42H12Q4 42 4 34V14Q4 6 12 6Z" fill="var(--acc)"/><path d="M50 26H84Q92 26 92 34V54Q92 62 84 62H80V74L67 62H50Q42 62 42 54V34Q42 26 50 26Z" fill="var(--acc2)" stroke="var(--card)" stroke-width="4"/><g fill="var(--card)"><circle cx="17" cy="24" r="3.6"/><circle cx="29" cy="24" r="3.6"/></g><path d="M56 40H78M56 49H70" stroke="var(--card)" stroke-width="5" stroke-linecap="round"/>',
} as const;

export type PostIconKey = keyof typeof POST_ICONS;
