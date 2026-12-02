import { assetFilePendingAdd } from '../../../../main/frontend/src/lib/doc-asset-file.js';
import { CARD_COMP_WIDTH } from './CardCompData.js';

// Files pasted or dropped where the canvas of a diagram is empty (card-diagram-impl.md#files-on-the-canvas):
// each becomes a card holding a component of the page that holds files (expose.fileTake of the
// components a card may hold: CardCompEntry.js), its data naming the files by the paths the page
// keeps them under until Save (asset-pending:…, main/frontend/src/lib/doc-asset-file.js). Save writes
// them as items of the asset service layer, managed by the item of the card (cardAssetSaveApply).
//
// Which component, decided by what the components say alone (the framework knows none of them):
//   one file          a component holding one file (isMany false) of its type, the most specific
//                     type first (image/png, then image/*, then any type); else one holding many
//   several files     one component holding many taking every one of them (all images: a grid of
//                     images before a grid of any files); else a card per file, each as one file
// A file no component takes is left out, and said.

// how closely a list of types takes a type: 3 the type itself, 2 its family (image/*), 1 any type
// (an empty list, */*), 0 not at all
export function fileTypeScoreOf(typeList = [], type = '') {
	if (!typeList.length) return 1;
	const typeText = String(type ?? '').toLowerCase();
	let score = 0;
	for (const pattern of typeList) {
		const patternText = String(pattern).toLowerCase();
		if (patternText === typeText) score = Math.max(score, 3);
		else if (patternText === '*/*' || patternText === '*') score = Math.max(score, 1);
		else if (patternText.endsWith('/*') && typeText.startsWith(patternText.slice(0, -1))) score = Math.max(score, 2);
	}
	return score;
}

// the entry taking every file of a list best, among those holding many or one (isMany): the
// highest of the lowest scores, the first of the list on a tie; null when none takes them all
function entryBestOf(entryList, fileList, isMany) {
	let best = null;
	let scoreBest = 0;
	for (const entry of entryList) {
		if (!entry.fileTake || entry.isAssetOnly || entry.objectPick || Boolean(entry.fileTake.isMany) !== isMany) continue;
		const score = Math.min(...fileList.map((file) => fileTypeScoreOf(entry.fileTake.typeList, file.type)));
		if (score > scoreBest) { best = entry; scoreBest = score; }
	}
	return best;
}

// what files become: { cardList: [{ entry, fileList }], refusedList: [file] }
// entryList: of cardCompEntryListBuild; fileList: [{ type, name, … }] (File objects or alike)
export function cardCompFilePlanOf(entryList = [], fileList = []) {
	const cardList = [];
	const refusedList = [];
	if (fileList.length > 1) {
		const many = entryBestOf(entryList, fileList, true);
		if (many) return { cardList: [{ entry: many, fileList: [...fileList] }], refusedList };
	}
	for (const file of fileList) {
		const entry = entryBestOf(entryList, [file], false) ?? entryBestOf(entryList, [file], true);
		if (entry) cardList.push({ entry, fileList: [file] });
		else refusedList.push(file);
	}
	return { cardList, refusedList };
}

// why files cannot become cards here now ('' when they can): a diagram whose structure is given,
// one whose host keeps no items for it, one about to be saved into its document
export function cardCompFileTakeReasonOf(store) {
	if (!store || store.kind !== 'diagram') return 'Files become cards on the canvas of a diagram.';
	if (store.isStructureFixed) return 'The structure of this diagram is given here: no card is added.';
	if (!store.assetHome?.isAvailable) return `Files are kept as asset items of the diagram, and it keeps none here: ${store.assetHome?.reason || 'its host keeps no items.'}`;
	if (store.saveTarget === 'inline') return 'Files are kept as asset items of the diagram, and it is to be saved into its document: save it to its asset item first.';
	return '';
}

// the cards made of files, placed from a point of the canvas rightwards (one step each, selected the
// last): -> { code, message, nodeIdList }. The files are kept by the page until Save writes them
export function cardCompFileTakeApply({ store, entryList, fileList, position }) {
	const reason = cardCompFileTakeReasonOf(store);
	if (reason) return { code: -1, message: reason, nodeIdList: [] };
	const { cardList, refusedList } = cardCompFilePlanOf(entryList, fileList);
	const refusedText = refusedList.length ? `Nothing here holds ${refusedList.map((file) => file.name || file.type || 'a file').join(', ')}.` : '';
	if (!cardList.length) return { code: -1, message: refusedText || 'No file was given.', nodeIdList: [] };
	const nodeIdList = [];
	let x = position.x;
	for (const { entry, fileList: fileListCard } of cardList) {
		const pendingList = fileListCard.map((file) => assetFilePendingAdd(file, file.name));
		const source = entry.fileTake.sourceOf(pendingList);
		const nodeId = store.nodeCompAdd({ ...entry, source: { lang: source.lang ?? 'yaml', raw: String(source.raw ?? ''), props: source.props ?? {} } }, { x, y: position.y });
		if (nodeId) nodeIdList.push(nodeId);
		x += (entry.sizeDefault?.width ?? CARD_COMP_WIDTH) + 24;
	}
	return { code: 0, message: refusedText, nodeIdList };
}

// whether something dragged carries files (the types say so before the drop)
export function transferHasFiles(dataTransfer) {
	return Array.from(dataTransfer?.types ?? []).includes('Files');
}

// the files of a clipboard or of a drop
export function transferFileListGet(dataTransfer) {
	const itemList = Array.from(dataTransfer?.items ?? []);
	if (!itemList.length) return Array.from(dataTransfer?.files ?? []);
	return itemList.filter((item) => item.kind === 'file').map((item) => item.getAsFile?.()).filter(Boolean);
}

// whether a place of the canvas under the pointer is empty: the pane itself, no card, line or control
export function canvasPlaceIsEmpty(element) {
	return Boolean(element?.classList?.contains('react-flow__pane'));
}
