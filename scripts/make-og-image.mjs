// 產生全站預設分享圖 public/og-default.png（1200×630；LinkedIn、Telegram、Facebook、X 貼網址時的縮圖）。
// 用法：node scripts/make-og-image.mjs            → 寫 public/og-default.png
//       node scripts/make-og-image.mjs --out <檔>  → 寫到別處（預覽用）
// 做法：同一套字型（Zen Maru Gothic、思源黑體，SIL OFL 1.1）與網站配色排一張 HTML，用 Playwright 的 Chromium 截圖。
// 圖是提交進 repo 的成品，建置時不重跑；改文案或版型後手動重跑一次再提交。
import { chromium } from '@playwright/test';
import { layoutMascots, loadMascotSizes, mascotDataUri } from '../src/lib/og-mascots.mjs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argOut = process.argv.indexOf('--out');
const out = resolve(argOut > -1 ? process.argv[argOut + 1] : `${root}/public/og-default.png`);
const W = 1200;
const H = 630;

const font = (pkg, file) => pathToFileURL(`${root}/node_modules/@fontsource/${pkg}/${file}`).href;
const css = [font('zen-maru-gothic', '700.css'), font('noto-sans-tc', '400.css'), font('noto-sans-tc', '700.css')];

// 配色＝src/styles/global.css 的紙張模式（首頁色塊 --hero、--heroInk，紙色 --bg，螢光筆 --mark，強調 --acc、--acc2）。
// 文案取自 src/consts.ts 的 SITE_DESCRIPTION（站長原話，改那邊要同步改這裡）。
const C = { hero: '#2f7d73', heroInk: '#fffaf0', bg: '#f5eee0', ink: '#2e2a24', soft: '#6b6356', mark: '#ffe08a', acc: '#2f7d73', acc2: '#e9a23b' };
// 右下角的角色組（地面線＋三個角色）：圖檔從 public/mascot/ 讀，用 sharp 轉 PNG 嵌入；版面與逐篇分享圖共用 src/lib/og-mascots.mjs。
const CAST = { right: 92, groundY: 505, tallest: 190 };
const cast = layoutMascots(await loadMascotSizes(), CAST);
const castHtml =
	`<div class="ground" style="left:${cast.line.x}px;top:${cast.line.y}px;width:${cast.line.w}px;height:${cast.line.h}px"></div>` +
	(await Promise.all(cast.items.map(async (i) => `<img alt="" src="${await mascotDataUri(i, 2)}" style="position:absolute;left:${i.x}px;top:${i.y}px;width:${i.w}px;height:${i.h}px">`))).join('');

const html = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8">
${css.map((h) => `<link rel="stylesheet" href="${h}">`).join('\n')}
<style>
  * { margin: 0; box-sizing: border-box; }
  html, body { width: ${W}px; height: ${H}px; background: ${C.hero}; color: ${C.heroInk}; }
  body { position: relative; padding: 60px 88px 0; display: flex; flex-direction: column; font-family: 'Noto Sans TC', sans-serif; overflow: hidden; }
  .site { font-size: 26px; letter-spacing: 0.03em; opacity: 0.85; }
  .name { margin-top: 30px; font-family: 'Zen Maru Gothic', 'Noto Sans TC', sans-serif; font-weight: 700; font-size: 116px; line-height: 1.08; letter-spacing: 0.02em; }
  .en { margin-top: 6px; font-size: 34px; letter-spacing: 0.05em; opacity: 0.9; }
  .line { margin-top: 34px; font-size: 44px; line-height: 1.5; font-weight: 700; }
  .hl { display: inline-block; margin: 0 4px; padding: 0 12px; border-radius: 10px; background: ${C.mark}; color: ${C.ink}; line-height: 1.32; }
  .foot { position: absolute; left: 0; right: 0; bottom: 0; height: 92px; padding: 0 88px; display: flex; align-items: center; background: ${C.bg}; color: ${C.soft}; font-size: 28px; }
  .ground { position: absolute; border-radius: 4px; background: #f2e6cf; }
</style></head><body>
  <div class="site">chungyuluo.com</div>
  <div class="name">駱忠宇</div>
  <div class="en">Chung-Yu Luo</div>
  <div class="line">以前只能用想的事，<br>現在跟<span class="hl">AI 動手做</span>就對了。</div>
  <div class="foot">從實作到整理，都由 AI 一起記錄下來的實驗筆記。</div>
  ${castHtml}
</body></html>`;

// 從暫存檔開（file://），字型 CSS 也是 file://，同源才載得到
const tmp = mkdtempSync(join(tmpdir(), 'og-image-'));
const htmlFile = join(tmp, 'og.html');
writeFileSync(htmlFile, html);
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
	await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
	await page.evaluate(() => document.fonts.ready);
	// 字型真的載到才截圖：任一字型沒載到（退回系統字）就失敗，不產出半成品
	const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')));
	for (const fam of ['Zen Maru Gothic', 'Noto Sans TC']) {
		if (!loaded.includes(fam)) throw new Error(`字型沒有載入：${fam}（已載入：${[...new Set(loaded)].join('、') || '無'}）`);
	}
	mkdirSync(dirname(out), { recursive: true });
	await page.screenshot({ path: out, type: 'png', clip: { x: 0, y: 0, width: W, height: H } });
	console.log(`已產生 ${out}（${W}×${H}）`);
} finally {
	await browser.close();
	rmSync(tmp, { recursive: true, force: true });
}
