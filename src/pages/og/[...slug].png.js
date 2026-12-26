// @ts-check
// 逐篇分享圖：/og/<文章代號>.png（1200×630）。只為「已發布、且沒有可用分享圖與封面圖」的文章產圖；草稿不產。
// 選圖規則見 src/lib/og-pick.mjs（BaseHead 用同一份）。
import { renderOgPng } from '../../lib/og-card.mjs';
import { ogTargets } from '../../lib/og-pick.mjs';
import { getPublishedPosts } from '../../lib/posts';

export async function getStaticPaths() {
	const posts = await getPublishedPosts();
	return ogTargets(posts).map((t) => ({ params: { slug: t.id }, props: { title: t.title } }));
}

/** @param {{ props: { title: string } }} ctx */
export async function GET({ props }) {
	const png = await renderOgPng(props.title);
	return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
