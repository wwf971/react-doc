import assert from 'node:assert/strict';
import test from 'node:test';
import { DiagramEditStore } from './DiagramEditStore.js';
import { cardModelBuild, diagramCardModelBuild } from './DiagramEditCardModel.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { cardCompTake } from './CardCompHold.js';
import { CARD_ASSET_PENDING_KEY, cardAssetSaveApply, cardCompDataShownOf, cardCompHoldOf, diagramAssetHomeOfPage, diagramCardDataModeOf, diagramGroupOwnOf } from './CardCompAssetHome.js';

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
