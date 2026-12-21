// 吉祥物資料（唯一來源）：每個角色一筆。加新角色＝把圖放進 public/mascot/、在 MASCOTS 加一筆，不必改元件。
// 圖是家裡的小朋友畫的，只做「取下來、擺好」，不改筆跡。
// 欄位：
//   id        唯一識別；<Mascot character="id"> 用它挑角色
//   family    家族（目前兩種：crayon 蠟筆家、glitter 亮粉家）
//   src/w/h   圖檔路徑與圖檔本身的像素寬高（要與實際檔案相符，tests/mascot-data.test.mjs 會核對）
//   label     替代文字／按鈕朗讀文字：描述外觀，不寫人名
//   kind      在首頁那張畫裡的行為（只有有 scenePos 的角色用得到）：fig 可點、點了跳一下（預設）；still 不互動；bal 氣球，有人被點時晃
//   person    kind=fig 且是人：放著不動時的隨機扭一下只會選到 person
//   scenePos  在首頁那張畫裡的位置（百分比，相對整張畫）；沒有就不在首頁那張畫裡。陣列順序＝由下往上疊的順序
export type Family = 'crayon' | 'glitter';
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
	kind?: LayerKind;
	person?: boolean;
	scenePos?: ScenePos;
}

export const FAMILIES: readonly Family[] = ['crayon', 'glitter'];
/** 沒指定角色時用的預設角色（揮手的人） */
export const DEFAULT_CHARACTER = 'wave';

/** 首頁那張畫本身的資料：整張畫寬／高與圖說（角色擺在哪由各角色的 scenePos 決定） */
export const HOME_SCENE = { aspect: 1.3326, caption: '圖：家裡的小畫家' };

export const MASCOTS: Mascot[] = [
	// 蠟筆家：首頁那張整張畫
	{ id: 'cloud', family: 'crayon', src: '/mascot/cloud.webp', w: 1082, h: 211, label: '雲', kind: 'still', scenePos: { left: 0, top: 2.69, width: 100 } },
	{ id: 'balloonL', family: 'crayon', src: '/mascot/balloonL.webp', w: 130, h: 499, label: '左邊的氣球', kind: 'bal', scenePos: { left: 6.02, top: 24.68, width: 12 } },
	{ id: 'balloonR', family: 'crayon', src: '/mascot/balloonR.webp', w: 84, h: 565, label: '右邊的氣球', kind: 'bal', scenePos: { left: 91.03, top: 12.67, width: 7.76 } },
	{ id: 'grass', family: 'crayon', src: '/mascot/grass.webp', w: 1028, h: 181, label: '草地', kind: 'still', scenePos: { left: 0, top: 77.65, width: 95.03 } },
	{ id: 'house', family: 'crayon', src: '/mascot/house.webp', w: 119, h: 224, label: '小房子', kind: 'fig', scenePos: { left: 76.28, top: 53.34, width: 11.02 } },
	{ id: 'orange', family: 'crayon', src: '/mascot/orange.webp', w: 238, h: 341, label: '橘色的人', kind: 'fig', person: true, scenePos: { left: 18.01, top: 45.32, width: 22.01 } },
	{ id: 'pink', family: 'crayon', src: '/mascot/pink.webp', w: 192, h: 317, label: '粉紅色的人', kind: 'fig', person: true, scenePos: { left: 38.28, top: 42.01, width: 17.74 } },
	{ id: 'green', family: 'crayon', src: '/mascot/green.webp', w: 292, h: 346, label: '綠色的人', kind: 'fig', person: true, scenePos: { left: 51.28, top: 39.99, width: 27.02 } },
	// 亮粉家：小尺寸用（頁首、補充框、文章結尾），第二張畫樓上揮手的人
	{ id: 'wave', family: 'glitter', src: '/mascot/homefig.webp', w: 180, h: 211, label: '揮手的人' },
];

export const getMascot = (id: string): Mascot => MASCOTS.find((m) => m.id === id) ?? MASCOTS.find((m) => m.id === DEFAULT_CHARACTER)!;
/** 首頁那張畫的各層：資料裡有 scenePos 的角色，照陣列順序 */
export const sceneLayers = (): (Mascot & { scenePos: ScenePos })[] => MASCOTS.filter((m): m is Mascot & { scenePos: ScenePos } => !!m.scenePos);
