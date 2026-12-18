// 文章結論的三種類型（frontmatter 的 conclusion 欄）。
export const CONCLUSIONS = [
	{ key: 'adopt', label: '導入' },
	{ key: 'have', label: '已經有，差一層' },
	{ key: 'skip', label: '不做' },
] as const;
export type ConclusionKey = (typeof CONCLUSIONS)[number]['key'];
