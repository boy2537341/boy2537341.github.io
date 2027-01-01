// node --test tests/*.test.mjs
// 文章的短影音：還沒按之前不連 YouTube（原始碼裡沒有寫死的 iframe），按了才用不留 cookie 的網域載入；
// 沒有 JavaScript 時封面是一條到 YouTube 的連結；影片代號的格式由內容欄位把關。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const short = read('src/components/Short.astro');
const [, front, body] = short.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
const markup = body.slice(0, body.indexOf('<script>'));
const script = body.slice(body.indexOf('<script>'), body.indexOf('</script>'));

test('還沒按之前，頁面上沒有 iframe，也沒有任何 YouTube 的圖或程式', () => {
	assert.doesNotMatch(markup, /<iframe/i);
	assert.doesNotMatch(markup, /ytimg|youtube-nocookie|youtube\.com\/embed/i);
});

test('播放器只在按下去之後建立，用 youtube-nocookie 網域', () => {
	const click = script.slice(script.indexOf("addEventListener('click'"));
	assert.ok(click.length > 0);
	assert.match(click, /createElement\('iframe'\)/);
	assert.match(click, /https:\/\/www\.youtube-nocookie\.com\/embed\/\$\{box\.dataset\.short\}/);
	// 按之前那一段不能建立 iframe
	assert.doesNotMatch(script.slice(0, script.indexOf("addEventListener('click'")), /iframe/);
});

test('沒有 JavaScript 時，封面是到 YouTube 的連結；播放後另有一條「到 YouTube 看」', () => {
	assert.match(front, /const watch = `https:\/\/www\.youtube\.com\/shorts\/\$\{id\}`;/);
	assert.match(markup, /<a class="cover" href=\{watch\}[^>]*data-short-cover>/);
	assert.match(markup, /<p class="out"><a href=\{watch\} target="_blank" rel="noopener">到 YouTube 看<\/a><\/p>/);
});

test('影片代號只收 11 碼的 YouTube 代號', () => {
	const cfg = read('src/content.config.ts');
	const m = cfg.match(/id: z\.string\(\)\.regex\((\/.+?\/)\)/);
	assert.ok(m, '內容欄位要有 short.id 的格式檢查');
	const re = new RegExp(m[1].slice(1, -1));
	assert.ok(re.test('tZHMBT6eVZI'));
	for (const bad of ['', 'abc', 'tZHMBT6eVZI1', 'tZHMBT6eVZ/', 'https://youtu.be/tZHMBT6eVZI', 'tZHMBT6eVZI?x=1']) assert.ok(!re.test(bad), bad);
});

test('多模型討論那篇有掛短影音和封面', () => {
	const mdx = read('src/content/blog/multi-llm-discussion/index.mdx');
	const fm = mdx.slice(0, mdx.indexOf('\n---', 4));
	assert.match(fm, /\nshort:\n {2}id: tZHMBT6eVZI\n {2}cover: \.\/short-cover\.png\n/);
});

test('壓測那篇有掛短影音和封面', () => {
	const mdx = read('src/content/blog/ai-system-stress-test/index.mdx');
	const fm = mdx.slice(0, mdx.indexOf('\n---', 4));
	assert.match(fm, /\nshort:\n {2}id: 2n3l1_mbrZg\n {2}cover: \.\/short-cover\.png\n/);
});

test('照片那篇有掛短影音和封面', () => {
	const mdx = read('src/content/blog/nas-family-photos-ai/index.mdx');
	const fm = mdx.slice(0, mdx.indexOf('\n---', 4));
	assert.match(fm, /\nshort:\n {2}id: 4pUSXTHodpk\n {2}cover: \.\/short-cover\.png\n/);
});

test('版面只在有短影音的文章留位置', () => {
	const layout = read('src/layouts/BlogPost.astro');
	assert.match(layout, /<article class:list=\{\[short && 'has-short'\]\}>/);
	assert.match(layout, /\{short && <span class="short-gap" aria-hidden="true" \/>\}/);
	assert.match(layout, /\{short && <Short id=\{short\.id\} title=\{title\} cover=\{short\.cover\} icon=\{icon\} series=\{series\} \/>\}/);
});
