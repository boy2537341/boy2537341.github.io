// @ts-check
// 分享圖選用規則（純函式，BaseHead 與產圖端點共用）：
//   文章有 jpg／png 分享圖（shareImage）→ 用它；沒有 → 有 jpg／png 封面圖（heroImage）用封面圖；都沒有 → 用建置時自動產的 /og/<代號>.png；
//   非文章頁 → 全站預設圖。
// webp、svg、gif 各平台收不收不一致（svg 都不收），不當分享圖。

/** 全站預設分享圖（public/og-default.png，1200×630） */
export const DEFAULT_OG_PATH = '/og-default.png';

/**
 * 文章自己的圖（shareImage、heroImage）能不能直接當分享圖
 * @param {{ format?: string } | undefined | null} image Astro 的 ImageMetadata
 */
export function heroUsable(image) {
	return Boolean(image) && ['jpg', 'jpeg', 'png'].includes(String(image?.format).toLowerCase());
}

/** 自動產圖的網址路徑（site 根目錄起算） @param {string} id 文章代號 */
export function autoOgPath(id) {
	return `/og/${id}.png`;
}

/**
 * @param {{ share?: { format?: string } | null, hero?: { format?: string } | null, articleId?: string | null }} p
 * @returns {'share' | 'hero' | 'auto' | 'default'}
 */
export function pickOgKind({ share, hero, articleId }) {
	if (heroUsable(share)) return 'share';
	if (heroUsable(hero)) return 'hero';
	if (articleId) return 'auto';
	return 'default';
}

/**
 * 哪些文章要自動產圖：已發布（draft 不是 true；這裡再擋一次，不單靠上游過濾）且沒有可用的分享圖、封面圖。
 * @template {{ id: string, data: { draft?: boolean, title: string, shareImage?: { format?: string } | null, heroImage?: { format?: string } | null } }} P
 * @param {P[]} posts
 * @returns {{ id: string, title: string }[]}
 */
export function ogTargets(posts) {
	return posts.filter((p) => p.data.draft !== true && !heroUsable(p.data.shareImage) && !heroUsable(p.data.heroImage)).map((p) => ({ id: p.id, title: p.data.title }));
}
