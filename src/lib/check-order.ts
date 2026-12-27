// 檢查「換順序」的設定：每一塊都要在、只能出現一次、不能有不認得的名字。
// 不合就丟錯，建置會停下來（少一塊時連結會靜靜落空，不能等上線才發現）。訊息寫給不寫程式的人看。
export const checkOrder = <T extends string>(setting: string, what: string, names: Record<T, string>, order: readonly T[]): readonly T[] => {
	const known = Object.keys(names) as T[];
	const list = order as readonly string[];
	const problems = [
		...known.filter((k) => !list.includes(k)).map((k) => `少了「${names[k]}」：請把 '${k}' 加回去。`),
		...[...new Set(list)].filter((k) => !(known as string[]).includes(k)).map((k) => `多了不認得的名字 '${k}'：請刪掉，或改成下面列的名字。`),
		...known.filter((k) => list.filter((x) => x === k).length > 1).map((k) => `「${names[k]}」重複了：'${k}' 只能寫一次，請刪掉多的。`),
	];
	if (problems.length)
		throw new Error(
			[
				`${what}的順序設定有問題，網站先不產生。`,
				`要改的地方：src/data/layout.ts 裡的 ${setting} 那一行。`,
				...problems.map((p) => `・${p}`),
				`可以用的名字（每個都要有、各寫一次，前後順序隨你排）：${known.map((k) => `'${k}'＝${names[k]}`).join('、')}`,
			].join('\n'),
		);
	return order;
};
