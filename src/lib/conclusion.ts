// 文章結論的三種類型（frontmatter 的 conclusion 欄）。
export const CONCLUSIONS = [
	{ key: 'adopt', label: '導入' },
	{ key: 'have', label: '已經有，差一層' },
	{ key: 'skip', label: '不做' },
] as const;
export type ConclusionKey = (typeof CONCLUSIONS)[number]['key'];
/** 這篇要圈哪一種結論。這行是評估類文章用的；生活類（series: life）一律不顯示，誤填了也不出現（站長 2026-12-24） */
export const conclusionOf = (d: { series?: string; conclusion?: ConclusionKey }): ConclusionKey | undefined => (d.series === 'life' ? undefined : d.conclusion);
