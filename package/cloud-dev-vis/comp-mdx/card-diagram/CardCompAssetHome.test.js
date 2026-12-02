import assert from 'node:assert/strict';
import test from 'node:test';
import { DiagramEditStore } from './DiagramEditStore.js';
import { cardModelBuild, diagramCardModelBuild } from './DiagramEditCardModel.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { cardCompTake } from './CardCompHold.js';
import { CARD_ASSET_PENDING_KEY, cardAssetSaveApply, cardCompDataShownOf, cardCompHoldOf, diagramAssetHomeOfPage, diagramCardDataModeOf, diagramGroupOwnOf } from './CardCompAssetHome.js';
import { canvasPlaceIsEmpty, cardCompFilePlanOf, cardCompFileTakeApply, cardCompFileTakeReasonOf, fileTypeScoreOf } from './CardCompFileTake.js';
import { assetFilePendingAdd, assetFilePendingGet } from '../../../../main/frontend/src/lib/doc-asset-file.js';
import { imageExpose } from '../../../../built-in/comp-mdx/media/image/image/image-expose.js';
import { imageGridExpose } from '../../../../built-in/comp-mdx/media/image/image-grid/image-grid-expose.js';
import { fileDownloadExpose } from '../../../../built-in/comp-mdx/media/file-download/file-download-expose.js';
import { fileGridExpose } from '../../../../built-in/comp-mdx/media/file-grid/file-grid-expose.js';

// The data of the cards of a diagram in asset items (card-diagram-impl.md#cards-in-asset-items): the
// setting of the diagram, the editor keeping what is to be written (assetPending), Save writing the
// items, links keeping a copy, and the folder of a diagram on a doc page

const meeting = { compName: 'MeetingZoom', label: 'Zoom meeting', source: { lang: 'yaml', raw: 'title: Zoom meeting\n' } };
const source = `version: 1
nodes:
  - id: note
    renderer: { type: card-note }
    data: { title: A note }
`;
const storeMake = (raw = source) => new DiagramEditStore(raw, 'diagram', () => undefined, cardDiagramNodeRegistry);

// a home of the test: items kept in a map; managed are those it made or is told of
const homeMake = ({ managed = [], textByItemId = {}, isAvailable = true } = {}) => {
	const callList = [];
	const managedSet = new Set(managed);
	let idCount = 0;
	return {
		callList,
		isAvailable,
		reason: isAvailable ? '' : 'This diagram is written in its document.',
		itemIdOwn: 'wdiagram',
		isManaged: itemId => managedSet.has(itemId),
		itemCreate: async ({ comp, lang, text }) => { idCount += 1; const itemId = `witem${idCount}`; managedSet.add(itemId); callList.push(['create', comp, lang, text]); return { code: 0, itemId }; },
		itemWrite: async ({ itemId, lang, text }) => { callList.push(['write', itemId, lang, text]); return { code: 0 }; },
		textGet: reference => (textByItemId[reference.itemId] === undefined ? { status: 'error', message: 'gone' } : { status: 'done', lang: 'yaml', text: textByItemId[reference.itemId], versionId: 'v1' }),
	};
};

test('a diagram says where the data of a new card goes: asset items by default, inline when it says so', () => {
	assert.equal(diagramCardDataModeOf({}), 'asset');
	assert.equal(diagramCardDataModeOf({ cardData: 'inline' }), 'inline');
	const store = storeMake();
	assert.equal(store.cardDataMode, 'asset');
	assert.ok(store.cardDataModeSet('inline'));
	assert.match(store.rawDraft, /cardData: inline/);
	assert.ok(store.cardDataModeSet('asset'));
	assert.doesNotMatch(store.rawDraft, /cardData/);
});

test('a new card waits to become an item where the diagram has a folder for it, and stays inline elsewhere', () => {
	const store = storeMake();
	const idNoHome = store.nodeCompAdd(meeting, { x: 0, y: 0 });
	assert.equal(store.nodeGet(idNoHome).data[CARD_ASSET_PENDING_KEY], undefined);
	store.assetHomeSet(homeMake());
	const id = store.nodeCompAdd(meeting, { x: 0, y: 200 });
	assert.equal(store.nodeGet(id).data[CARD_ASSET_PENDING_KEY], 'create');
	assert.equal(cardCompHoldOf(store.nodeGet(id).data, store.assetHome), 'pending');
	// the diagram saying inline: a new card is written in it
	store.cardDataModeSet('inline');
	const idInline = store.nodeCompAdd(meeting, { x: 0, y: 400 });
	assert.equal(store.nodeGet(idInline).data[CARD_ASSET_PENDING_KEY], undefined);
	// an inline card moved into an item (on Save), kept inline again; each a step undone as any
	assert.ok(store.nodeCompAssetMove(idInline));
	assert.equal(store.nodeGet(idInline).data[CARD_ASSET_PENDING_KEY], 'create');
	assert.ok(store.nodeCompAssetMoveDrop(idInline));
	assert.equal(store.nodeGet(idInline).data[CARD_ASSET_PENDING_KEY], undefined);
	store.undo();
	assert.equal(store.nodeGet(idInline).data[CARD_ASSET_PENDING_KEY], 'create');
	// with no folder, nothing is moved, and the edit card says why
	store.assetHomeSet(homeMake({ isAvailable: false }));
	store.undo();
	assert.equal(store.nodeCompAssetMove(idInline), false);
	store.select(idInline);
	const editor = { store, change: fn => fn(), navigate: () => {}, featureList: [], compDefinitionGet: () => null };
	const action = cardModelBuild(editor).view.sectionList.find(one => one.id === 'comp-data').actionList.find(one => one.id === 'comp-asset-move');
	assert.equal(action.isDisabled, true);
	assert.match(action.reason, /written in its document/);
});

test('Save makes the items of new cards, writes the changes of managed ones and takes a copy of links', async () => {
	const raw = `version: 1
nodes:
  - id: new
    renderer: { type: card-comp }
    data: { comp: MeetingZoom, lang: yaml, raw: "title: New\\n", assetPending: create }
  - id: managed
    renderer: { type: card-comp }
    data:
      comp: MeetingZoom
      lang: asset
      raw: "store: local\\nitemId: wmanaged\\nversionId: wold\\n"
      assetPending: { lang: yaml, raw: "title: Changed\\n" }
  - id: link
    renderer: { type: card-comp }
    data: { comp: MeetingZoom, lang: asset, raw: "store: local\\nitemId: wlink\\n" }
  - id: gone
    renderer: { type: card-comp }
    data: { comp: MeetingZoom, lang: asset, raw: "store: local\\nitemId: wgone\\n", cache: { lang: yaml, versionId: v0, raw: "title: Kept\\n" } }
`;
	const home = homeMake({ managed: ['wmanaged'], textByItemId: { wlink: 'title: Elsewhere\n' } });
	const result = await cardAssetSaveApply({ raw, home });
	assert.equal(result.code, 0);
	assert.deepEqual(home.callList, [['create', 'MeetingZoom', 'yaml', 'title: New\n'], ['write', 'wmanaged', 'yaml', 'title: Changed\n']]);
	const store = storeMake(result.raw);
	assert.deepEqual(store.nodeGet('new').data, { comp: 'MeetingZoom', lang: 'asset', raw: 'store: local\nitemId: witem1\n' });
	// the managed one follows the head again, nothing of the editor left
	assert.deepEqual(store.nodeGet('managed').data, { comp: 'MeetingZoom', lang: 'asset', raw: 'store: local\nitemId: wmanaged\n' });
	assert.deepEqual(store.nodeGet('link').data.cache, { lang: 'yaml', versionId: 'v1', raw: 'title: Elsewhere\n' });
	// a link whose item cannot be read keeps the copy it had, and is drawn from it
	assert.deepEqual(store.nodeGet('gone').data.cache, { lang: 'yaml', versionId: 'v0', raw: 'title: Kept\n' });
	assert.deepEqual(cardCompDataShownOf(store.nodeGet('gone').data, home), { lang: 'yaml', raw: 'title: Kept\n' });
	assert.equal(cardCompHoldOf(store.nodeGet('gone').data, home), 'link');
	// saved into its document (no home): a card waiting to be an item stays inline
	const inline = await cardAssetSaveApply({ raw, home: null });
	assert.match(inline.raw, /title: New/);
	assert.doesNotMatch(inline.raw, /assetPending/);
	// a text with nothing of it is given back as it is
	assert.deepEqual(await cardAssetSaveApply({ raw: source, home }), { code: 0, message: '', raw: source });
});

test('in the editor a managed card keeps its change until Save, and a holder over one writes there too', () => {
	const raw = `version: 1
nodes:
  - { id: holder, renderer: { type: card-comp }, position: { x: 0, y: 0 }, data: { comp: Holder, lang: asset, raw: "store: local\\nitemId: wholder\\n" } }
  - { id: meeting, renderer: { type: card-comp }, position: { x: 300, y: 0 }, data: { comp: Meeting, lang: asset, raw: "store: local\\nitemId: wmeeting\\n" } }
`;
	const store = storeMake(raw);
	store.assetHomeSet(homeMake({ managed: ['wholder', 'wmeeting'], textByItemId: { wholder: '', wmeeting: 'title: Sync\n' } }));
	assert.ok(store.nodeCompAssetDataSet('meeting', { raw: 'title: Sync 2\n', lang: 'yaml' }));
	assert.deepEqual(store.nodeGet('meeting').data[CARD_ASSET_PENDING_KEY], { lang: 'yaml', raw: 'title: Sync 2\n' });
	// the reference stays; what is drawn and read is the change
	assert.equal(store.nodeGet('meeting').data.lang, 'asset');
	assert.deepEqual(cardCompDataShownOf(store.nodeGet('meeting').data, store.assetHome), { lang: 'yaml', raw: 'title: Sync 2\n' });
	// a holder whose data is an item takes a card: the block it reads, its own change kept to be written
	const lineList = text => String(text ?? '').split('\n').filter(Boolean);
	const hold = { heldListGet: () => [], takeCheck: () => '', take: (data, block) => ({ raw: [...lineList(data.raw), JSON.stringify(block)].join('\n') }) };
	const editor = { store, compDefinitionGet: name => (name === 'Holder' ? { expose: { meta: { label: 'Holder' }, hold } } : null), packageConfigGet: () => ({}) };
	const holderData = cardCompTake({ holder: store.nodeGet('holder'), dropped: store.nodeGet('meeting'), editor });
	assert.equal(holderData.lang, 'asset');
	assert.deepEqual(JSON.parse(holderData[CARD_ASSET_PENDING_KEY].raw), { comp: 'Meeting', lang: 'yaml', raw: 'title: Sync 2\n' });
});

test('the card of the diagram says where the data of its cards lies, and changes the setting', () => {
	const store = storeMake();
	store.assetHomeSet(homeMake({ isAvailable: false }));
	store.nodeCompAdd(meeting, { x: 0, y: 0 });
	const editor = { store, change: fn => fn() };
	const model = diagramCardModelBuild(editor);
	const section = model.view.sectionList[0];
	assert.match(section.note, /written in its document/);
	assert.match(section.note, /1 written in the diagram/);
	section.propertyList[0].set('inline');
	assert.equal(store.cardDataMode, 'inline');
});

// a doc page: a diagram kept in an asset item manages the items of its cards (their manager names it,
// doc_page_impl_asset.md#managed-items); by convention they lie in its folder, made the first time a card
// gets an item, which decides nothing
test('on a doc page, the item of a card names the diagram as its manager, and lies in its folder by convention', async () => {
	const itemByIdTest = {
		wdiag: { itemId: 'wdiag', name: 'flow', lang: 'yaml', folder: '~p:r/.doc-page/asset', groupPath: 'diagrams' },
		wother: { itemId: 'wother', lang: 'yaml', folder: '~p:r/.doc-page/asset', groupPath: 'diagrams' },
	};
	const callList = [];
	const assetStore = {
		isWritable: true,
		itemGet: (store, itemId) => itemByIdTest[itemId],
		itemMove: async (store, itemId, place) => { callList.push(['move', itemId, place.groupPath]); itemByIdTest[itemId] = { ...itemByIdTest[itemId], groupPath: place.groupPath }; return { code: 0 }; },
		itemCreate: async (input) => {
			const itemId = `wnew${callList.filter(call => call[0] === 'create').length + 1}`;
			callList.push(['create', input.groupPath, input.folder, input.component?.name, input.manager]);
			itemByIdTest[itemId] = { itemId, lang: input.lang, folder: input.folder, groupPath: input.groupPath, manager: input.manager };
			return { code: 0, data: { item: { itemId } } };
		},
		refQuery: () => ({ status: 'loading' }),
	};
	assert.equal(diagramAssetHomeOfPage({ assetStore, assetInfo: undefined }).isAvailable, false);
	assert.deepEqual(diagramGroupOwnOf('wdiag', 'diagrams'), { isOwn: false, groupPath: 'diagrams/card-diagram-wdiag' });
	const home = diagramAssetHomeOfPage({ assetStore, assetInfo: { isFromAsset: true, store: 'local', itemId: 'wdiag' } });
	assert.equal(home.isAvailable, true);
	const created = await home.itemCreate({ comp: 'MeetingZoom', lang: 'yaml', text: 'title: A\n' });
	assert.equal(created.itemId, 'wnew1');
	assert.deepEqual(callList, [
		['move', 'wdiag', 'diagrams/card-diagram-wdiag'],
		['create', 'diagrams/card-diagram-wdiag', '~p:r/.doc-page/asset', 'MeetingZoom', { ref: 'asset:local/wdiag', role: 'card' }],
	]);
	assert.equal(home.isManaged('wnew1'), true);
	// the next one goes straight into the folder
	await home.itemCreate({ comp: 'MeetingZoom', lang: 'yaml', text: 'title: B\n' });
	assert.equal(callList.filter(call => call[0] === 'move').length, 1);
	// the folder decides nothing: an item lying in it that names no manager is not the diagram's,
	// and one naming it is, wherever it lies
	itemByIdTest.wstray = { itemId: 'wstray', folder: '~p:r/.doc-page/asset', groupPath: 'diagrams/card-diagram-wdiag' };
	itemByIdTest.wmoved = { itemId: 'wmoved', folder: '~p:r/.doc-page/asset', groupPath: 'elsewhere', manager: { ref: 'asset:local/wdiag', role: 'card' } };
	assert.equal(home.isManaged('wstray'), false);
	assert.equal(home.isManaged('wmoved'), true);
	assert.equal(home.isManaged('wother'), false);
	// a diagram that is the asset of an object: not yet
	itemByIdTest.wobj = { itemId: 'wobj', folder: 'x', groupPath: '', folderOwner: { ref: 'frontend:wobject' } };
	const homeObject = diagramAssetHomeOfPage({ assetStore, assetInfo: { isFromAsset: true, store: 'local', itemId: 'wobj' } });
	assert.equal(homeObject.isAvailable, false);
	assert.match(homeObject.reason, /frontend:wobject/);
});

// ---------- files given to cards (card-diagram-impl.md#files-on-the-canvas)

// the media components as the entries a card may hold give them (CardCompEntry.js)
const mediaEntryList = [
	{ compName: 'Image', label: 'Image', source: { lang: 'yaml', raw: 'src: \n' }, fileTake: imageExpose.fileTake, sizeDefault: { width: 320 } },
	{ compName: 'ImageGrid', label: 'Image grid', source: { lang: 'yaml', raw: 'images: []\n' }, fileTake: imageGridExpose.fileTake, sizeDefault: { width: 520 } },
	{ compName: 'FileDownload', label: 'File download', source: { lang: 'yaml', raw: 'src: x\n' }, fileTake: fileDownloadExpose.fileTake },
	{ compName: 'FileGrid', label: 'File grid', source: { lang: 'yaml', raw: 'files: []\n' }, fileTake: fileGridExpose.fileTake, sizeDefault: { width: 520 } },
	meeting,
];
const fileOf = (name, type, text = 'x') => Object.assign(new Blob([text], { type }), { name });

test('files become cards of the component taking them most closely: one image an Image, images a grid of images, anything else files', () => {
	assert.equal(fileTypeScoreOf(['image/png'], 'image/png'), 3);
	assert.equal(fileTypeScoreOf(['image/*'], 'image/png'), 2);
	assert.equal(fileTypeScoreOf([], 'application/pdf'), 1);
	assert.equal(fileTypeScoreOf(['image/*'], 'application/pdf'), 0);
	const one = (fileList) => cardCompFilePlanOf(mediaEntryList, fileList).cardList.map((card) => [card.entry.compName, card.fileList.length]);
	assert.deepEqual(one([fileOf('a.png', 'image/png')]), [['Image', 1]]);
	assert.deepEqual(one([fileOf('a.pdf', 'application/pdf')]), [['FileDownload', 1]]);
	assert.deepEqual(one([fileOf('a.png', 'image/png'), fileOf('b.jpg', 'image/jpeg')]), [['ImageGrid', 2]]);
	assert.deepEqual(one([fileOf('a.png', 'image/png'), fileOf('b.pdf', 'application/pdf')]), [['FileGrid', 2]]);
	// no component holding many: a card per file
	const singleOnly = mediaEntryList.filter((entry) => !entry.fileTake?.isMany);
	assert.deepEqual(cardCompFilePlanOf(singleOnly, [fileOf('a.png', 'image/png'), fileOf('b.pdf', 'application/pdf')]).cardList.map((card) => card.entry.compName), ['Image', 'FileDownload']);
	// nothing takes it: left out, and said
	const plan = cardCompFilePlanOf([mediaEntryList[0]], [fileOf('a.pdf', 'application/pdf')]);
	assert.deepEqual(plan.cardList, []);
	assert.equal(plan.refusedList[0].name, 'a.pdf');
	assert.equal(canvasPlaceIsEmpty({ classList: { contains: (name) => name === 'react-flow__pane' } }), true);
	assert.equal(canvasPlaceIsEmpty(null), false);
});

test('files on the canvas: cards waiting to be items, naming the files the page holds; refused where the diagram keeps no items', () => {
	const store = storeMake();
	assert.match(cardCompFileTakeReasonOf(store), /keeps none here/);
	const refused = cardCompFileTakeApply({ store, entryList: mediaEntryList, fileList: [fileOf('a.png', 'image/png')], position: { x: 0, y: 0 } });
	assert.equal(refused.code, -1);
	assert.equal(store.nodes.length, 1);
	store.assetHomeSet(homeMake());
	const made = cardCompFileTakeApply({ store, entryList: mediaEntryList, fileList: [fileOf('shot.png', 'image/png'), fileOf('quote.pdf', 'application/pdf')], position: { x: 40, y: 60 } });
	assert.equal(made.code, 0);
	assert.equal(made.nodeIdList.length, 1);
	const node = store.nodeGet(made.nodeIdList[0]);
	assert.equal(node.data.comp, 'FileGrid');
	assert.equal(node.data[CARD_ASSET_PENDING_KEY], 'create');
	assert.deepEqual(node.position, { x: 40, y: 60 });
	const pathList = node.data.raw.match(/asset-pending:[0-9a-z]+/g);
	assert.equal(pathList.length, 2);
	assert.equal(assetFilePendingGet(pathList[1]).name, 'quote.pdf');
	assert.match(node.data.raw, /name: quote\.pdf/);
	// one step of the history: undone, the card is gone
	store.undo();
	assert.ok(!store.nodeGet(made.nodeIdList[0]));
	// where the structure is given, nothing is added
	assert.match(cardCompFileTakeReasonOf({ kind: 'diagram', isStructureFixed: true, assetHome: store.assetHome }), /structure/);
});

// a home of the test keeping files too: each file an item of its own, managed by the item written
const homeFileMake = () => {
	const home = homeMake();
	let fileCount = 0;
	home.fileItemList = [];
	const fileWrite = (fileList, manager) => {
		const refByPath = {};
		for (const file of fileList) {
			fileCount += 1;
			const itemId = `wfile${fileCount}`;
			home.fileItemList.push({ itemId, name: file.name, type: file.type, manager });
			refByPath[file.path] = `asset:local/${itemId}`;
		}
		return refByPath;
	};
	const itemCreate = home.itemCreate;
	home.itemCreate = async (input) => {
		const result = await itemCreate(input);
		const refByPath = fileWrite(input.fileList ?? [], result.itemId);
		home.callList[home.callList.length - 1][4] = Object.entries(refByPath).reduce((text, [path, ref]) => text.replace(path, ref), input.text);
		return result;
	};
	const itemWrite = home.itemWrite;
	home.itemWrite = async (input) => {
		fileWrite(input.fileList ?? [], input.itemId);
		return itemWrite(input);
	};
	home.fileCreate = async ({ name, type }) => {
		const refByPath = fileWrite([{ path: 'one', name, type }], 'wdiagram');
		return { code: 0, itemId: refByPath.one.slice('asset:local/'.length) };
	};
	return home;
};

test('Save writes the files a card was given as items of their own, before the item of the card naming them', async () => {
	const image = assetFilePendingAdd(fileOf('shot.png', 'image/png'), 'shot.png');
	const note = assetFilePendingAdd(fileOf('note.txt', 'text/plain', 'hello'), 'note.txt');
	const quote = assetFilePendingAdd(fileOf('quote.pdf', 'application/pdf'), 'quote.pdf');
	const raw = `version: 1
nodes:
  - id: image
    renderer: { type: card-comp }
    data: { comp: Image, lang: yaml, raw: "src: ${image.path}\\n", assetPending: create }
  - id: inline
    renderer: { type: card-comp }
    data: { comp: FileDownload, lang: yaml, raw: "src: ${note.path}\\nname: note.txt\\n" }
  - id: managed
    renderer: { type: card-comp }
    data:
      comp: FileGrid
      lang: asset
      raw: |
        store: local
        itemId: wgrid
      assetPending: { lang: yaml, raw: "files:\\n  - src: ${quote.path}\\n" }
`;
	const home = homeFileMake();
	home.isManaged = (itemId) => itemId === 'wgrid' || itemId.startsWith('witem');
	const written = await cardAssetSaveApply({ raw, home });
	assert.equal(written.code, 0, written.message);
	// the new card: its item made with the file, which it manages, its text naming the file's item
	assert.equal(home.callList[0][0], 'create');
	assert.equal(home.callList[0][4], 'src: asset:local/wfile1\n');
	assert.deepEqual(home.fileItemList[0], { itemId: 'wfile1', name: 'shot.png', type: 'image/png', manager: 'witem1' });
	// the inline card: its file an item the diagram manages, named in the card
	assert.deepEqual(home.fileItemList.find((one) => one.name === 'note.txt').manager, 'wdiagram');
	assert.match(written.raw, /src: asset:local\/wfile2/);
	// the managed card: its change written with its file, managed by its item
	assert.deepEqual(home.fileItemList.find((one) => one.name === 'quote.pdf').manager, 'wgrid');
	assert.doesNotMatch(written.raw, /asset-pending:/);
});

test('a file the page holds no more, or files where the diagram keeps no items, stop Save and say why', async () => {
	const raw = `version: 1
nodes:
  - id: image
    renderer: { type: card-comp }
    data: { comp: Image, lang: yaml, raw: "src: asset-pending:zzgone\\n", assetPending: create }
`;
	const gone = await cardAssetSaveApply({ raw, home: homeFileMake() });
	assert.equal(gone.code, -1);
	assert.match(gone.message, /not held by this page/);
	const kept = assetFilePendingAdd(fileOf('a.png', 'image/png'), 'a.png');
	const noHome = await cardAssetSaveApply({ raw: raw.replace('asset-pending:zzgone', kept.path), home: null });
	assert.equal(noHome.code, -1);
	assert.match(noHome.message, /kept as asset items/);
});

test('on a doc page, the files of a card are items of its folder, managed by the item of the card, which depends on them', async () => {
	const itemByIdTest = { wdiag: { itemId: 'wdiag', name: 'flow', lang: 'yaml', folder: '~p:r/.doc-page/asset', groupPath: 'diagrams/card-diagram-wdiag' } };
	const callList = [];
	let count = 0;
	const assetStore = {
		isWritable: true,
		itemGet: (store, itemId) => itemByIdTest[itemId],
		itemMove: async () => ({ code: 0 }),
		itemCreate: async (input) => {
			count += 1;
			const itemId = `wnew${count}`;
			callList.push(['create', itemId, input.lang, input.contentType ?? '', input.fileExt ?? '', input.manager, input.dependencyList ?? [], input.text ?? '', Boolean(input.dataBase64)]);
			itemByIdTest[itemId] = { itemId, lang: input.lang, folder: input.folder, groupPath: input.groupPath, manager: input.manager };
			return { code: 0, data: { item: { itemId } } };
		},
		itemMetaSet: async (store, itemId, change) => { callList.push(['meta', itemId, change.manager]); return { code: 0 }; },
		refQuery: () => ({ status: 'loading' }),
	};
	const home = diagramAssetHomeOfPage({ assetStore, assetInfo: { isFromAsset: true, store: 'local', itemId: 'wdiag' } });
	const kept = assetFilePendingAdd(fileOf('shot.png', 'image/png', 'PNG'), 'shot.png');
	const created = await home.itemCreate({ comp: 'Image', lang: 'yaml', text: `src: ${kept.path}\n`, fileList: [assetFilePendingGet(kept.path)] });
	assert.equal(created.code, 0, created.message);
	assert.deepEqual(callList, [
		// the file first, its bytes, managed by the diagram until the card's item is made
		['create', 'wnew1', '', 'image/png', 'png', { ref: 'asset:local/wdiag', role: 'file' }, [], '', true],
		// the card's data naming it, depending on it
		['create', 'wnew2', 'yaml', '', '', { ref: 'asset:local/wdiag', role: 'card' }, [{ type: 'asset', itemId: 'wnew1' }], 'src: asset:local/wnew1\n', false],
		// then the card's own
		['meta', 'wnew1', { ref: 'asset:local/wnew2', role: 'file' }],
	]);
	// a file of an inline card: the diagram's
	const one = await home.fileCreate({ file: fileOf('a.txt', 'text/plain'), name: 'a.txt', type: 'text/plain' });
	assert.equal(one.code, 0);
	assert.deepEqual(callList.at(-1).slice(0, 6), ['create', 'wnew3', '', 'text/plain', 'txt', { ref: 'asset:local/wdiag', role: 'file' }]);
});
