// 全站共用資料。

export const SITE_TITLE = '駱忠宇 Chung-Yu Luo';
export const SITE_DESCRIPTION = '以前只能用想的事，現在跟 AI 動手做就對了。從實作到整理，都由 AI 一起記錄下來的實驗筆記。';
export const AUTHOR = '駱忠宇 Chung-Yu Luo';
export const LINKEDIN_URL = 'https://www.linkedin.com/in/chungyuluo';
export const THREADS_URL = 'https://www.threads.com/@g58787';
export const YOUTUBE_URL = 'https://www.youtube.com/channel/UCKwYT8s0RT3YrjbNH1Ci2dA';
export const CLAUDE_PROFILE_URL = 'https://claude.ai/u/chungyuluo';
export const LANG = 'zh-Hant-TW';
// Cloudflare Web Analytics 的站點代碼：本來就會出現在每一頁的原始碼裡，不是祕密。不用 cookie。
export const CF_BEACON_TOKEN = '6a0beeabafc046d0a2f4ea4fb84a3bf3';

// 三個獨立頁的說明文字：頁面的 description 與 llms.txt 的「其他頁面」共用這一份
export const PAGE_DESC = {
	series: 'iThome 鐵人賽 30 天連載：在家裡 NAS 上架 AI 代理人的過程。',
	works: '點開就能看、能玩的東西：用 Claude 做的互動頁，還有小畫家的作品。',
	rights: '文章歡迎引用並註明出處；角色與畫作保留所有權利，不得商用、不得用於訓練生成模型。',
} as const;
