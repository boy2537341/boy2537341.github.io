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
		}),
});

export const collections = { blog };
