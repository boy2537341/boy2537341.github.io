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
