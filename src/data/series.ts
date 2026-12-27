// 文章系列。文章列表的切換鈕、文章卡片的色塊封面與文章頁的 chip 都讀這裡。
// 文章用 frontmatter 的 series 填系列 id（content.config.ts 的列舉要同步）。
// 目前有 trunk、life；其他系列的名字和題目都還沒定，定案前不要放進來、也不要出現在畫面上。
import type { IconKey } from '../components/icons';

export interface Series {
	id: string;
	name: string;
	icon: IconKey;
	/** 一句定位 */
	blurb: string;
	/** 卡片封面的色塊（CSS 變數，三種模式會自己換色） */
	cover: string;
}

export const SERIES = {
	// 暫名，等路線圖定案
	trunk: {
		id: 'trunk',
		name: '架構主幹',
		icon: 'nas',
		blurb: '家裡這套個人 AI 系統怎麼長成現在的樣子，每個元件為什麼這樣設計。',
		cover: 'var(--acc2)',
	},
	// 站長 2026-12-22 定：程式以外、家裡的事
	life: {
		id: 'life',
		name: '生活',
		icon: 'seed',
		blurb: '程式以外的事：家裡的人、小朋友的畫，還有跟 AI 一起做的小東西。',
		cover: 'var(--acc)',
	},
} as const satisfies Record<string, Series>;

export type SeriesId = keyof typeof SERIES;
export const SERIES_IDS = Object.keys(SERIES) as SeriesId[];
