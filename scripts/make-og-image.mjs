// 產生全站預設分享圖 public/og-default.png（1200×630；LinkedIn、Telegram、Facebook、X 貼網址時的縮圖）。
// 用法：node scripts/make-og-image.mjs            → 寫 public/og-default.png
//       node scripts/make-og-image.mjs --out <檔>  → 寫到別處（預覽用）
// 做法：同一套字型（霞鶩文楷、思源黑體，SIL OFL 1.1）與網站配色排一張 HTML，用 Playwright 的 Chromium 截圖。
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
const css = [font('lxgw-wenkai-tc', '400.css'), font('noto-sans-tc', '400.css'), font('noto-sans-tc', '700.css')];

// 配色與 src/styles/global.css 相同：白底、墨色字、紅筆只用在圈註；文案取自 src/consts.ts 的 SITE_DESCRIPTION（站長原話，改那邊要同步改這裡）
const html = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8">
${css.map((h) => `<link rel="stylesheet" href="${h}">`).join('\n')}
<style>
  * { margin: 0; box-sizing: border-box; }
  html, body { width: ${W}px; height: ${H}px; background: #ffffff; color: #1d1d1f; }
  body { padding: 76px 96px 64px; display: flex; flex-direction: column; font-family: 'Noto Sans TC', sans-serif; }
  .site { font-size: 26px; color: #5c5c5c; letter-spacing: 0.02em; }
  .name { margin-top: 56px; font-family: 'LXGW WenKai TC', serif; font-size: 112px; line-height: 1.05; }
  .en { margin-top: 10px; font-size: 36px; color: #4a4a4a; letter-spacing: 0.04em; }
  .line { margin-top: 52px; font-size: 42px; line-height: 1.45; font-weight: 700; }
  .ai { position: relative; display: inline-block; padding: 0 6px; }
  .ai svg { position: absolute; left: -14px; top: -14px; width: calc(100% + 28px); height: calc(100% + 26px); overflow: visible; }
  .u { position: relative; display: inline-block; }
  .u svg { position: absolute; left: -4px; bottom: -14px; width: calc(100% + 8px); height: 16px; }
  .foot { margin-top: auto; padding-top: 22px; border-top: 2px solid #e4e4e4; font-size: 28px; color: #5c5c5c; }
</style></head><body>
  <div class="site">chungyuluo.com</div>
  <div class="name">駱忠宇</div>
  <div class="en">Chung-Yu Luo</div>
  <div class="line">以前只能用想的事，現在跟 <span class="ai">AI<svg viewBox="0 0 100 60" preserveAspectRatio="none"><path d="M54 4 C22 2 4 14 5 31 C6 48 30 57 55 55 C80 53 97 42 95 26 C93 12 74 3 48 7" fill="none" stroke="#c8361d" stroke-width="3.2" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></span> <span class="u">動手做<svg viewBox="0 0 300 12" preserveAspectRatio="none"><path d="M2 8 C60 3 120 10 180 5 C230 2 270 8 298 4" fill="none" stroke="#c8361d" stroke-width="3.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></span>就對了。</div>
  <div class="foot">從實作到整理，都由 AI 一起記錄下來的實驗筆記。</div>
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
	for (const fam of ['LXGW WenKai TC', 'Noto Sans TC']) {
		if (!loaded.includes(fam)) throw new Error(`字型沒有載入：${fam}（已載入：${[...new Set(loaded)].join('、') || '無'}）`);
	}
	mkdirSync(dirname(out), { recursive: true });
	await page.screenshot({ path: out, type: 'png', clip: { x: 0, y: 0, width: W, height: H } });
	console.log(`已產生 ${out}（${W}×${H}）`);
} finally {
	await browser.close();
	rmSync(tmp, { recursive: true, force: true });
}
