// 吉祥物資料（唯一來源）：每個角色一筆。加新角色＝把圖放進 public/mascot/、在 MASCOTS 加一筆，不必改元件。
// 圖是家裡的小朋友畫的，只做「取下來、擺好」，不改筆跡。
// 欄位：
//   id        唯一識別；<Mascot character="id"> 用它挑角色
//   family    家族（crayon 蠟筆家、glitter 亮粉家、whiteboard 白板上的朋友、bunny 素描本上的兔子、recent 新來的朋友：彩色筆與手寫板、sketch* 三區：速寫本新畫裡取下來的）
//   src/w/h   圖檔路徑與圖檔本身的像素寬高（要與實際檔案相符，tests/mascot-data.test.mjs 會核對）
//   night     夜間版圖檔（只把近黑筆跡換成暖淺色；沒有就不放 night 欄＝夜間也用原圖）
//   origin    kid＝家裡小朋友的原作；imitation＝照她的畫法另外畫的（不是原作）
//   anim      點了播哪一種分格動畫：go 跳、nod 點頭、hi 揮手、duck 躲下去
//   from      從哪一張新畫取下來的（HOME_GALLERY.more 的 src）；角色頁在圖說下標「出自《…》」
//   caption   「小畫家的角色」頁上圖下面那一行小字（也是那一頁按鈕的朗讀名稱）；沒有就不上那一頁
//   label     替代文字／按鈕朗讀文字：描述外觀，不寫人名
//   kind      在首頁那張畫裡的行為（只有有 scenePos 的角色用得到）：fig 可點、點了跳一下（預設）；still 不互動；bal 氣球，有人被點時晃
//   person    kind=fig 且是人：放著不動時的隨機扭一下只會選到 person
//   scenePos  在首頁那張畫裡的位置（百分比，相對整張畫）；沒有就不在首頁那張畫裡。陣列順序＝由下往上疊的順序
export type Family = 'crayon' | 'glitter' | 'whiteboard' | 'bunny' | 'recent' | 'sketchbig' | 'sketchpeople' | 'sketchsmall';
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
	/** 角色頁的圖說 */
	caption?: string;
	/** 出自哪一張新畫（/art/NN.webp） */
	from?: string;
	/** 夜間版圖檔（同尺寸） */
	night?: string;
	origin?: Origin;
	anim?: Anim;
	kind?: LayerKind;
	person?: boolean;
	scenePos?: ScenePos;
}

export const FAMILIES: readonly Family[] = ['crayon', 'glitter', 'whiteboard', 'bunny', 'recent', 'sketchbig', 'sketchpeople', 'sketchsmall'];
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
	{ id: 'orange', family: 'crayon', origin: 'kid', src: '/mascot/orange.webp', night: '/mascot/night/orange.webp', w: 238, h: 341, label: '橘色的人', caption: '橘色的人', kind: 'fig', person: true, scenePos: { left: 18.01, top: 45.32, width: 22.01 } },
	{ id: 'pink', family: 'crayon', origin: 'kid', src: '/mascot/pink.webp', night: '/mascot/night/pink.webp', w: 192, h: 317, label: '粉紅色的人', caption: '粉紅色的人', kind: 'fig', person: true, scenePos: { left: 38.28, top: 42.01, width: 17.74 } },
	{ id: 'green', family: 'crayon', origin: 'kid', src: '/mascot/green.webp', night: '/mascot/night/green.webp', w: 292, h: 346, label: '綠色的人', caption: '綠色的人', kind: 'fig', person: true, scenePos: { left: 51.28, top: 39.99, width: 27.02 } },
	// 亮粉家：站在頁面線上的人、頁首小圖、文章結尾、404
	{ id: 'wave', family: 'glitter', origin: 'kid', src: '/mascot/homefig.webp', night: '/mascot/night/homefig.webp', w: 180, h: 211, label: '揮手的人', caption: '揮手的人', anim: 'hi' },
	{ id: 'm2', family: 'glitter', origin: 'kid', src: '/mascot/m2.webp', night: '/mascot/night/m2.webp', w: 414, h: 447, label: '生氣的人', caption: '生氣的人' },
	{ id: 'm3', family: 'glitter', origin: 'kid', src: '/mascot/m3.webp', night: '/mascot/night/m3.webp', w: 360, h: 535, label: '卡片上探頭的人', caption: '瞇眼笑的人', anim: 'duck' },
	{ id: 'm4', family: 'glitter', origin: 'kid', src: '/mascot/m4.webp', night: '/mascot/night/m4.webp', w: 377, h: 439, label: '笑咪咪的人', caption: '笑咪咪的人' },
	{ id: 'm5', family: 'glitter', origin: 'kid', src: '/mascot/m5.webp', night: '/mascot/night/m5.webp', w: 409, h: 518, label: '另一個生氣的人', caption: '生氣的綠色人' },
	// 蠟筆家的原作：首頁最大的一位
	{ id: 'b1', family: 'crayon', origin: 'kid', src: '/mascot/b1.webp', night: '/mascot/night/b1.webp', w: 728, h: 620, label: '藍色大頭的人', caption: '大頭人' },
	// 亮粉筆的另一位
	{ id: 'm1', family: 'glitter', origin: 'kid', src: '/mascot/m1.webp', night: '/mascot/night/m1.webp', w: 340, h: 535, label: '長頭髮張開手的人', caption: '長頭髮張開手的人' },
	// 白板上畫的
	{ id: 'w1', family: 'whiteboard', origin: 'kid', src: '/mascot/w1.webp', night: '/mascot/night/w1.webp', w: 353, h: 760, label: '長脖子', caption: '長脖子' },
	{ id: 'w2', family: 'whiteboard', origin: 'kid', src: '/mascot/w2.webp', night: '/mascot/night/w2.webp', w: 226, h: 760, label: '長頭髮', caption: '長頭髮' },
	{ id: 'w3', family: 'whiteboard', origin: 'kid', src: '/mascot/w3.webp', night: '/mascot/night/w3.webp', w: 394, h: 343, label: '黑毛球和小跟班', caption: '黑毛球和小跟班' },
	{ id: 'w5', family: 'whiteboard', origin: 'kid', src: '/mascot/w5.webp', night: '/mascot/night/w5.webp', w: 273, h: 680, label: '戴尖帽的企鵝一家', caption: '戴尖帽的企鵝一家' },
	// 素描本上的兔子
	{ id: 'r1', family: 'bunny', origin: 'kid', src: '/mascot/r1.webp', night: '/mascot/night/r1.webp', w: 272, h: 551, label: '粉紅耳朵的兔子', caption: '粉紅耳朵的兔子', anim: 'nod' },
	{ id: 'r2', family: 'bunny', origin: 'kid', src: '/mascot/r2.webp', night: '/mascot/night/r2.webp', w: 517, h: 467, label: '長手兔子', caption: '長手兔子', anim: 'nod' },
	{ id: 'r3', family: 'bunny', origin: 'kid', src: '/mascot/r3.webp', night: '/mascot/night/r3.webp', w: 317, h: 620, label: '彩虹兔子', caption: '彩虹兔子', anim: 'nod' },
	// 新來的朋友：彩色筆畫在紙上的兩位、手寫板上的一位
	{ id: 'k1', family: 'recent', origin: 'kid', src: '/mascot/k1.webp', night: '/mascot/night/k1.webp', w: 575, h: 620, label: '頭髮一根根豎起來的綠色大臉', caption: '刺蝟頭' },
	{ id: 'k3', family: 'recent', origin: 'kid', src: '/mascot/k3.webp', night: '/mascot/night/k3.webp', w: 277, h: 680, label: '肚子裡還有一張臉的人', caption: '肚子裡有一張臉' },
	{ id: 'k4', family: 'recent', origin: 'kid', src: '/mascot/k4.webp', night: '/mascot/night/k4.webp', w: 388, h: 464, label: '黑頭髮、戴黃綠色眼鏡、穿藍裙子的人', caption: '戴眼鏡的人' },
	// 速寫本新畫裡取下來的（只裁切、去紙底，沒改筆跡）。名字是暫定的，要她或爸爸改
	{ id: 's01', family: 'sketchbig', origin: 'kid', src: '/mascot/s01.webp', night: '/mascot/night/s01.webp', w: 536, h: 560, label: '格子背殼、橘色的小烏龜', caption: '橘色小烏龜', from: '/art/09.webp' },
	{ id: 's02', family: 'sketchbig', origin: 'kid', src: '/mascot/s02.webp', night: '/mascot/night/s02.webp', w: 468, h: 620, label: '背上畫滿格子的大烏龜', caption: '格子大烏龜', from: '/art/10.webp' },
	{ id: 's03', family: 'sketchbig', origin: 'kid', src: '/mascot/s03.webp', night: '/mascot/night/s03.webp', w: 682, h: 469, label: '一圈花邊的朋友挨著橘色笑臉', caption: '花邊朋友和笑臉', from: '/art/12.webp' },
	{ id: 's12', family: 'sketchbig', origin: 'kid', src: '/mascot/s12.webp', night: '/mascot/night/s12.webp', w: 557, h: 441, label: '七種顏色的彩虹', caption: '彩虹', from: '/art/03.webp' },
	{ id: 's18', family: 'sketchbig', origin: 'kid', src: '/mascot/s18.webp', night: '/mascot/night/s18.webp', w: 582, h: 543, label: '圍著紫色圍巾的粉紅色雪人', caption: '圍圍巾的雪人', from: '/art/07.webp' },
	{ id: 's15', family: 'sketchpeople', origin: 'kid', src: '/mascot/s15.webp', night: '/mascot/night/s15.webp', w: 396, h: 500, label: '方臉、黃衣服、紅耳朵的人', caption: '方臉的人', from: '/art/13.webp' },
	{ id: 's13', family: 'sketchpeople', origin: 'kid', src: '/mascot/s13.webp', night: '/mascot/night/s13.webp', w: 511, h: 361, label: '手牽手的三個人', caption: '手牽手的三個人', from: '/art/03.webp' },
	{ id: 's14', family: 'sketchpeople', origin: 'kid', src: '/mascot/s14.webp', night: '/mascot/night/s14.webp', w: 369, h: 368, label: '紫色的、牽著一條長線的人', caption: '拖著長線的人', from: '/art/06.webp' },
	{ id: 's04', family: 'sketchpeople', origin: 'kid', src: '/mascot/s04.webp', night: '/mascot/night/s04.webp', w: 322, h: 327, label: '大耳朵、細手細腳的朋友', caption: '大耳朵朋友', from: '/art/04.webp' },
	{ id: 's07', family: 'sketchpeople', origin: 'kid', src: '/mascot/s07.webp', night: '/mascot/night/s07.webp', w: 743, h: 292, label: '手牽手排成一排的企鵝', caption: '手牽手的企鵝', from: '/art/08.webp' },
	{ id: 's06', family: 'sketchpeople', origin: 'kid', src: '/mascot/s06.webp', night: '/mascot/night/s06.webp', w: 323, h: 274, label: '坐在咖啡色窩裡的小寶寶', caption: '窩裡的小寶寶', from: '/art/04.webp' },
	{ id: 's05', family: 'sketchsmall', origin: 'kid', src: '/mascot/s05.webp', night: '/mascot/night/s05.webp', w: 199, h: 186, label: '大耳朵的小朋友', caption: '大耳朵小朋友', from: '/art/04.webp' },
	{ id: 's08', family: 'sketchsmall', origin: 'kid', src: '/mascot/s08.webp', night: '/mascot/night/s08.webp', w: 155, h: 242, label: '頭上插著葉子的紫色朋友', caption: '葉子頭', from: '/art/02.webp' },
	{ id: 's09', family: 'sketchsmall', origin: 'kid', src: '/mascot/s09.webp', night: '/mascot/night/s09.webp', w: 158, h: 165, label: '翹著尾巴的紫色朋友', caption: '翹尾巴的朋友', from: '/art/02.webp' },
	{ id: 's10', family: 'sketchsmall', origin: 'kid', src: '/mascot/s10.webp', night: '/mascot/night/s10.webp', w: 162, h: 152, label: '張開雙手笑著的紫色小人', caption: '張開手的笑臉', from: '/art/02.webp' },
	{ id: 's11', family: 'sketchsmall', origin: 'kid', src: '/mascot/s11.webp', night: '/mascot/night/s11.webp', w: 128, h: 157, label: '舉著手的紫色小人', caption: '舉手的小人', from: '/art/02.webp' },
	{ id: 's16', family: 'sketchsmall', origin: 'kid', src: '/mascot/s16.webp', night: '/mascot/night/s16.webp', w: 149, h: 196, label: '頭髮亂亂的小人', caption: '長腿的小人', from: '/art/13.webp' },
	{ id: 's17', family: 'sketchsmall', origin: 'kid', src: '/mascot/s17.webp', night: '/mascot/night/s17.webp', w: 197, h: 159, label: '黃色的太陽', caption: '太陽', from: '/art/13.webp' },
	{ id: 's19', family: 'sketchsmall', origin: 'kid', src: '/mascot/s19.webp', night: '/mascot/night/s19.webp', w: 211, h: 232, label: '瞇眼笑、張開手的蛋形朋友', caption: '招手的蛋蛋', from: '/art/07.webp' },
	{ id: 's20', family: 'sketchsmall', origin: 'kid', src: '/mascot/s20.webp', night: '/mascot/night/s20.webp', w: 255, h: 238, label: '哈哈笑的蛋形朋友', caption: '哈哈笑的蛋蛋', from: '/art/07.webp' },
	{ id: 's21', family: 'sketchsmall', origin: 'kid', src: '/mascot/s21.webp', night: '/mascot/night/s21.webp', w: 209, h: 175, label: '圓滾滾笑咪咪的朋友', caption: '圓滾滾', from: '/art/07.webp' },
	{ id: 's22', family: 'sketchsmall', origin: 'kid', src: '/mascot/s22.webp', night: '/mascot/night/s22.webp', w: 177, h: 142, label: '有觸角和捲捲殼的蝸牛', caption: '捲捲蝸牛', from: '/art/07.webp' },
	{ id: 's23', family: 'sketchsmall', origin: 'kid', src: '/mascot/s23.webp', night: '/mascot/night/s23.webp', w: 98, h: 180, label: '嘴角往下的豆子朋友', caption: '嘟嘴的豆豆', from: '/art/07.webp' },
	{ id: 's24', family: 'sketchsmall', origin: 'kid', src: '/mascot/s24.webp', night: '/mascot/night/s24.webp', w: 154, h: 138, label: '紅色、下面有很多毛的朋友', caption: '紅色毛毛', from: '/art/01.webp' },
	// 照她的畫法另外畫的（不是原作）
	{ id: 'p1', family: 'glitter', origin: 'imitation', src: '/mascot/p1.webp', night: '/mascot/night/p1.webp', w: 486, h: 400, label: '珍珠', anim: 'hi' },
	{ id: 'p2', family: 'glitter', origin: 'imitation', src: '/mascot/p2.webp', night: '/mascot/night/p2.webp', w: 471, h: 400, label: '嚇一跳的珍珠' },
	{ id: 'a1', family: 'glitter', origin: 'imitation', src: '/mascot/a1.webp', night: '/mascot/night/a1.webp', w: 365, h: 470, label: '酪梨', anim: 'hi' },
];

export const getMascot = (id: string): Mascot => MASCOTS.find((m) => m.id === id) ?? MASCOTS.find((m) => m.id === DEFAULT_CHARACTER)!;
/** 首頁那張畫的各層：資料裡有 scenePos 的角色，照陣列順序 */
export const sceneLayers = (): (Mascot & { scenePos: ScenePos })[] => MASCOTS.filter((m): m is Mascot & { scenePos: ScenePos } => !!m.scenePos);

/** 卡片右上角探頭的人：只在桌機、只在第 cardIndex 張卡（0 起算）；h＝完整身高、show＝露出的高度（上半身，下面被卡片上緣遮住） */
export const PEEK = { id: 'm3', h: 104, show: 44, cardIndex: 0 };
/** 頁尾說明（站上的小人來源） */
/** 頁尾說明裡連到角色頁的那一段字 */
export const CREDIT_LINK = '家裡的小朋友畫的';
export const CHARACTERS_PATH = '/characters/';
export const CREDIT = '站上的小人是家裡的小朋友畫的；Q 版的珍珠和酪梨是照她的畫法另外畫的。';

/** 首頁「小畫家的作品」：介紹句旁邊站她的 Q 版（AI 照她的畫法畫的，要標明），下面三張她的作品。works 沒有 id 的那張＝整張畫（各層疊起來）。works 只放 origin＝kid 的；年份沒有紀錄就不寫 */
export const HOME_GALLERY = {
	title: '小畫家的作品',
	intro: '這些小人，都是我女兒珍珠畫的。',
	host: { id: 'p1', h: 118, hm: 92, foot: -2, note: '旁邊這位是珍珠的 Q 版，AI 照她的畫法畫的。' },
	works: [
		{ name: '雲、草、房子和人', medium: '蠟筆' },
		{ id: 'w5', name: '戴尖帽的企鵝一家', medium: '白板' },
		{ id: 'r3', name: '彩虹兔子', medium: '素描本' },
	] as { id?: string; name: string; medium: string }[],
	/** 收合起來的其他作品：畫紙照片（裁到只剩紙、去中繼資料），放在 public/art/。只放她畫的、沒有人臉與手、沒有看得出的名字 */
	more: [
		{ src: '/art/01.webp', w: 680, h: 484, name: '海裡的大家', medium: '彩色筆' },
		{ src: '/art/02.webp', w: 680, h: 484, name: '住了好多人的房子', medium: '彩色筆' },
		{ src: '/art/03.webp', w: 680, h: 479, name: '彩虹下手牽手', medium: '彩色筆' },
		{ src: '/art/04.webp', w: 680, h: 496, name: '樹上和樹下的朋友', medium: '彩色筆' },
		{ src: '/art/05.webp', w: 680, h: 491, name: '水邊的一天', medium: '彩色筆' },
		{ src: '/art/06.webp', w: 680, h: 475, name: '大彩虹', medium: '彩色筆' },
		{ src: '/art/07.webp', w: 680, h: 467, name: '雪人和企鵝們', medium: '彩色筆' },
		{ src: '/art/08.webp', w: 680, h: 486, name: '企鵝手牽手', medium: '彩色筆' },
		{ src: '/art/09.webp', w: 680, h: 483, name: '烏龜', medium: '彩色筆' },
		{ src: '/art/10.webp', w: 680, h: 492, name: '格子大烏龜', medium: '彩色筆和色鉛筆' },
		{ src: '/art/11.webp', w: 680, h: 483, name: '刺刺的朋友和娃娃', medium: '彩色筆和色鉛筆' },
		{ src: '/art/12.webp', w: 680, h: 495, name: '笑咪咪和牠的朋友', medium: '彩色筆' },
		{ src: '/art/13.webp', w: 680, h: 480, name: '太陽下的一團線', medium: '彩色筆' },
		{ src: '/art/14.webp', w: 680, h: 476, name: '好多顏色的一張', medium: '彩色筆' },
		{ src: '/art/15.webp', w: 680, h: 488, name: '圖形和字母', medium: '彩色筆' },
		{ src: '/art/16.webp', w: 680, h: 480, name: '鉛筆畫的刺刺', medium: '鉛筆' },
	] as { src: string; w: number; h: number; name: string; medium: string }[],
};

/** 「小畫家的角色」頁（/characters/）：開頭句與分區。每區 ids 照順序畫、同一區用同一個縮放倍率（保留她畫的大小差）；scene＝整張畫場景（全站唯一放整張畫的地方） */
export const GALLERY_INTRO = '這些角色都是家裡的小朋友畫的。點一下，他們會動。';
export interface GallerySection {
	id: string;
	title: string;
	blurb: string;
	ids?: string[];
	scene?: boolean;
}
export const GALLERY: GallerySection[] = [
	{ id: 'crayon', title: '蠟筆家族', blurb: '用蠟筆畫的，手腳是圈圈。', ids: ['pink', 'orange', 'green', 'b1'] },
	{ id: 'glitter', title: '亮粉家族', blurb: '用亮粉筆畫的，一筆一個顏色。', ids: ['wave', 'm1', 'm2', 'm3', 'm4', 'm5'] },
	{ id: 'whiteboard', title: '白板上的朋友', blurb: '在白板上畫的。', ids: ['w1', 'w2', 'w3', 'w5'] },
	{ id: 'bunny', title: '兔子們', blurb: '素描本上的三隻兔子。', ids: ['r1', 'r2', 'r3'] },
	{ id: 'recent', title: '新來的朋友', blurb: '最近畫的：兩位用彩色筆，一位畫在手寫板上。', ids: ['k1', 'k3', 'k4'] },
	{ id: 'sketchbig', title: '速寫本：大大的朋友', blurb: '從新畫裡取下來的，名字是暫定的。', ids: ['s01', 's02', 's03', 's12', 's18'] },
	{ id: 'sketchpeople', title: '速寫本：手牽手的朋友', blurb: '同一批新畫裡的人和朋友。', ids: ['s15', 's13', 's14', 's04', 's07', 's06'] },
	{ id: 'sketchsmall', title: '速寫本：小小的朋友', blurb: '新畫裡個子小小的那些。', ids: ['s05', 's08', 's09', 's10', 's11', 's16', 's17', 's19', 's20', 's21', 's22', 's23', 's24'] },
	{ id: 'scene', title: '她的一張畫', blurb: '整張畫原樣放在這裡：雲、草、房子、氣球和人。', scene: true },
];
/** 頁尾小字：不是她畫的那兩位，旁邊放小圖（明顯比上面的原作小） */
export const GALLERY_NOTE = { text: 'Q 版的珍珠和酪梨不是她畫的，是照她的畫法另外畫的。', ids: ['p1', 'a1'], h: 52 };
/** 單一角色顯示高度上限（px）：桌機、手機 */
export const GALLERY_MAX_H = { desktop: 220, phone: 150 };
/** 一區的縮放倍率：區內最高的那位剛好到上限，其他同一倍率（保留她畫的大小差） */
export const sectionScale = (ids: string[], maxH: number): number => maxH / Math.max(...ids.map((id) => getMascot(id).h));
