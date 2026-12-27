// 發布在 Claude 上的成品（公開連結）。只列我本人已在 Claude 按下發布的；
// 加一筆之前先確認那個連結不用登入也開得了。
// post＝站上有對應文章時填，頁面會多一個「相關文章」連結。
// icon、series＝左邊小圖（和 /blog/ 列表同一套）：icon 是 icons.ts 的 POST_ICONS 代號，series 決定色塊顏色；
// 兩個都選填，沒填 icon 就用系列的圖示，連系列也沒有就是書本。
import type { PostIconKey } from '../components/icons';
import type { SeriesId } from './series';

export interface Work {
	title: string;
	description: string;
	url: string;
	published: string; // YYYY-MM-DD
	post?: { href: string; label: string };
	icon?: PostIconKey;
	series?: SeriesId;
}

export const WORKS: Work[] = [
	{
		title: 'AI 管家整體架構',
		description: '一張可以點的架構圖：從 NAS 上的一個 AI 管家，到多個 AI 分工，共五個階段。切換階段看架構怎麼變，點元件看它要解決什麼問題。',
		url: 'https://claude.ai/artifact/LSavzDrQvqUFKrJcTi9vT8',
		published: '2026-12-21',
		post: { href: '/blog/ai-butler-architecture/', label: '從一個 agent 到多個 AI 分工' },
		icon: 'bot',
		series: 'trunk',
	},
];

/** 新的在前 */
export const latestWorks = (): Work[] => [...WORKS].sort((a, b) => b.published.localeCompare(a.published));
