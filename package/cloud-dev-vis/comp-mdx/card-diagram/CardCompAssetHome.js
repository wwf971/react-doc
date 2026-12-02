import { parseDocument, isMap, isSeq } from 'yaml';
import { ASSET_REF_LANG, ASSET_STORE_ID_LOCAL, assetRefLangIs, assetRefParse, assetRefTextBuild } from '../../../../main/frontend/src/lib/doc-asset-ref.js';
import { ASSET_FILE_MANAGER_ROLE, ASSET_FILE_PENDING_PREFIX, assetFileBase64Of, assetFileDependencyListOf, assetFileExtOf, assetFilePendingGet, assetFilePendingPathListOf, assetFileRefBuild, assetFileRefReplace } from '../../../../main/frontend/src/lib/doc-asset-file.js';
import { CARD_COMP_TYPE } from './CardCompData.js';

// The data of the cards of a diagram in asset items (card-diagram-impl.md#cards-in-asset-items).
//
// A diagram kept in an asset item fully manages the items of its cards: each names it as its manager
// (the asset layer's relation, doc_page_impl_asset.md#managed-items), which alone decides it:
//
//   item.yaml of a card's data       manager: { ref: asset:local/w6abc, role: card }
//
// An item a card names that the diagram does not manage is a **link**: the card shows it, and keeps a
// copy of it (cache) to draw when the item can no longer be read. By convention the managed items lie
// in the diagram's folder, beside it; where an item lies decides nothing:
//
//   .doc-page/asset/
//   └── card-diagram-w6abc/            the folder of the diagram (assetManage.folderPrefix + its item id)
//       ├── w6abc--support case/       the diagram itself
//       ├── w6x01/                     the data of a card (manager: the diagram)
//       └── w6x02/
//
// What the diagram says (its text, top level): cardData: asset (the default) | inline, where the data of
// a new card goes. A diagram written in its document holds its cards inline whatever it says, and says so.
//
// While the diagram is edited, a card holds what is to be written into an item on Save under a key of
// the editor alone (assetPending), so the history, Cancel and undo take it like any change:
//   assetPending: create            an inline card whose data becomes an item of the diagram's folder
//   assetPending: { lang, raw }     the changed data of the item a managed card names
// Save writes the items first (cardAssetSaveApply), then the diagram without the key.
//
// Files a card's component was given (an image pasted, files dropped: the card answered its
// fileCreateRequest, CardComp.jsx; or files on the empty canvas, CardCompFileTake.js) are named in its
// data by a path the page holds them under (asset-pending:…, main/frontend/src/lib/doc-asset-file.js).
// Save writes each as an item of its own, its bytes, managed by the item of the card's data in the
// role file (an inline card: by the diagram), and the data names it asset:local/{itemId} from then on:
//
//   card-diagram-w6abc/
//   ├── w6abc--support case/       the diagram
//   ├── w6x01/                     the data of an Image card (manager: the diagram, role card)
//   └── w6x02/                     the image it shows, its bytes (manager: w6x01, role file)
//
// The host says where the items are (the home), the same contract for every host (a doc page:
// diagramAssetHomeOfPage below; the zatelier drawboard its own):
//   isAvailable, reason              whether the cards of this diagram can have items of its folder, why not
//   itemIdOwn                        the item of the diagram ('' when none)
//   isManaged(itemId)                the item names the diagram as its manager
//   itemCreate({ comp, lang, text, saveMode }) -> Promise<{ code, message, itemId }>
//                                    an item the diagram manages, put in its folder (the folder made,
//                                    the diagram moved into it, when it is not there yet)
//   itemWrite({ itemId, lang, text }) -> Promise<{ code, message }>
//   textGet(reference) -> { status: 'loading' | 'done' | 'error', lang, text, versionId, message }
// and for the files of the cards (fileList: [{ path, file, name, type, size }], the pending files the
// text names): itemCreate and itemWrite take fileList too, write each file as an item managed by the
// item written, and write the text with their references (asset:local/{itemId}) and their dependencies;
//   fileCreate({ file, name, type }) -> Promise<{ code, message, itemId }>
//                                    a file of an inline card: an item the diagram manages (role file)

export const CARD_ASSET_PENDING_KEY = 'assetPending';
export const CARD_ASSET_PENDING_CREATE = 'create';
export const CARD_ASSET_CACHE_KEY = 'cache';
export const DIAGRAM_CARD_DATA_KEY = 'cardData';
export const DIAGRAM_CARD_DATA_MODE_LIST = ['asset', 'inline'];
// what a diagram is to the items of its cards (meta.assetManage of the diagram components): they name
// it as their manager in the role card; they lie in its folder card-diagram-{its id}, by convention
export const CARD_DIAGRAM_ASSET_MANAGE = Object.freeze({ role: 'card', folderPrefix: 'card-diagram-' });
const CARD_DIAGRAM_GROUP_PREFIX = CARD_DIAGRAM_ASSET_MANAGE.folderPrefix;

// the reference an item of a diagram's card names its manager by: asset:{store}/{itemId}
export function assetItemRefOf(store, itemId) {
	return `asset:${store}/${itemId}`;
}

// where the data of a new card goes, as the diagram says it: asset unless it says inline
export function diagramCardDataModeOf(value) {
	return value?.[DIAGRAM_CARD_DATA_KEY] === 'inline' ? 'inline' : 'asset';
}

// the reference a card holds ({ store, itemId, name, versionId }), or null for inline data
export function cardCompReferenceOf(data = {}) {
	if (!assetRefLangIs(data.lang)) return null;
	const reference = assetRefParse(String(data.raw ?? ''));
	return reference.message ? null : reference;
}

// what a card waits to have written on Save: 'create', { lang, raw }, or null
export function cardCompPendingOf(data = {}) {
	const pending = data[CARD_ASSET_PENDING_KEY];
	if (pending === CARD_ASSET_PENDING_CREATE) return CARD_ASSET_PENDING_CREATE;
	if (pending && typeof pending === 'object' && pending.raw !== undefined) return { lang: String(pending.lang ?? ''), raw: String(pending.raw) };
	return null;
}

// the copy a link keeps of what it showed: { lang, raw, versionId } or null
export function cardCompCacheOf(data = {}) {
	const cache = data[CARD_ASSET_CACHE_KEY];
	return cache && typeof cache === 'object' && cache.raw !== undefined ? { lang: String(cache.lang ?? ''), raw: String(cache.raw), versionId: String(cache.versionId ?? '') } : null;
}

// how a card holds its data, for what it says of itself:
//   inline      in the diagram
//   pending     inline now, an item of the diagram's folder on Save
//   managed     an item the diagram manages (its manager names the diagram)
//   link        an item kept elsewhere, shown here
// home: the host's (above), or null where none is known (then a reference reads as a link)
export function cardCompHoldOf(data = {}, home = null) {
	const pending = cardCompPendingOf(data);
	const reference = cardCompReferenceOf(data);
	if (!reference) return pending === CARD_ASSET_PENDING_CREATE ? 'pending' : 'inline';
	return reference.itemId && home?.isManaged?.(reference.itemId) ? 'managed' : 'link';
}

// the data a card's component is drawn with and reads now ({ lang, raw }): its own (inline, or waiting
// to be an item), what is to be written into its item, else the item as read (home.textGet: null while it
// is not read); a link whose item cannot be read, the copy it keeps
export function cardCompDataShownOf(data = {}, home = null) {
	const pending = cardCompPendingOf(data);
	if (pending && pending !== CARD_ASSET_PENDING_CREATE) return { lang: pending.lang, raw: pending.raw };
	const reference = cardCompReferenceOf(data);
	if (!reference) return { lang: String(data.lang ?? 'yaml'), raw: String(data.raw ?? '') };
	const read = home?.textGet?.(reference);
	if (read?.status === 'done') return { lang: read.lang, raw: read.text };
	const cache = read?.status === 'error' ? cardCompCacheOf(data) : null;
	return cache ? { lang: cache.lang, raw: cache.raw } : null;
}

// the data of a card with what it reads changed to { lang, raw }: in the card (inline), or what is to be
// written into its item (a card naming one)
export function cardCompDataWith(data = {}, { lang, raw }) {
	if (!cardCompReferenceOf(data)) return { ...data, raw: String(raw ?? ''), ...(lang ? { lang } : {}) };
	return { ...data, [CARD_ASSET_PENDING_KEY]: { lang: String(lang || cardCompPendingOf(data)?.lang || 'yaml'), raw: String(raw ?? '') } };
}

// the group of the store that is the folder of a diagram's item: its own group, or the one to make.
// Where new items are put, by convention; never what says which items are the diagram's
export function diagramGroupOwnOf(itemId, groupPath = '') {
	const nameOwn = `${CARD_DIAGRAM_GROUP_PREFIX}${itemId}`;
	const partList = String(groupPath ?? '').split('/').filter(Boolean);
	const isOwn = partList.length > 0 && partList[partList.length - 1] === nameOwn;
	return { isOwn, groupPath: isOwn ? partList.join('/') : [...partList, nameOwn].join('/') };
}

// every card holding a component in a diagram's text, wherever it stands (the nodes of the diagram, of
// a scene of a document of scenes, of a container): [{ dataNode }] the YAML map of its data
function cardDataNodeListOf(document) {
	const list = [];
	const visit = (node) => {
		if (isMap(node)) {
			const renderer = node.get('renderer', true);
			const data = node.get('data', true);
			if (isMap(renderer) && renderer.get('type') === CARD_COMP_TYPE && isMap(data)) list.push(data);
			for (const pair of node.items) visit(pair.value);
		} else if (isSeq(node)) {
			for (const item of node.items) visit(item);
		}
	};
	visit(document.contents);
	return list;
}

function plainOf(node) {
	return node && typeof node.toJSON === 'function' ? node.toJSON() : node;
}

// whether a diagram's text holds anything Save has to write into items (a card's data, a file given
// to a card), or a link whose copy may be out of date. Read once per Save, cheap
export function diagramCardAssetWorkIs(raw) {
	const text = String(raw ?? '');
	return text.includes(CARD_ASSET_PENDING_KEY) || text.includes(ASSET_FILE_PENDING_PREFIX) || /\blang:\s*asset\b/.test(text);
}

// the pending files a text names, as the page holds them: { fileList: [{ path, file, name, type, size }],
// message } (message: a file the page holds no more: given before the page was opened again)
export function cardFilePendingListOf(text) {
	const fileList = [];
	for (const path of assetFilePendingPathListOf(text)) {
		const entry = assetFilePendingGet(path);
		if (!entry) return { fileList: [], message: `A file given to a card (${path}) is not held by this page any more: give it again.` };
		fileList.push(entry);
	}
	return { fileList, message: '' };
}

// Save: the items written, then the text of the diagram without what the editor alone keeps.
//   create            an item of the diagram's folder made from the card's data; the card holds its
//                     reference. Where the home can hold none, the card stays inline (the key dropped)
//   { lang, raw }     written into the item of a managed card (the head, by the item's save mode); the
//                     reference follows the head again (a version it named is dropped)
//   a link            its copy taken anew from the item as read now; kept when the item cannot be read
// -> { code, message, raw }; a failure stops at the card it failed at, the diagram not written
export async function cardAssetSaveApply({ raw, home, saveModeOf = () => undefined }) {
	const text = String(raw ?? '');
	if (!diagramCardAssetWorkIs(text)) return { code: 0, message: '', raw: text };
	const document = parseDocument(text);
	if (document.errors.length) return { code: -1, message: `The diagram cannot be read: ${document.errors[0].message}` };
	let isChanged = false;
	for (const dataNode of cardDataNodeListOf(document)) {
		const data = plainOf(dataNode) ?? {};
		const pending = cardCompPendingOf(data);
		// a data written anew is written in block style: a reference of several lines in a flow mapping
		// reads badly ({ comp, lang, raw } of a card made by hand)
		const blockStyleSet = () => { dataNode.flow = false; };
		// a reference written as its lines (raw: |), as one written by hand
		const rawSet = (text) => {
			const scalar = document.createNode(text);
			scalar.type = 'BLOCK_LITERAL';
			dataNode.set('raw', scalar);
		};
		// the files given to the card, held by the page until now: they need items, so a home keeping them
		const textOwn = pending && pending !== CARD_ASSET_PENDING_CREATE ? pending.raw : (assetRefLangIs(data.lang) ? '' : String(data.raw ?? ''));
		const filePending = cardFilePendingListOf(textOwn);
		if (filePending.message) return { code: -1, message: filePending.message };
		const fileList = filePending.fileList;
		if (fileList.length && !home?.isAvailable) {
			return { code: -1, message: `The files given to the ${data.comp ?? ''} card are kept as asset items of the diagram, and it keeps none here: ${home?.reason || 'it is saved into its document.'}` };
		}
		if (dataNode.has(CARD_ASSET_PENDING_KEY)) { dataNode.delete(CARD_ASSET_PENDING_KEY); isChanged = true; }
		if (pending === CARD_ASSET_PENDING_CREATE) {
			if (!home?.isAvailable || assetRefLangIs(data.lang)) continue;
			const result = await home.itemCreate({ comp: String(data.comp ?? ''), lang: String(data.lang ?? 'yaml'), text: String(data.raw ?? ''), saveMode: saveModeOf(data.comp), fileList });
			if (result.code !== 0 || !result.itemId) return { code: -1, message: result.message || `The item of the card ${data.comp ?? ''} was not made.` };
			blockStyleSet();
			dataNode.set('lang', ASSET_REF_LANG);
			rawSet(`${assetRefTextBuild({ store: ASSET_STORE_ID_LOCAL, itemId: result.itemId })}\n`);
			if (dataNode.has(CARD_ASSET_CACHE_KEY)) dataNode.delete(CARD_ASSET_CACHE_KEY);
			isChanged = true;
			continue;
		}
		const reference = cardCompReferenceOf(data);
		if (!reference) {
			// an inline card (the diagram keeps its cards inline): its files items the diagram manages, its
			// data naming them there
			if (!fileList.length) continue;
			const refByPath = {};
			for (const file of fileList) {
				const made = await home.fileCreate({ file: file.file, name: file.name, type: file.type });
				if (made.code !== 0 || !made.itemId) return { code: -1, message: made.message || `The file ${file.name} was not kept.` };
				refByPath[file.path] = assetFileRefBuild({ store: ASSET_STORE_ID_LOCAL, itemId: made.itemId });
			}
			dataNode.set('raw', assetFileRefReplace(String(data.raw ?? ''), refByPath));
			isChanged = true;
			continue;
		}
		const isManaged = Boolean(reference.itemId) && Boolean(home?.isManaged?.(reference.itemId));
		if (pending && isManaged) {
			const result = await home.itemWrite({ itemId: reference.itemId, lang: pending.lang, text: pending.raw, fileList });
			if (result.code !== 0) return { code: -1, message: result.message || `The item ${reference.itemId} was not written.` };
			if (reference.versionId !== 'head') { blockStyleSet(); rawSet(`${assetRefTextBuild({ ...reference, versionId: 'head' })}\n`); }
			if (dataNode.has(CARD_ASSET_CACHE_KEY)) dataNode.delete(CARD_ASSET_CACHE_KEY);
			isChanged = true;
			continue;
		}
		if (isManaged) {
			// a managed card is the diagram's own data: no copy of it
			if (dataNode.has(CARD_ASSET_CACHE_KEY)) { dataNode.delete(CARD_ASSET_CACHE_KEY); isChanged = true; }
			continue;
		}
		// a link: its copy, as the item reads now
		const read = home?.textGet?.(reference);
		if (read?.status !== 'done') continue;
		const cacheBefore = cardCompCacheOf(data);
		if (cacheBefore && cacheBefore.raw === read.text && cacheBefore.lang === read.lang && cacheBefore.versionId === String(read.versionId ?? '')) continue;
		blockStyleSet();
		dataNode.set(CARD_ASSET_CACHE_KEY, document.createNode({ lang: read.lang, versionId: String(read.versionId ?? ''), raw: read.text }));
		isChanged = true;
	}
	return { code: 0, message: '', raw: isChanged ? document.toString() : text };
}

// the home of a diagram drawn by a doc page: its item, the folder it lies in, the page's asset store
// (DocAssetStore). assetInfo: what the page tells a component whose data is an asset item
// (CompAssetHost); a diagram written in its document has none
export function diagramAssetHomeOfPage({ assetStore, assetInfo, docPath = '' }) {
	const store = assetInfo?.store || ASSET_STORE_ID_LOCAL;
	const itemIdOwn = assetInfo?.isFromAsset ? String(assetInfo.itemId ?? '') : '';
	const itemOwn = () => (itemIdOwn ? assetStore?.itemGet?.(store, itemIdOwn) : undefined);
	// managed: an item naming the diagram as its manager, wherever it lies, whether or not the page can
	// write (a built page still says which cards are the diagram's and which are links)
	const refOwn = itemIdOwn ? assetItemRefOf(store, itemIdOwn) : '';
	const isManaged = (itemId) => Boolean(refOwn) && Boolean(itemId) && itemId !== itemIdOwn && assetStore?.itemGet?.(store, itemId)?.manager?.ref === refOwn;
	const textGet = (reference) => assetTextGetOf(assetStore, reference);
	const unavailable = (reason) => ({ isAvailable: false, reason, itemIdOwn, isManaged, itemCreate: async () => ({ code: -1, message: reason }), itemWrite: async () => ({ code: -1, message: reason }), fileCreate: async () => ({ code: -1, message: reason }), textGet });
	if (!assetStore) return unavailable('This page has no asset service layer.');
	if (!itemIdOwn) return unavailable('This diagram is written in its document: only a diagram kept in an asset item manages items for its cards. Move the diagram into an asset item first.');
	if (!assetStore.isWritable) return unavailable(assetStore.writeUnavailableReason || 'The asset store cannot be written.');
	const itemFirst = itemOwn();
	if (itemFirst?.folderOwner?.ref) return unavailable(`This diagram is an asset of ${itemFirst.folderOwner.ref}, whose folder that object keeps: the items of its cards are not made there yet.`);
	// the diagram in a folder of its own, by convention, where the items of its cards lie (made, the
	// diagram moved into it, the first time): -> { code, message, item, groupPath }
	const groupOwnEnsure = async () => {
		const item = itemOwn();
		if (!item) return { code: -1, message: `The item of this diagram (${itemIdOwn}) is not loaded.` };
		const group = diagramGroupOwnOf(itemIdOwn, item.groupPath ?? '');
		if (!group.isOwn) {
			const moved = await assetStore.itemMove(store, itemIdOwn, { folder: item.folder, groupPath: group.groupPath });
			if (moved.code !== 0) return { code: moved.code, message: `The diagram was not put in a folder of its own: ${moved.message}` };
		}
		return { code: 0, message: '', item, groupPath: group.groupPath };
	};
	// files of a card as items of the diagram's folder, managed by the item named (the diagram at first,
	// for a card whose item is made after them): -> { code, message, refByPath, itemIdList }
	const fileListWrite = async (fileList, managerItemId, note) => {
		const refByPath = {};
		const itemIdList = [];
		if (!fileList?.length) return { code: 0, message: '', refByPath, itemIdList };
		const group = await groupOwnEnsure();
		if (group.code !== 0) return group;
		for (const file of fileList) {
			const created = await assetStore.itemCreate({
				store,
				lang: '',
				contentType: file.type || 'application/octet-stream',
				fileExt: assetFileExtOf(file.name, file.type),
				dataBase64: await assetFileBase64Of(file.file),
				note: `${file.name}: ${note}`,
				folder: group.item.folder,
				groupPath: group.groupPath,
				manager: { ref: assetItemRefOf(store, managerItemId), role: ASSET_FILE_MANAGER_ROLE },
				...(docPath ? { docPath } : {}),
			});
			const itemId = created.data?.item?.itemId ?? '';
			if (created.code !== 0 || !itemId) return { code: created.code || -1, message: created.message || `The file ${file.name} was not kept.` };
			refByPath[file.path] = assetFileRefBuild({ store, itemId });
			itemIdList.push(itemId);
		}
		return { code: 0, message: '', refByPath, itemIdList };
	};
	return {
		isAvailable: true,
		reason: '',
		itemIdOwn,
		isManaged,
		itemCreate: async ({ comp, lang, text, saveMode, fileList = [] }) => {
			const group = await groupOwnEnsure();
			if (group.code !== 0) return group;
			const diagramName = group.item.name || itemIdOwn;
			// the files first (their item is not made yet: the diagram manages them meanwhile), then the
			// card's data naming them, then they are the card's
			const files = await fileListWrite(fileList, itemIdOwn, `a file of a ${comp || 'component'} card of the diagram ${diagramName}`);
			if (files.code !== 0) return files;
			const textWritten = assetFileRefReplace(String(text ?? ''), files.refByPath);
			const dependencyList = assetFileDependencyListOf(textWritten, store);
			const created = await assetStore.itemCreate({
				store,
				lang,
				text: textWritten,
				note: `${comp || 'component'} card of the diagram ${diagramName}`,
				folder: group.item.folder,
				groupPath: group.groupPath,
				manager: { ref: refOwn, role: CARD_DIAGRAM_ASSET_MANAGE.role },
				...(dependencyList.length ? { dependencyList } : {}),
				...(docPath ? { docPath } : {}),
				...(saveMode ? { saveMode } : {}),
				...(comp ? { component: { name: comp } } : {}),
			});
			const itemId = created.data?.item?.itemId ?? '';
			if (created.code !== 0 || !itemId) return { code: created.code || -1, message: created.message || 'The item was not made.' };
			for (const fileItemId of files.itemIdList) {
				const managed = await assetStore.itemMetaSet(store, fileItemId, { manager: { ref: assetItemRefOf(store, itemId), role: ASSET_FILE_MANAGER_ROLE } });
				if (managed.code !== 0) return { code: managed.code, message: `The file ${fileItemId} was kept, but not made the card's: ${managed.message}` };
			}
			return { code: 0, message: '', itemId };
		},
		itemWrite: async ({ itemId, lang, text, fileList = [] }) => {
			const item = assetStore.itemGet(store, itemId);
			if (!item) return { code: -1, message: `The item ${itemId} is not loaded.` };
			const diagramName = itemOwn()?.name || itemIdOwn;
			const files = await fileListWrite(fileList, itemId, `a file of a card of the diagram ${diagramName}`);
			if (files.code !== 0) return files;
			if (lang && lang !== item.lang) {
				const resultLang = await assetStore.itemMetaSet(store, itemId, { lang });
				if (resultLang.code !== 0) return resultLang;
			}
			const textWritten = assetFileRefReplace(String(text ?? ''), files.refByPath);
			// the files it names now are what it depends on (none named: the dependencies kept as they were)
			const dependencyList = assetFileDependencyListOf(textWritten, store);
			const result = await assetStore.itemUpdate(store, itemId, { text: textWritten }, undefined, `edited in the diagram ${diagramName}`, dependencyList.length ? dependencyList : undefined);
			return { code: result.code, message: result.message ?? '' };
		},
		fileCreate: async ({ file, name, type }) => {
			const files = await fileListWrite([{ path: 'file', file, name, type }], itemIdOwn, `a file of a card of the diagram ${itemOwn()?.name || itemIdOwn}`);
			return files.code === 0 ? { code: 0, message: '', itemId: files.itemIdList[0] } : files;
		},
		textGet: (reference) => assetTextGetOf(assetStore, reference),
	};
}

// what an asset store (a doc page's, or a host's answering refQuery as it does) has read of an item a
// reference names: { status, lang, text, versionId, message }
export function assetTextGetOf(assetStore, reference) {
	if (!assetStore?.refQuery || !reference) return { status: 'error', message: 'nothing reads the item here' };
	const result = assetStore.refQuery(reference);
	if (result.status !== 'done') return { status: result.status === 'error' ? 'error' : 'loading', message: result.message ?? '' };
	if (result.item?.isDeleted) return { status: 'error', message: `the item ${result.item.itemId} is deleted` };
	if (!result.version?.isText) return { status: 'error', message: 'the item is not text' };
	return { status: 'done', lang: result.item.lang, text: result.version.text, versionId: result.versionId, message: '', item: result.item, version: result.version };
}
