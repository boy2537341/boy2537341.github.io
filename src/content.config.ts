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
			// 選填：這篇的結論是哪一種（看到聽到一個做法→跟 AI 討論→導入／其實已經有、只差顆粒度／不做）。沒填就不顯示。
			conclusion: z.enum(['adopt', 'have', 'skip']).optional(),
			// 選填：作者本人的一句事後心得（只能是他自己的話，AI 不代寫）。沒填就不顯示。
			afterthought: z.string().min(1).optional(),
		}),
});

export const collections = { blog };
