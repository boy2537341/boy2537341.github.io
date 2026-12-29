import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// 文章欄位漏填或填錯時建置直接失敗，不會發出半成品。
const blog = defineCollection({
	loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
	schema: ({ image }) =>
		z.object({
			title: z.string().min(1),
			description: z.string().min(1),
			pubDate: z.coerce.date(),
			updatedDate: z.coerce.date().optional(),
			// 必填：每篇都要明講是不是草稿
			draft: z.boolean(),
			tags: z.array(z.string().min(1)).min(1),
			heroImage: z.optional(image()),
			// 選填：分享連結上的小圖（jpg／png，1200×630）。只用在 og:image 與結構化資料，不顯示在文章裡。
			shareImage: z.optional(image()),
			// 選填：這篇的結論是哪一種（看到聽到一個做法→跟 AI 討論→導入／其實已經有、只差顆粒度／不做）。沒填就不顯示。
			conclusion: z.enum(['adopt', 'have', 'skip']).optional(),
			// 選填：作者本人的一句事後心得（只能是他自己的話，AI 不代寫）。沒填就不顯示。
			// 選填：所屬系列（id 見 src/data/series.ts；目前有 trunk、life）。沒填就不顯示系列 chip 與卡片圖示。
			series: z.enum(['trunk', 'life']).optional(),
			// 選填：這篇自己的小圖示（代號見 src/components/icons.ts 的 POST_ICONS）。每篇一張、不重複；沒填就用所屬系列的圖示。
			icon: z.enum(['album', 'kid', 'bot', 'team', 'gauge', 'talk', 'relay']).optional(),
			// 選填：「三句話看懂」，剛好三句。沒填就整塊不出現。（另一張卡會用同一個欄位產 llms.txt，欄位名與型別不要改）
			summary: z.array(z.string().min(1)).length(3).optional(),
			afterthought: z.string().min(1).optional(),
			// 選填：這篇的短影音。id 是 YouTube 影片代號（11 碼）；cover 是直式封面（9:16），沒給就用這篇的小圖示。
			// 文章頁標題旁放一張封面，按了才載入播放器。沒填就不顯示。
			short: z
				.object({
					id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
					cover: image().optional(),
				})
				.optional(),
		}),
});

export const collections = { blog };
