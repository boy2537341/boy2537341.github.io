import { checkOrder } from '../lib/check-order.ts';

// 首頁由上到下的區塊（主視覺固定在最上面）。要換順序只改 HOME_ORDER 這一行。
// 五塊都要在、各寫一次；少一塊、寫錯名字或重複，產生網站時會停下來並說明哪裡要改。
// 例：把畫放在最上面＝['art', 'posts', 'works', 'about', 'ironman']。招呼小人會自己跟著換位置，見下面的 HOST_IN_HERO。
export type HomeBlock = 'posts' | 'works' | 'art' | 'about' | 'ironman';
export const HOME_ORDER: readonly HomeBlock[] = ['posts', 'works', 'art', 'about', 'ironman'];
export const HOME_BLOCK_NAMES: Record<HomeBlock, string> = { posts: '文章', works: '成品', art: '畫', about: '關於我', ironman: '鐵人賽' };
checkOrder('HOME_ORDER', '首頁區塊', HOME_BLOCK_NAMES, HOME_ORDER);
/** 首頁放幾篇文章、幾件成品，其餘用「看全部」帶過去 */
export const HOME_POSTS = 2;
export const HOME_WORKS = 2;
/** 招呼小人（她的 Q 版）站哪裡：畫排第一時站在畫那一區，其他時候搬到主視覺。全頁只有一個，跟著 HOME_ORDER 算，不用另外設 */
export const HOST_IN_HERO: boolean = HOME_ORDER[0] !== 'art';

/** 文章頁標題左邊要不要放那張小圖 */
export const SHOW_POST_HEAD_ICON: boolean = true;

// 成品頁由上到下的兩區。兩區都要在、各寫一次（同上，寫錯會停下來）
export type WorksBlock = 'interactive' | 'characters';
export const WORKS_ORDER: readonly WorksBlock[] = ['interactive', 'characters'];
export const WORKS_BLOCK_NAMES: Record<WorksBlock, string> = { interactive: '互動頁', characters: '小畫家的角色' };
checkOrder('WORKS_ORDER', '成品頁兩區', WORKS_BLOCK_NAMES, WORKS_ORDER);
