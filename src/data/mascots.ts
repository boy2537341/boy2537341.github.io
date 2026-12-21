// 吉祥物資料：角色＝一組圖檔＋位置資料。加新角色（例如珍珠、酪梨）只要把圖放進 public/mascot/、在這裡加一筆。
// 圖是站長女兒畫的，只做「取下來、擺好」，不改筆跡；位置是百分比（相對整張畫），width/height 是圖檔本身的像素。
// kind：still 不互動；fig 可點、點了跳一下（person 另外會被「放著不動時的隨機扭一下」選到）；bal 氣球，有人被點時晃。

export type LayerKind = 'still' | 'fig' | 'bal';
export interface Layer {
	id: string;
	src: string;
	w: number;
	h: number;
	left: number;
	top: number;
	width: number;
	kind: LayerKind;
	person?: boolean;
	/** 按鈕的朗讀文字（kind=fig 必填）；描述外觀，不寫人名 */
	label?: string;
}
export interface Scene {
	id: string;
	/** 整張畫寬／高 */
	aspect: number;
	/** 圖說 */
	caption: string;
	layers: Layer[];
}
export interface Single {
	id: string;
	src: string;
	w: number;
	h: number;
	label: string;
}

/** 首頁整張畫（第一張：蠟筆） */
export const FAMILY: Scene = {
	id: 'family',
	aspect: 1.3326,
	caption: '圖：家裡的小畫家',
	layers: [
		{ id: 'cloud', src: '/mascot/cloud.webp', w: 1082, h: 211, left: 0, top: 2.69, width: 100, kind: 'still' },
		{ id: 'balloonL', src: '/mascot/balloonL.webp', w: 130, h: 499, left: 6.02, top: 24.68, width: 12, kind: 'bal' },
		{ id: 'balloonR', src: '/mascot/balloonR.webp', w: 84, h: 565, left: 91.03, top: 12.67, width: 7.76, kind: 'bal' },
		{ id: 'grass', src: '/mascot/grass.webp', w: 1028, h: 181, left: 0, top: 77.65, width: 95.03, kind: 'still' },
		{ id: 'house', src: '/mascot/house.webp', w: 119, h: 224, left: 76.28, top: 53.34, width: 11.02, kind: 'fig', label: '小房子' },
		{ id: 'orange', src: '/mascot/orange.webp', w: 238, h: 341, left: 18.01, top: 45.32, width: 22.01, kind: 'fig', person: true, label: '橘色的人' },
		{ id: 'pink', src: '/mascot/pink.webp', w: 192, h: 317, left: 38.28, top: 42.01, width: 17.74, kind: 'fig', person: true, label: '粉紅色的人' },
		{ id: 'green', src: '/mascot/green.webp', w: 292, h: 346, left: 51.28, top: 39.99, width: 27.02, kind: 'fig', person: true, label: '綠色的人' },
	],
};

/** 小尺寸用的單一角色（第二張：綠色亮粉筆，樓上揮手的人）。之後的珍珠、酪梨加在這張表。 */
export const SINGLES: Record<string, Single> = {
	wave: { id: 'wave', src: '/mascot/homefig.webp', w: 180, h: 211, label: '揮手的人' },
};
export const DEFAULT_SINGLE = 'wave';
