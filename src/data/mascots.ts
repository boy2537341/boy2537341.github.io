// 吉祥物資料（唯一來源）：每個角色一筆。加新角色＝把圖放進 public/mascot/、在 MASCOTS 加一筆，不必改元件。
// 圖是家裡的小朋友畫的，只做「取下來、擺好」，不改筆跡。
// 欄位：
//   id        唯一識別；<Mascot character="id"> 用它挑角色
//   family    家族（目前兩種：crayon 蠟筆家、glitter 亮粉家）
//   src/w/h   圖檔路徑與圖檔本身的像素寬高（要與實際檔案相符，tests/mascot-data.test.mjs 會核對）
//   night     夜間版圖檔（只把近黑筆跡換成暖淺色；沒有就不放 night 欄＝夜間也用原圖）
//   origin    kid＝家裡小朋友的原作；imitation＝照她的畫法另外畫的（不是原作）
//   anim      點了播哪一種分格動畫：go 跳、nod 點頭、hi 揮手、duck 躲下去
//   label     替代文字／按鈕朗讀文字：描述外觀，不寫人名
//   kind      在首頁那張畫裡的行為（只有有 scenePos 的角色用得到）：fig 可點、點了跳一下（預設）；still 不互動；bal 氣球，有人被點時晃
//   person    kind=fig 且是人：放著不動時的隨機扭一下只會選到 person
//   scenePos  在首頁那張畫裡的位置（百分比，相對整張畫）；沒有就不在首頁那張畫裡。陣列順序＝由下往上疊的順序
export type Family = 'crayon' | 'glitter';
export type Origin = 'kid' | 'imitation';
export type Anim = 'go' | 'nod' | 'hi' | 'duck';
export type LayerKind = 'still' | 'fig' | 'bal';
export interface ScenePos {
	left: number;
	top: number;
	width: number;
}
export interface Mascot {
	id: string;
	family: Family;
	src: string;
	w: number;
	h: number;
	label: string;
	/** 夜間版圖檔（同尺寸） */
	night?: string;
	origin?: Origin;
	anim?: Anim;
	kind?: LayerKind;
	person?: boolean;
	scenePos?: ScenePos;
}

export const FAMILIES: readonly Family[] = ['crayon', 'glitter'];
export const ORIGINS: readonly Origin[] = ['kid', 'imitation'];
/** 沒指定角色時用的預設角色（揮手的人） */
export const DEFAULT_CHARACTER = 'wave';

/** 首頁那張畫本身的資料：整張畫寬／高與圖說（角色擺在哪由各角色的 scenePos 決定） */
export const HOME_SCENE = { aspect: 1.3326, caption: '圖：家裡的小畫家' };

export const MASCOTS: Mascot[] = [
	// 蠟筆家：首頁那張整張畫
	{ id: 'cloud', family: 'crayon', origin: 'kid', src: '/mascot/cloud.webp', w: 1082, h: 211, label: '雲', kind: 'still', scenePos: { left: 0, top: 2.69, width: 100 } },
	{ id: 'balloonL', family: 'crayon', origin: 'kid', src: '/mascot/balloonL.webp', w: 130, h: 499, label: '左邊的氣球', kind: 'bal', scenePos: { left: 6.02, top: 24.68, width: 12 } },
	{ id: 'balloonR', family: 'crayon', origin: 'kid', src: '/mascot/balloonR.webp', w: 84, h: 565, label: '右邊的氣球', kind: 'bal', scenePos: { left: 91.03, top: 12.67, width: 7.76 } },
	{ id: 'grass', family: 'crayon', origin: 'kid', src: '/mascot/grass.webp', w: 1028, h: 181, label: '草地', kind: 'still', scenePos: { left: 0, top: 77.65, width: 95.03 } },
	{ id: 'house', family: 'crayon', origin: 'kid', src: '/mascot/house.webp', w: 119, h: 224, label: '小房子', kind: 'fig', scenePos: { left: 76.28, top: 53.34, width: 11.02 } },
	{ id: 'orange', family: 'crayon', origin: 'kid', src: '/mascot/orange.webp', w: 238, h: 341, label: '橘色的人', kind: 'fig', person: true, scenePos: { left: 18.01, top: 45.32, width: 22.01 } },
	{ id: 'pink', family: 'crayon', origin: 'kid', src: '/mascot/pink.webp', w: 192, h: 317, label: '粉紅色的人', kind: 'fig', person: true, scenePos: { left: 38.28, top: 42.01, width: 17.74 } },
	{ id: 'green', family: 'crayon', origin: 'kid', src: '/mascot/green.webp', w: 292, h: 346, label: '綠色的人', kind: 'fig', person: true, scenePos: { left: 51.28, top: 39.99, width: 27.02 } },
	// 亮粉家：站在頁面線上的人、頁首小圖、文章結尾、404
	{ id: 'wave', family: 'glitter', origin: 'kid', src: '/mascot/homefig.webp', night: '/mascot/night/homefig.webp', w: 180, h: 211, label: '揮手的人', anim: 'hi' },
	{ id: 'm2', family: 'glitter', origin: 'kid', src: '/mascot/m2.webp', night: '/mascot/night/m2.webp', w: 414, h: 447, label: '生氣的人' },
	{ id: 'm3', family: 'glitter', origin: 'kid', src: '/mascot/m3.webp', night: '/mascot/night/m3.webp', w: 360, h: 535, label: '卡片上探頭的人', anim: 'duck' },
	{ id: 'm4', family: 'glitter', origin: 'kid', src: '/mascot/m4.webp', night: '/mascot/night/m4.webp', w: 377, h: 439, label: '笑咪咪的人' },
	{ id: 'm5', family: 'glitter', origin: 'kid', src: '/mascot/m5.webp', night: '/mascot/night/m5.webp', w: 409, h: 518, label: '另一個生氣的人' },
	// 蠟筆家的原作：首頁最大的一位
	{ id: 'b1', family: 'crayon', origin: 'kid', src: '/mascot/b1.webp', night: '/mascot/night/b1.webp', w: 728, h: 620, label: '藍色大頭的人' },
	// 照她的畫法另外畫的（不是原作）
	{ id: 'p1', family: 'glitter', origin: 'imitation', src: '/mascot/p1.webp', night: '/mascot/night/p1.webp', w: 486, h: 400, label: '珍珠', anim: 'hi' },
	{ id: 'p2', family: 'glitter', origin: 'imitation', src: '/mascot/p2.webp', night: '/mascot/night/p2.webp', w: 471, h: 400, label: '嚇一跳的珍珠' },
	{ id: 'a1', family: 'glitter', origin: 'imitation', src: '/mascot/a1.webp', night: '/mascot/night/a1.webp', w: 365, h: 470, label: '酪梨', anim: 'hi' },
];

export const getMascot = (id: string): Mascot => MASCOTS.find((m) => m.id === id) ?? MASCOTS.find((m) => m.id === DEFAULT_CHARACTER)!;
/** 首頁那張畫的各層：資料裡有 scenePos 的角色，照陣列順序 */
export const sceneLayers = (): (Mascot & { scenePos: ScenePos })[] => MASCOTS.filter((m): m is Mascot & { scenePos: ScenePos } => !!m.scenePos);

/** 首頁那條線上的站位（由左到右）。h＝桌機顯示高度、hm＝手機顯示高度、foot＝腳底相對線的位移（負＝壓進線裡）；
 *  ml／mr＝左右外距（CSS 長度）、desktopOnly＝手機不放、buddy＝點它旁邊一位跟著點頭、first＝載入後約 1 秒自動揮一次（只有一位）、gapAfter＝這位右邊留一段空白（把落單的人和那群隔開） */
export interface LineSlot {
	id: string;
	h: number;
	hm?: number;
	foot: number;
	ml?: string;
	mr?: string;
	desktopOnly?: boolean;
	buddy?: boolean;
	first?: boolean;
	gapAfter?: boolean;
}
export const HOME_LINE: LineSlot[] = [
	{ id: 'm2', h: 88, foot: -3, ml: '16%', desktopOnly: true, gapAfter: true },
	{ id: 'b1', h: 210, hm: 105, foot: -6 },
	{ id: 'p1', h: 62, hm: 42, foot: -2, ml: '6px', buddy: true },
	{ id: 'a1', h: 112, hm: 70, foot: -4, ml: '18px', buddy: true, first: true },
	{ id: 'm4', h: 86, foot: -3, ml: '8px', mr: '5%', desktopOnly: true },
];
/** 卡片右上角探頭的人：只在桌機、只在第 cardIndex 張卡（0 起算）；h＝完整身高、show＝露出的高度（上半身，下面被卡片上緣遮住） */
export const PEEK = { id: 'm3', h: 104, show: 44, cardIndex: 0 };
/** 頁尾說明（站上的小人來源） */
export const CREDIT = '站上的小人是家裡的小朋友畫的；珍珠和酪梨是照她的畫法另外畫的。';
