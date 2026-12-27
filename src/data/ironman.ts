// iThome 鐵人賽 30 天連載（2026-08 完賽）：標題取自定稿、網址取自發布登錄。
// title／url 為 null 的那天，鐵人賽頁不列（目前沒有；第 29 篇 12-19 用戶說可以收）。
// bonus＝完賽後寫的番外（Day 31 起），鐵人賽頁另起一段。
export interface IronmanDay { day: number; title: string | null; url: string | null; bonus?: boolean }

export const IRONMAN_SERIES_URL = 'https://ithelp.ithome.com.tw/articles/10400832';

export const IRONMAN: IronmanDay[] = [
	{ day: 1, title: "我把 AI 管家裝進家裡的 NAS——30 天自架實錄", url: "https://ithelp.ithome.com.tw/articles/10400832" },
	{ day: 2, title: "為什麼一份 image 要跑兩個容器？我裝完半年才懂官方的設計", url: "https://ithelp.ithome.com.tw/articles/10400775" },
	{ day: 3, title: "我的 AI 有名字、有性格、有紅線——人格檔案設計實錄", url: "https://ithelp.ithome.com.tw/articles/10400858" },
	{ day: 4, title: "投資秘書、家居管家、備考顧問——六個 Agent 怎麼不打架", url: "https://ithelp.ithome.com.tw/articles/10400859" },
	{ day: 5, title: "自架 AI 的 Telegram 通訊層——從建立到測試", url: "https://ithelp.ithome.com.tw/articles/10400860" },
	{ day: 6, title: "家用 NAS 對外服務，但路由器一個 Port 都不開", url: "https://ithelp.ithome.com.tw/articles/10400861" },
	{ day: 7, title: "第一週小結——這半年我練的不是「用 AI」，是把散在家裡的東西接成一套", url: "https://ithelp.ithome.com.tw/articles/10400862" },
	{ day: 8, title: "每次重啟都失憶？框架給了三層記憶，我學會怎麼用它", url: "https://ithelp.ithome.com.tw/articles/10401625" },
	{ day: 9, title: "讓 AI 每天凌晨三點睡覺——Dreaming 機制", url: "https://ithelp.ithome.com.tw/articles/10401995" },
	{ day: 10, title: "記憶也會肥胖——當 DREAMS.md 長到 50KB", url: "https://ithelp.ithome.com.tw/articles/10401996" },
	{ day: 11, title: "兩個 AI 怎麼不分裂——跨系統記憶協作", url: "https://ithelp.ithome.com.tw/articles/10401998" },
	{ day: 12, title: "治理了半年，治理系統自己也胖了——兩千個 Markdown 的肥大與漂移", url: "https://ithelp.ithome.com.tw/articles/10401999" },
	{ day: 13, title: "我的 AI 沒有資料庫——全 Markdown 架構的瘋狂與合理", url: "https://ithelp.ithome.com.tw/articles/10402000" },
	{ day: 14, title: "第二週小結——給 AI 裝記憶的五個設計模式", url: "https://ithelp.ithome.com.tw/articles/10402001" },
	{ day: 15, title: "一個系統，兩個排程器——後來我把大半的 AI 拿掉了", url: "https://ithelp.ithome.com.tw/articles/10402040" },
	{ day: 16, title: "免費抓行情的代價——限速 300ms 與被 ban 的距離", url: "https://ithelp.ithome.com.tw/articles/10403155" },
	{ day: 17, title: "睡醒就有投資晨報——從快取到 Telegram 的最後一哩", url: "https://ithelp.ithome.com.tw/articles/10403156" },
	{ day: 18, title: "一筆 $864 的假股價，差點害我做錯決策", url: "https://ithelp.ithome.com.tw/articles/10403157" },
	{ day: 19, title: "濕度過高自動開除濕機——HA × Agent 從「提醒」到「閉環」", url: "https://ithelp.ithome.com.tw/articles/10403158" },
	{ day: 20, title: "服務掛了不用我管——兩層監控的自癒架構", url: "https://ithelp.ithome.com.tw/articles/10403159" },
	{ day: 21, title: "第三週小結——我自動化的不是決策，是那些讓我看不見狀況的雜事", url: "https://ithelp.ithome.com.tw/articles/10403160" },
	{ day: 22, title: "睡一覺醒來，我的 AI 刷了 $40 美金", url: "https://ithelp.ithome.com.tw/articles/10403301" },
	{ day: 23, title: "不是每個任務都配得上最聰明的模型——三層路由策略", url: "https://ithelp.ithome.com.tw/articles/10404359" },
	{ day: 24, title: "給 AI 立法——任何排程任務都要過的五道閘門", url: "https://ithelp.ithome.com.tw/articles/10404361" },
	{ day: 25, title: "我的系統每月考試——85 分，B 級", url: "https://ithelp.ithome.com.tw/articles/10404364" },
	{ day: 26, title: "自架系統資安自白——token 進了 git、密碼寫進 Markdown", url: "https://ithelp.ithome.com.tw/articles/10404362" },
	{ day: 27, title: "一句話重啟容器——MCP Server 工具層實作", url: "https://ithelp.ithome.com.tw/articles/10404365" },
	{ day: 28, title: "第四週小結——所謂「治理」，其實是五份清單和幾支腳本", url: "https://ithelp.ithome.com.tw/articles/10404366" },
	{ day: 29, title: "如果這套系統搬進銀行——一個金融 IT 人的合規推演", url: "https://ithelp.ithome.com.tw/articles/10404367" },
	{ day: 30, title: "30 天寫完我的 AI 管家——成本、數據與下一步", url: "https://ithelp.ithome.com.tw/articles/10404363" },
	{ day: 31, title: "跟一個管家過日子的第一個月——券商 API、一條過期的規則、一支還沒配對的手錶", url: "https://ithelp.ithome.com.tw/articles/10413705", bonus: true },
	{ day: 32, title: "一座只有一個人的 AI 軟體工廠——卡片、閘門與預算", url: "https://ithelp.ithome.com.tw/articles/10425004", bonus: true },
	{ day: 33, title: "這個系列寫到這裡——之後的，在自己的網站", url: "https://ithelp.ithome.com.tw/articles/10426006", bonus: true },
];
