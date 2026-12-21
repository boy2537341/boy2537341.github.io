// 產生全站預設分享圖 public/og-default.png（1200×630；LinkedIn、Telegram、Facebook、X 貼網址時的縮圖）。
// 用法：node scripts/make-og-image.mjs            → 寫 public/og-default.png
//       node scripts/make-og-image.mjs --out <檔>  → 寫到別處（預覽用）
// 做法：同一套字型（Zen Maru Gothic、思源黑體，SIL OFL 1.1）與網站配色排一張 HTML，用 Playwright 的 Chromium 截圖。
// 圖是提交進 repo 的成品，建置時不重跑；改文案或版型後手動重跑一次再提交。
import { chromium } from '@playwright/test';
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
// 吉祥物「小管家」照 src/components/Mascot.astro 的 hi 表情，顏色變數換成紙張模式的實際色碼。
const C = { hero: '#2f7d73', heroInk: '#fffaf0', bg: '#f5eee0', ink: '#2e2a24', soft: '#6b6356', mark: '#ffe08a', acc: '#2f7d73', acc2: '#e9a23b' };
const mascot = `<svg viewBox="0 0 200 210" width="300" height="315" aria-hidden="true">
 <ellipse cx="100" cy="198" rx="62" ry="8" fill="#0003"/>
 <path d="M100 46V26" stroke="#3b3326" stroke-width="4" stroke-linecap="round"/>
 <path d="M100 28c-2-12 6-20 18-20-1 12-8 19-18 20z" fill="#7cc48a"/>
 <rect x="40" y="44" width="120" height="146" rx="26" fill="#f2e6cf"/>
 <rect x="40" y="44" width="120" height="146" rx="26" fill="none" stroke="#3b3326" stroke-width="4"/>
 <path d="M150 60v112q0 14-14 14H64" stroke="#d9c9aa" stroke-width="8" fill="none" stroke-linecap="round"/>
 <rect x="56" y="66" width="88" height="64" rx="16" fill="#2a2620"/>
 <circle cx="80" cy="92" r="8" fill="${C.acc2}"/><circle cx="120" cy="92" r="8" fill="${C.acc2}"/>
 <path d="M88 112q12 10 24 0" stroke="#3b3326" stroke-width="4" fill="none" stroke-linecap="round"/>
 <circle cx="62" cy="114" r="6" fill="#f2a7a0" opacity=".7"/><circle cx="138" cy="114" r="6" fill="#f2a7a0" opacity=".7"/>
 <path d="M84 144l16 8 16-8v18l-16-8-16 8z" fill="${C.acc}"/><circle cx="100" cy="153" r="4" fill="${C.acc2}"/>
 <rect x="62" y="172" width="34" height="5" rx="2.5" fill="#cbb995"/><rect x="104" y="172" width="34" height="5" rx="2.5" fill="#cbb995"/>
 <path d="M168 120q16-14 14-34" stroke="#cfc3ad" stroke-width="12" fill="none" stroke-linecap="round"/>
</svg>`;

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
  .mascot { position: absolute; right: 92px; bottom: 58px; }
</style></head><body>
  <div class="site">chungyuluo.com</div>
  <div class="name">駱忠宇</div>
  <div class="en">Chung-Yu Luo</div>
  <div class="line">以前只能用想的事，<br>現在跟<span class="hl">AI 動手做</span>就對了。</div>
  <div class="foot">從實作到整理，都由 AI 一起記錄下來的實驗筆記。</div>
  <div class="mascot">${mascot}</div>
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
