// 換順序的設定（src/data/layout.ts）：剛好每塊一次才放行；少、多、重複都要丟錯，訊息說得出是哪一塊、改哪個檔。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkOrder } from '../src/lib/check-order.ts';
import { HOME_BLOCK_NAMES, HOME_ORDER, WORKS_BLOCK_NAMES, WORKS_ORDER } from '../src/data/layout.ts';

const home = (order) => checkOrder('HOME_ORDER', '首頁區塊', HOME_BLOCK_NAMES, order);
const works = (order) => checkOrder('WORKS_ORDER', '成品頁兩區', WORKS_BLOCK_NAMES, order);
// 丟出的訊息：每次都要有檔名與設定名，再加上指定的字
const says = (fn, setting, ...words) =>
	assert.throws(fn, (e) => {
		for (const w of ['src/data/layout.ts', setting, ...words]) assert.ok(e.message.includes(w), `訊息少了「${w}」：\n${e.message}`);
		return true;
	});

test('合法的排列都放行，內容原樣回傳', () => {
	for (const o of [HOME_ORDER, ['art', 'posts', 'works', 'about', 'ironman'], ['about', 'ironman', 'art', 'works', 'posts'], ['ironman', 'works', 'about', 'art', 'posts']]) assert.deepEqual(home(o), o);
	for (const o of [WORKS_ORDER, ['characters', 'interactive'], ['interactive', 'characters']]) assert.deepEqual(works(o), o);
});

test('少一塊：說少了哪一塊', () => {
	says(() => home(['posts', 'works', 'art', 'ironman']), 'HOME_ORDER', '少了「關於我」', "'about'");
	says(() => works(['interactive']), 'WORKS_ORDER', '少了「小畫家的角色」', "'characters'");
	says(() => home([]), 'HOME_ORDER', '少了「文章」', '少了「鐵人賽」');
});

test('多一塊不認得的名字：說是哪個名字', () => {
	says(() => home([...HOME_ORDER, 'contact']), 'HOME_ORDER', "不認得的名字 'contact'");
	says(() => works([...WORKS_ORDER, 'art']), 'WORKS_ORDER', "不認得的名字 'art'");
	// 打錯字＝多一個不認得的，也少一塊，兩件都要說
	says(() => home(['posts', 'works', 'art', 'abuot', 'ironman']), 'HOME_ORDER', "不認得的名字 'abuot'", '少了「關於我」');
});

test('重複：說哪一塊重複', () => {
	says(() => home([...HOME_ORDER, 'art']), 'HOME_ORDER', '「畫」重複了');
	says(() => works(['characters', 'interactive', 'characters']), 'WORKS_ORDER', '「小畫家的角色」重複了');
});

test('設定檔載入時就檢查（建置會停），不是只有這支測試在擋', () => {
	const src = readFileSync('src/data/layout.ts', 'utf8');
	for (const s of ['HOME', 'WORKS']) assert.match(src, new RegExp(`^checkOrder\\('${s}_ORDER', .*, ${s}_ORDER\\);$`, 'm'));
});
