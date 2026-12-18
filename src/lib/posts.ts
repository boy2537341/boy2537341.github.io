import { getCollection } from 'astro:content';

/** 已發布的文章（draft: true 一律不出現在建置結果），新的在前。 */
export async function getPublishedPosts() {
	const posts = await getCollection('blog', ({ data }) => data.draft !== true);
	return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}
