// The sheet switcher (CardSheetSwitch.jsx, card-diagram-impl.md#the-sheet-switcher): a workbook as a list of its
// sheets, beside a figure that stands for one of them, as the tabs of a spreadsheet let a reader go from sheet to
// sheet. The sheet card (CardSheet.jsx) draws one sheet with the tabs of its workbook under it; this card is the
// workbook itself: its file, then its sheets one under another in their order, the one shown marked, each opening
// what stands for it. It knows nothing of what the workbook is.
//
//   fileName       the words of its bar (the workbook's file), as the sheet card's window shows them
//   title?         what the workbook is, above the bar (a basic design, a sample of a file)
//   sheetList      [{ name, link?, note? }]: its sheets in their order
//                  link: what a click on it opens, as a link of a card part (data-switch-link): a scene of the canvas,
//                    or what the host of the canvas answers (a figure of its own: config.linkOpen)
//                  note: why a sheet opens nothing (none of the canvas stands for it: it is only in the file), said
//                    where it is greyed (its tooltip); a sheet without a link greyed whatever, its note or a default
//   sheetActive?   the sheet the scene it stands in is (white, the accent's bar at its left, bold)
//   accent?        the color of the sheet shown (#217346, the sheet card's)
//
// As wide as its longest name, at least CARD_SHEET_SWITCH_WIDTH_MIN; cardSheetSwitchSizeEstimate says about how large it
// is for whoever places it without drawing it, with the measures of its CSS (CardSheetSwitch.css).
export const CARD_SHEET_SWITCH_WIDTH_MIN = 200;
export const CARD_SHEET_SWITCH_TITLE_HEIGHT = 26;
export const CARD_SHEET_SWITCH_BAR_HEIGHT = 32;
export const CARD_SHEET_SWITCH_ROW_HEIGHT = 26;
export const CARD_SHEET_SWITCH_PAD = 6;
export const CARD_SHEET_SWITCH_NOTE_DEFAULT = 'Only in the file: nothing on this canvas stands for this sheet';

export function cardSheetSwitchNormalize(data) {
	if (typeof data.fileName !== 'string' || !data.fileName) throw new Error('A sheet switcher needs fileName (the workbook\'s file).');
	if (!Array.isArray(data.sheetList) || !data.sheetList.length) throw new Error('A sheet switcher needs sheetList, its sheets in their order.');
	data.sheetList.forEach((sheet, index) => {
		if (!sheet || typeof sheet !== 'object' || typeof sheet.name !== 'string' || !sheet.name) throw new Error(`A sheet of a sheet switcher is { name, link?, note? }: sheet ${index + 1}.`);
		if (sheet.link !== undefined && typeof sheet.link !== 'string') throw new Error(`The link of a sheet is words: sheet ${index + 1}.`);
	});
	if (data.sheetActive !== undefined && !data.sheetList.some((sheet) => sheet.name === data.sheetActive)) throw new Error(`The sheet shown is one of its sheetList: ${data.sheetActive}.`);
	return data;
}

// about the width of words at the card's size (0.72rem): a full-width letter 11.5 px, another 6.4
function textWidth(words) {
	let width = 0;
	for (const letter of String(words ?? '')) width += letter.charCodeAt(0) >= 0x2000 ? 11.5 : 6.4;
	return width;
}

export function cardSheetSwitchSizeEstimate(data) {
	const sheetList = data.sheetList ?? [];
	const widest = Math.max(textWidth(data.fileName) + 18 + 6 + 24, ...sheetList.map((sheet) => textWidth(sheet.name) + 32), data.title ? textWidth(data.title) * 1.1 + 16 : 0);
	const width = Math.max(CARD_SHEET_SWITCH_WIDTH_MIN, Math.ceil(widest) + 2);
	const height = (data.title ? CARD_SHEET_SWITCH_TITLE_HEIGHT : 0) + CARD_SHEET_SWITCH_BAR_HEIGHT + sheetList.length * CARD_SHEET_SWITCH_ROW_HEIGHT + 2 * CARD_SHEET_SWITCH_PAD + 2;
	return { width, height };
}

export function cardSheetSwitchSearchMatch(node, helper) {
	const data = node.data ?? {};
	const wordList = [data.title, data.fileName, ...(data.sheetList ?? []).map((sheet) => sheet?.name)];
	return wordList.some((words) => words !== undefined && words !== null && helper.test(String(words))) ? { partList: [], childList: [], isWhole: true } : null;
}
