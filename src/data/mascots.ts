// 吉祥物資料（唯一來源）：每個角色一筆。加新角色＝把圖放進 public/mascot/、在 MASCOTS 加一筆，不必改元件。
// 圖是家裡的小朋友畫的，只做「取下來、擺好」，不改筆跡。
// 欄位：
//   id        唯一識別；<Mascot character="id"> 用它挑角色
//   family    家族（crayon 蠟筆家、glitter 亮粉家、whiteboard 白板上的朋友、bunny 素描本上的兔子、recent 新來的朋友：彩色筆與手寫板、penguin 企鵝和雪人、critter 小動物們、garden 花和天空、castle 愛心城堡、shape 三角形和機器人）。照畫材、畫法、樣子歸，不是只看畫材
//   src/w/h   圖檔路徑與圖檔本身的像素寬高（要與實際檔案相符，tests/mascot-data.test.mjs 會核對）
//   night     夜間版圖檔（只把近黑筆跡換成暖淺色；沒有就不放 night 欄＝夜間也用原圖）
//   origin    kid＝家裡小朋友的原作；imitation＝照她的畫法另外畫的（不是原作）
//   anim      點了播哪一種分格動畫：go 跳、nod 點頭、hi 揮手、duck 躲下去
//   from      從哪一張新畫取下來的（HOME_GALLERY.more 的 src）；角色頁在圖說下標「出自《…》」
//   fromHidden 取自整張不公開的畫：角色頁只標「出自另一張畫」，不寫畫名、不放原圖
//   part      分兩層的角色：可以單獨動的那一層（和 src 同尺寸，疊上去才完整）；pivot 是它的轉軸（百分比）
//   caption   「小畫家的角色」頁上圖下面那一行小字（也是那一頁按鈕的朗讀名稱）；沒有就不上那一頁
//   label     替代文字／按鈕朗讀文字：描述外觀，不寫人名
//   kind      在首頁那張畫裡的行為（只有有 scenePos 的角色用得到）：fig 可點、點了跳一下（預設）；still 不互動；bal 氣球，有人被點時晃
//   person    kind=fig 且是人：放著不動時的隨機扭一下只會選到 person
//   scenePos  在首頁那張畫裡的位置（百分比，相對整張畫）；沒有就不在首頁那張畫裡。陣列順序＝由下往上疊的順序
export type Family = 'crayon' | 'glitter' | 'whiteboard' | 'bunny' | 'recent' | 'penguin' | 'critter' | 'garden' | 'castle' | 'shape';
export type Origin = 'kid' | 'imitation';
export type Anim = 'go' | 'nod' | 'hi' | 'duck';
/** 角色頁的動作分八類（樣式在 global.css：平常圖自己循環，滑過或點到時再做一次大一點的）：
 *  mv-jump 跳一下、mv-sway 左右慢慢搖、mv-spin 轉一圈、mv-peek 探頭（縮下去再伸上來）、
 *  mv-float 漂浮、mv-breathe 一脹一縮、mv-walk 走過去再走回來、mv-blink 停一下再眨兩下。
 *  後來的 19 個各有自己的動作（多半一角色一種）：grow 從地上長出來、heartup 頭上的愛心飛起來、bow 鞠躬、door 躲進門後再探頭、
 *  toss 甩頭髮、wave 揮手、handstand 倒立、look 看左右再閉眼、beat 怦怦跳、puff 鼓起來、flip 翻跟斗、tumble 滾過去、
 *  roll 滾遠再回來、lift 箱子升起來、march 機器人走路、trot 邊跳邊搖尾巴、zoom 飛出去又飛回來 */
export type Move = 'mv-jump' | 'mv-sway' | 'mv-spin' | 'mv-peek' | 'mv-float' | 'mv-breathe' | 'mv-walk' | 'mv-blink'
	| 'mv-grow' | 'mv-heartup' | 'mv-bow' | 'mv-door' | 'mv-toss' | 'mv-wave' | 'mv-handstand' | 'mv-look' | 'mv-beat' | 'mv-puff' | 'mv-flip' | 'mv-tumble' | 'mv-roll' | 'mv-lift' | 'mv-march' | 'mv-trot' | 'mv-zoom';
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
	/** 取自整張不公開的畫 */
	fromHidden?: boolean;
	/** 夜間版圖檔（同尺寸） */
	night?: string;
	/** 可以單獨動的上層 */
	part?: { src: string; night: string; pivot?: [number, number] };
	origin?: Origin;
	anim?: Anim;
	kind?: LayerKind;
	person?: boolean;
	scenePos?: ScenePos;
}

export const FAMILIES: readonly Family[] = ['crayon', 'glitter', 'whiteboard', 'bunny', 'recent', 'penguin', 'critter', 'garden', 'castle', 'shape'];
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
	{ id: 's01', family: 'critter', origin: 'kid', src: '/mascot/s01.webp', night: '/mascot/night/s01.webp', w: 536, h: 560, label: '格子背殼、橘色的小烏龜', caption: '橘色小烏龜', from: '/art/09.webp' },
	{ id: 's02', family: 'critter', origin: 'kid', src: '/mascot/s02.webp', night: '/mascot/night/s02.webp', w: 468, h: 620, label: '背上畫滿格子的大烏龜', caption: '格子大烏龜', from: '/art/10.webp' },
	{ id: 's03', family: 'recent', origin: 'kid', src: '/mascot/s03.webp', night: '/mascot/night/s03.webp', w: 682, h: 469, label: '一圈花邊的朋友挨著橘色笑臉', caption: '花邊朋友和笑臉', from: '/art/12.webp' },
	{ id: 's12', family: 'garden', origin: 'kid', src: '/mascot/s12.webp', night: '/mascot/night/s12.webp', w: 557, h: 441, label: '七種顏色的彩虹', caption: '彩虹', from: '/art/03.webp' },
	{ id: 's18', family: 'penguin', origin: 'kid', src: '/mascot/s18.webp', night: '/mascot/night/s18.webp', w: 582, h: 543, label: '圍著紫色圍巾的粉紅色雪人', caption: '圍圍巾的雪人', from: '/art/07.webp' },
	{ id: 's15', family: 'recent', origin: 'kid', src: '/mascot/s15.webp', night: '/mascot/night/s15.webp', w: 396, h: 500, label: '方臉、黃衣服、紅耳朵的人', caption: '方臉的人', from: '/art/13.webp' },
	{ id: 's13', family: 'crayon', origin: 'kid', src: '/mascot/s13.webp', night: '/mascot/night/s13.webp', w: 511, h: 361, label: '手牽手的三個人', caption: '手牽手的三個人', from: '/art/03.webp' },
	{ id: 's14', family: 'glitter', origin: 'kid', src: '/mascot/s14.webp', night: '/mascot/night/s14.webp', w: 369, h: 368, label: '紫色的、牽著一條長線的人', caption: '拖著長線的人', from: '/art/06.webp' },
	{ id: 's04', family: 'whiteboard', origin: 'kid', src: '/mascot/s04.webp', night: '/mascot/night/s04.webp', w: 547, h: 556, label: '大耳朵、細手細腳的朋友', caption: '大耳朵朋友', from: '/art/04.webp' },
	{ id: 's07', family: 'penguin', origin: 'kid', src: '/mascot/s07.webp', night: '/mascot/night/s07.webp', w: 743, h: 292, label: '手牽手排成一排的企鵝', caption: '手牽手的企鵝', from: '/art/08.webp' },
	{ id: 's06', family: 'whiteboard', origin: 'kid', src: '/mascot/s06.webp', night: '/mascot/night/s06.webp', w: 549, h: 466, label: '坐在咖啡色窩裡的小寶寶', caption: '窩裡的小寶寶', from: '/art/04.webp' },
	{ id: 's05', family: 'whiteboard', origin: 'kid', src: '/mascot/s05.webp', night: '/mascot/night/s05.webp', w: 338, h: 316, label: '大耳朵的小朋友', caption: '大耳朵小朋友', from: '/art/04.webp' },
	{ id: 's08', family: 'critter', origin: 'kid', src: '/mascot/s08.webp', night: '/mascot/night/s08.webp', w: 310, h: 484, label: '頭上插著葉子的紫色朋友', caption: '葉子頭', from: '/art/02.webp' },
	{ id: 's09', family: 'critter', origin: 'kid', src: '/mascot/s09.webp', night: '/mascot/night/s09.webp', w: 316, h: 330, label: '翹著尾巴的紫色朋友', caption: '翹尾巴的朋友', from: '/art/02.webp' },
	{ id: 's10', family: 'glitter', origin: 'kid', src: '/mascot/s10.webp', night: '/mascot/night/s10.webp', w: 389, h: 365, label: '張開雙手笑著的紫色小人', caption: '張開手的笑臉', from: '/art/02.webp' },
	{ id: 's11', family: 'glitter', origin: 'kid', src: '/mascot/s11.webp', night: '/mascot/night/s11.webp', w: 307, h: 377, label: '舉著手的紫色小人', caption: '舉手的小人', from: '/art/02.webp' },
	{ id: 's16', family: 'crayon', origin: 'kid', src: '/mascot/s16.webp', night: '/mascot/night/s16.webp', w: 268, h: 353, label: '頭髮亂亂的小人', caption: '長腿的小人', from: '/art/13.webp' },
	{ id: 's17', family: 'garden', origin: 'kid', src: '/mascot/s17.webp', night: '/mascot/night/s17.webp', w: 355, h: 286, label: '黃色的太陽', caption: '太陽', from: '/art/13.webp' },
	{ id: 's19', family: 'penguin', origin: 'kid', src: '/mascot/s19.webp', night: '/mascot/night/s19.webp', w: 274, h: 302, label: '瞇眼笑、張開手的蛋形朋友', caption: '招手的蛋蛋', from: '/art/07.webp' },
	{ id: 's20', family: 'penguin', origin: 'kid', src: '/mascot/s20.webp', night: '/mascot/night/s20.webp', w: 332, h: 309, label: '哈哈笑的蛋形朋友', caption: '哈哈笑的蛋蛋', from: '/art/07.webp' },
	{ id: 's21', family: 'penguin', origin: 'kid', src: '/mascot/s21.webp', night: '/mascot/night/s21.webp', w: 272, h: 228, label: '圓滾滾笑咪咪的朋友', caption: '圓滾滾', from: '/art/07.webp' },
	{ id: 's22', family: 'critter', origin: 'kid', src: '/mascot/s22.webp', night: '/mascot/night/s22.webp', w: 354, h: 284, label: '有觸角和捲捲殼的蝸牛', caption: '捲捲蝸牛', from: '/art/07.webp' },
	{ id: 's23', family: 'penguin', origin: 'kid', src: '/mascot/s23.webp', night: '/mascot/night/s23.webp', w: 127, h: 234, label: '嘴角往下的豆子朋友', caption: '嘟嘴的豆豆', from: '/art/07.webp' },
	{ id: 's24', family: 'critter', origin: 'kid', src: '/mascot/s24.webp', night: '/mascot/night/s24.webp', w: 308, h: 276, label: '紅色、下面有很多毛的朋友', caption: '紅色毛毛', from: '/art/01.webp' },
	// 從整張不公開的畫裡只截角色（整幅不放 public/art）
	{ id: 's27', family: 'recent', origin: 'kid', src: '/mascot/s27.webp', night: '/mascot/night/s27.webp', w: 567, h: 400, label: '一隻眼睛很大、頭上一圈花邊的橘色臉', caption: '橘色大臉', fromHidden: true },
	{ id: 's29', family: 'bunny', origin: 'kid', src: '/mascot/s29.webp', night: '/mascot/night/s29.webp', w: 429, h: 345, label: '兩條長著兔耳朵的藍色小蛇', caption: '兔耳朵小蛇', fromHidden: true },
	{ id: 's28', family: 'penguin', origin: 'kid', src: '/mascot/s28.webp', night: '/mascot/night/s28.webp', w: 760, h: 235, label: '七隻企鵝手牽手排成一長排', caption: '七隻小企鵝', fromHidden: true },
	{ id: 's31', family: 'penguin', origin: 'kid', src: '/mascot/s31.webp', night: '/mascot/night/s31.webp', w: 437, h: 304, label: '藍色的雪人和旁邊笑著的小人', caption: '雪人和好朋友', fromHidden: true },
	{ id: 's25', family: 'garden', origin: 'kid', src: '/mascot/s25.webp', night: '/mascot/night/s25.webp', w: 344, h: 534, label: '紅花瓣、黃色花心裡有一隻黑色小鳥的花', caption: '小黑鳥的花', fromHidden: true },
	{ id: 's26', family: 'garden', origin: 'kid', src: '/mascot/s26.webp', night: '/mascot/night/s26.webp', w: 312, h: 498, label: '紅花瓣、黃色花心裡有一隻橘色小鳥的花', caption: '小橘鳥的花', fromHidden: true },
	{ id: 's30', family: 'garden', origin: 'kid', src: '/mascot/s30.webp', night: '/mascot/night/s30.webp', w: 276, h: 360, label: '長著一張臉的橘色花', caption: '有眼睛的花', fromHidden: true },
	// 三張不公開的畫裡截出來的 19 個（手寫板一張、彩色筆兩張）；只放角色不放整幅。有 part 的：src 是底層，part 是可以單獨動的那一層
	{ id: 'heart-castle', family: 'castle', origin: 'kid', src: '/mascot/heart-castle.webp', night: '/mascot/night/heart-castle.webp', w: 339, h: 760, label: '一座大大的愛心，裡面有窗戶和三個小人', caption: '愛心城堡', fromHidden: true },
	{ id: 'heart-hat', family: 'castle', origin: 'kid', src: '/mascot/heart-hat.webp', night: '/mascot/night/heart-hat.webp', w: 292, h: 479, label: '頭上頂著一顆愛心的小人', caption: '頂著愛心的人', fromHidden: true, part: { src: '/mascot/heart-hat-heart.webp', night: '/mascot/night/heart-hat-heart.webp' } },
	{ id: 'feather-hat', family: 'castle', origin: 'kid', src: '/mascot/feather-hat.webp', night: '/mascot/night/feather-hat.webp', w: 336, h: 479, label: '戴著羽毛帽、張開手的小人', caption: '戴羽毛帽的人', fromHidden: true },
	{ id: 'door-kid', family: 'castle', origin: 'kid', src: '/mascot/door-kid.webp', night: '/mascot/night/door-kid.webp', w: 395, h: 507, label: '愛心形狀的門和躲在門邊的小人', caption: '躲在門邊的小人', fromHidden: true, part: { src: '/mascot/door-kid-kid.webp', night: '/mascot/night/door-kid-kid.webp' } },
	{ id: 'big-hair', family: 'castle', origin: 'kid', src: '/mascot/big-hair.webp', night: '/mascot/night/big-hair.webp', w: 319, h: 535, label: '頭髮又大又蓬的小人', caption: '大蓬頭', fromHidden: true, part: { src: '/mascot/big-hair-hair.webp', night: '/mascot/night/big-hair-hair.webp', pivot: [36.3, 28.8] } },
	{ id: 'sunny-hair', family: 'castle', origin: 'kid', src: '/mascot/sunny-hair.webp', night: '/mascot/night/sunny-hair.webp', w: 322, h: 507, label: '頭髮像太陽光一樣往外翹的小人', caption: '頭髮像太陽的人', fromHidden: true, part: { src: '/mascot/sunny-hair-arm.webp', night: '/mascot/night/sunny-hair-arm.webp', pivot: [62.5, 58.3] } },
	{ id: 'top-knot', family: 'castle', origin: 'kid', src: '/mascot/top-knot.webp', night: '/mascot/night/top-knot.webp', w: 290, h: 479, label: '頭頂翹著一撮頭髮的小人', caption: '沖天辮', fromHidden: true },
	{ id: 'sleepy-glasses', family: 'castle', origin: 'kid', src: '/mascot/sleepy-glasses.webp', night: '/mascot/night/sleepy-glasses.webp', w: 343, h: 267, label: '瞇著眼睛的大眼鏡', caption: '愛睏的眼鏡', fromHidden: true, part: { src: '/mascot/sleepy-glasses-eyes.webp', night: '/mascot/night/sleepy-glasses-eyes.webp' } },
	{ id: 'two-hearts', family: 'castle', origin: 'kid', src: '/mascot/two-hearts.webp', night: '/mascot/night/two-hearts.webp', w: 344, h: 267, label: '塗滿顏色的兩顆愛心', caption: '兩顆愛心', fromHidden: true, part: { src: '/mascot/two-hearts-right.webp', night: '/mascot/night/two-hearts-right.webp' } },
	{ id: 'fuzzy-triangle', family: 'shape', origin: 'kid', src: '/mascot/fuzzy-triangle.webp', night: '/mascot/night/fuzzy-triangle.webp', w: 430, h: 535, label: '有綠色毛邊的三角形臉', caption: '毛邊三角形', fromHidden: true },
	{ id: 'smiling-triangle', family: 'shape', origin: 'kid', src: '/mascot/smiling-triangle.webp', night: '/mascot/night/smiling-triangle.webp', w: 358, h: 479, label: '歪著嘴笑的三角形臉', caption: '歪嘴笑的三角形', fromHidden: true },
	{ id: 'big-blue-triangle', family: 'shape', origin: 'kid', src: '/mascot/big-blue-triangle.webp', night: '/mascot/night/big-blue-triangle.webp', w: 323, h: 535, label: '藍色的大三角形，裡面有一張臉', caption: '挑眉毛的藍三角', fromHidden: true },
	{ id: 'tiny-blue-triangle', family: 'shape', origin: 'kid', src: '/mascot/tiny-blue-triangle.webp', night: '/mascot/night/tiny-blue-triangle.webp', w: 268, h: 281, label: '藍色的小三角形', caption: '藍色小帳篷', fromHidden: true },
	{ id: 'little-box', family: 'shape', origin: 'kid', src: '/mascot/little-box.webp', night: '/mascot/night/little-box.webp', w: 227, h: 267, label: '翹著頭髮的橘色小方塊', caption: '翹頭髮的小方塊', fromHidden: true },
	{ id: 'orange-loops', family: 'shape', origin: 'kid', src: '/mascot/orange-loops.webp', night: '/mascot/night/orange-loops.webp', w: 339, h: 338, label: '橘色的一圈又一圈', caption: '一圈又一圈', fromHidden: true },
	{ id: 'yellow-robot', family: 'shape', origin: 'kid', src: '/mascot/yellow-robot.webp', night: '/mascot/night/yellow-robot.webp', w: 324, h: 422, label: '頂著箱子的黃色小機器人', caption: '黃色小機器人', fromHidden: true, part: { src: '/mascot/yellow-robot-box.webp', night: '/mascot/night/yellow-robot-box.webp' } },
	{ id: 'pink-robot', family: 'shape', origin: 'kid', src: '/mascot/pink-robot.webp', night: '/mascot/night/pink-robot.webp', w: 322, h: 422, label: '粉紅色的小機器人', caption: '粉紅小機器人', fromHidden: true },
	{ id: 'fluffy-horse', family: 'critter', origin: 'kid', src: '/mascot/fluffy-horse.webp', night: '/mascot/night/fluffy-horse.webp', w: 451, h: 366, label: '毛很多、有尾巴的小馬', caption: '毛茸茸的小馬', fromHidden: true, part: { src: '/mascot/fluffy-horse-tail.webp', night: '/mascot/night/fluffy-horse-tail.webp', pivot: [57.2, 37] } },
	{ id: 'rocket-fish', family: 'critter', origin: 'kid', src: '/mascot/rocket-fish.webp', night: '/mascot/night/rocket-fish.webp', w: 524, h: 169, label: '長長的橘色火箭魚', caption: '橘色火箭魚', fromHidden: true },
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
	/** 其他作品（角色頁「她的一張畫」的輪播、角色圖說的出處都讀這裡；首頁不放）：畫紙照片（裁到只剩紙、去中繼資料），放在 public/art/。只放她畫的、沒有人臉與手、沒有看得出的名字 */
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
	{ id: 'crayon', title: '蠟筆家族', blurb: '用蠟筆畫的，手腳是圈圈。後來用彩色筆畫的幾位，也有一頭黑黑的頭髮。', ids: ['pink', 'orange', 'green', 'b1', 's13', 's16'] },
	{ id: 'glitter', title: '亮粉家族', blurb: '用亮粉筆畫的，一筆一個顏色。紫色的三位是用彩色筆畫的。', ids: ['wave', 'm1', 'm2', 'm3', 'm4', 'm5', 's14', 's10', 's11'] },
	{ id: 'whiteboard', title: '白板上的朋友', blurb: '在白板上畫的。大耳朵的一家畫在紙上，也是黑黑的線。', ids: ['w1', 'w2', 'w3', 'w5', 's04', 's05', 's06'] },
	{ id: 'bunny', title: '兔子們', blurb: '素描本上的三隻兔子，還有兩條長著兔耳朵的小蛇。', ids: ['r1', 'r2', 'r3', 's29'] },
	{ id: 'recent', title: '新來的朋友', blurb: '最近畫的，大多用彩色筆，有一位畫在手寫板上。', ids: ['k1', 'k3', 'k4', 's15', 's03', 's27'] },
	{ id: 'penguin', title: '企鵝和雪人', blurb: '從新畫裡走出來的一群。', ids: ['s18', 's31', 's07', 's28', 's19', 's20', 's21', 's23'] },
	{ id: 'critter', title: '小動物們', blurb: '烏龜、蝸牛，還有叫不出名字的。', ids: ['s01', 's02', 's08', 's09', 's22', 's24', 'fluffy-horse', 'rocket-fish'] },
	{ id: 'garden', title: '花和天空', blurb: '花裡住著小鳥，旁邊有彩虹和太陽。', ids: ['s25', 's26', 's30', 's12', 's17'] },
	{ id: 'castle', title: '愛心城堡', blurb: '在手寫板上畫的：一座愛心城堡，還有旁邊的一群。', ids: ['heart-castle', 'heart-hat', 'feather-hat', 'door-kid', 'big-hair', 'sunny-hair', 'top-knot', 'sleepy-glasses', 'two-hearts'] },
	{ id: 'shape', title: '三角形和機器人', blurb: '彩色筆畫的三角形，還有幾個小機器人。', ids: ['fuzzy-triangle', 'smiling-triangle', 'big-blue-triangle', 'tiny-blue-triangle', 'little-box', 'orange-loops', 'yellow-robot', 'pink-robot'] },
	{ id: 'scene', title: '她的一張畫', blurb: '整張畫原樣放在這裡，一張一張翻著看。', scene: true },
];
/** 角色頁每個角色固定一類動作，照樣子分（花會搖、窩裡的寶寶呼吸、走得動的走動…）；同一區裡相鄰兩位不一樣。別頁的角色照各自的 anim */
export const GALLERY_MOVES: Record<string, Move> = {
	pink: 'mv-sway', orange: 'mv-jump', green: 'mv-peek', b1: 'mv-breathe', s13: 'mv-walk', s16: 'mv-jump',
	wave: 'mv-sway', m1: 'mv-jump', m2: 'mv-blink', m3: 'mv-peek', m4: 'mv-walk', m5: 'mv-blink', s14: 'mv-float', s10: 'mv-spin', s11: 'mv-jump',
	w1: 'mv-peek', w2: 'mv-sway', w3: 'mv-walk', w5: 'mv-jump', s04: 'mv-blink', s05: 'mv-spin', s06: 'mv-breathe',
	r1: 'mv-blink', r2: 'mv-breathe', r3: 'mv-jump', s29: 'mv-peek',
	k1: 'mv-breathe', k3: 'mv-peek', k4: 'mv-blink', s15: 'mv-jump', s03: 'mv-walk', s27: 'mv-float',
	s18: 'mv-breathe', s31: 'mv-jump', s07: 'mv-walk', s28: 'mv-float', s19: 'mv-sway', s20: 'mv-jump', s21: 'mv-spin', s23: 'mv-peek',
	s01: 'mv-walk', s02: 'mv-breathe', s08: 'mv-sway', s09: 'mv-jump', s22: 'mv-walk', s24: 'mv-blink',
	s25: 'mv-sway', s26: 'mv-peek', s30: 'mv-sway', s12: 'mv-float', s17: 'mv-breathe',
	'heart-castle': 'mv-grow', 'heart-hat': 'mv-heartup', 'feather-hat': 'mv-bow', 'door-kid': 'mv-door', 'big-hair': 'mv-toss', 'sunny-hair': 'mv-wave', 'top-knot': 'mv-handstand', 'sleepy-glasses': 'mv-look', 'two-hearts': 'mv-beat',
	'fuzzy-triangle': 'mv-puff', 'smiling-triangle': 'mv-flip', 'big-blue-triangle': 'mv-jump', 'tiny-blue-triangle': 'mv-spin', 'little-box': 'mv-tumble', 'orange-loops': 'mv-roll', 'yellow-robot': 'mv-lift', 'pink-robot': 'mv-march',
	'fluffy-horse': 'mv-trot', 'rocket-fish': 'mv-zoom',
};
/** 頁尾小字：不是她畫的那兩位，旁邊放小圖（明顯比上面的原作小） */
export const GALLERY_NOTE = { text: 'Q 版的珍珠和酪梨不是她畫的，是照她的畫法另外畫的。', ids: ['p1', 'a1'], h: 52 };
/** 單一角色顯示高度上限（px）：桌機、手機 */
export const GALLERY_MAX_H = { desktop: 220, phone: 150 };
/** 一區的縮放倍率：區內最高的那位剛好到上限，其他同一倍率（保留她畫的大小差） */
export const sectionScale = (ids: string[], maxH: number): number => maxH / Math.max(...ids.map((id) => getMascot(id).h));
