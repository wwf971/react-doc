// The card holding a component (card-diagram-impl.md#a-component-in-a-card): a node of the kind
// card-comp holds one component of the page, or none yet, with the data a block of that component
// holds in a document, written in the node:
//
//   data:
//     comp: MeetingZoomInstance  the tag name of the component; absent: an empty card
//     lang: yaml                 the language of its data, as the fence of a block of it says
//     raw: |                     its data, as the fence of a block of it holds it
//       title: Weekly sync
//     props: { … }               what the marker comment of a block of it says, when anything
//
// So a block of a document and a card hold the same thing, and the component is drawn and edited
// as it is in a document: through the page's boundary of components, placement commentBlock, its
// own edit modes. Which components a card may hold: CardCompEntry.js. Nothing here reads the page:
// the store of the editor and the tests use it alone.
//
// Its data may be an asset reference (lang asset, raw { store, itemId }: a component whose data must
// be an asset item, a spreadsheet): the card holds the reference, the item holds the data, and what
// the component writes goes to the item (CardCompAsset.js), never over the reference.

import { commentMarkerParse } from '../../../../main/frontend/src/lib/remark-comment-comp.js';
import { assetRefLangIs } from '../../../../main/frontend/src/lib/doc-asset-ref.js';
import { codeInfoLangGet } from '../../../../main/frontend/src/lib/rehype-code-view.js';
import { blockFenceRead } from '../../../../main/frontend/src/lib/doc-block-fence.js';
import { compFamilySwitchLevelList } from '../../../../main/comp-doc/registry/comp-family.js';
import { CARD_ASSET_PENDING_CREATE, cardCompDataShownOf, cardCompHoldOf, cardCompPendingOf, cardCompReferenceOf } from './CardCompAssetHome.js';

export const CARD_COMP_TYPE = 'card-comp';

// the place of the block a card holds (config.place of its component, as a document says listItem or
// inListItem): the whole of a card of a diagram, its box the card's. A component may draw itself for it
// (Code: no margins of a block, its line numbers by CodeBlockLineNumbersInCard)
export const CARD_COMP_PLACE = 'card';

// how a card takes its box (contract.sizeModeList, DiagramNodeResize.js), read from its size as
// written: its component's own size, or a width, a height, or both given, what the component draws
// beyond an axis given scrolling (CardComp.jsx: its body, by the rule of the box of a node)
export const CARD_COMP_SIZE_MODE_LIST = [
	{ id: 'fit', label: 'Its own size', note: 'As large as what it holds; a handle dragged gives it a size.' },
	{ id: 'wrap', label: 'A width, its height follows', note: 'What it holds takes the width; what is wider scrolls.' },
	{ id: 'tall', label: 'A height, its width follows', note: 'As wide as what it holds; what is higher scrolls.' },
	{ id: 'box', label: 'A width and a height', note: 'What does not fit scrolls.' },
];

const isMapping = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// the data of a card, checked: what is not of its form is refused with the reason, naming the node
export function cardCompNormalize(data = {}) {
	if (!isMapping(data)) throw new Error('a card-comp node holds a mapping: { comp, lang, raw, props }');
	if (data.comp !== undefined && (typeof data.comp !== 'string' || !data.comp.trim())) throw new Error('data.comp of a card-comp node is the tag name of a component');
	if (data.lang !== undefined && typeof data.lang !== 'string') throw new Error('data.lang of a card-comp node is a word (yaml)');
	if (data.raw !== undefined && typeof data.raw !== 'string') throw new Error('data.raw of a card-comp node is the text of its data');
	if (data.props !== undefined && !isMapping(data.props)) throw new Error('data.props of a card-comp node is a mapping');
	return data;
}

// MeetingZoomInstance -> meeting-zoom-instance: the word a component is typed as when it declares none
export function cardCompSlashNameOf(compName) {
	return String(compName ?? '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

// whether an entry answers the words typed: every word in its names, its label or its description
export function cardCompEntryMatch(entry, text) {
	const wordList = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	if (!wordList.length) return true;
	const hay = [...entry.wordList, entry.label, entry.description].join(' ').toLowerCase();
	return wordList.every((word) => hay.includes(word));
}

// whether the data of a card is a reference to an asset item rather than the data itself
export function cardCompIsAssetRef(data = {}) {
	return assetRefLangIs(data.lang);
}

// the data of a card holding what a block of a document is, from the text of the block (what a
// slash action puts at the caret, slashEffect.block; what the insert menu writes for a component):
//   a component block, its marker then its block: its component, its props, and its data as the
//     document hands them to the component (remark-comment-comp.js): a fenced block its lines and
//     its language; a block of another form (a quote after the marker of BlockSimple) its text, with
//     no language
//   a block of a form of its own (a fenced code block, $$ lines of math): the component of the page
//     that reads it (readerList: expose.blockTextRead, cardCompBlockReaderListBuild in
//     CardCompEntry.js), with what it reads
// null: a text a card cannot hold (more than one block, a block no component reads)
//   <!--renderComp=Mdx,view=card-->        { comp: 'Mdx', lang: 'md', raw: '', props: { view: 'card' } }
//   ```md
//   ```
//   ```text view=icon                     { comp: 'Code', lang: 'text', raw: '', props: { view: 'icon' } }
//   ```
//   $$                                    { comp: 'MathBlock', lang: 'latex', raw: 'x' }
//   x
//   $$
export function cardCompDataOfBlockSource(source, readerList = []) {
	const text = String(source ?? '').replace(/\r\n?/g, '\n').trim();
	if (!text) return null;
	const lineList = text.split('\n');
	const marker = commentMarkerParse(lineList[0]);
	if (marker) {
		const props = Object.keys(marker.props).length ? { props: marker.props } : {};
		const rest = lineList.slice(1).join('\n').trim();
		const fence = blockFenceRead(rest);
		if (fence) return { comp: marker.compName, lang: codeInfoLangGet(fence.info) || 'yaml', raw: fence.raw, ...props };
		// one block of another form: no line left empty between its lines
		if (!rest || /\n\s*\n/.test(rest)) return null;
		return { comp: marker.compName, lang: '', raw: rest, ...props };
	}
	for (const reader of readerList) {
		const data = reader.read(text);
		if (data) return { comp: reader.compName, lang: data.lang, raw: data.raw, ...(data.props && Object.keys(data.props).length ? { props: { ...data.props } } : {}) };
	}
	return null;
}

// the view of a card's component, written as view= on the marker of a block of it, when the component
// draws its blocks in views (expose.blockViewList): its props with that view, '' removing it (the
// component's default, or what its place decides)
export function cardCompPropsWithView(props = {}, view) {
	const rest = { ...(props ?? {}) };
	delete rest.view;
	return view ? { ...rest, view } : rest;
}

// the data of a card holding the component of an entry (null: none), as its source starts it
export function cardCompDataOf(entry) {
	if (!entry) return {};
	const { lang, raw, props } = entry.source ?? {};
	return { comp: entry.compName, lang: lang ?? 'yaml', raw: String(raw ?? ''), ...(props && Object.keys(props).length ? { props: { ...props } } : {}) };
}

// the sections a card holding a component adds to its edit card (contract.cardSectionListGet):
//   its values    its view, when the component draws its blocks in views (expose.blockViewList:
//                 view= of its props), and one field per value, when the component offers its data
//                 value by value (expose.dataFields: { fieldList, valueListGet(data), rawWithValue(data,
//                 id, text) }); each typed is written into the draft as the component writes it, one
//                 step per field. A field of kind enum (valueList, valueLabels: a property of how it is
//                 drawn, a time format) is a choice
//   its kind      a component standing in a family (expose.meta.family: Meeting › Instance › Zoom):
//                 one choice per level under its root, its siblings there; one chosen switches the
//                 card to that component, its data kept (store.nodeCompSwitch). A tag of before
//                 (meta.isListed false) says its new one, and gives it (main/comp-doc/registry/comp-family.js)
//   its entries   a component whose data is entries in an order of its own (expose.dataFields.entries:
//                 a meeting card's): one field each, in their order, dragged to another place, taken away
//                 by the button beside it, one added by Add an entry (a name given it, typed on the card)
//   its data      the text of its data, as a block of it holds it in a document, and where it lies
//                 (card-diagram-impl.md#cards-in-asset-items): in the diagram (Move into an asset item:
//                 an item the diagram manages on Save), waiting to be an item (Keep it inline), in an
//                 item the diagram manages (its text: written into the item on Save), or in an item kept
//                 elsewhere, a link (its reference; Copy it into this diagram). A link offers no values:
//                 it is changed where it is kept
// definition: the component's, as the page resolves it (null: a component the page lacks);
// compFamilyListGet(): [{ tagName, meta }] the components of the page in a family, offered. Pure
export function cardCompSectionListBuild({ nodeId, node, store, change, definition, compFamilyListGet }) {
	const data = node.data ?? {};
	if (!data.comp) return [];
	const dataFields = definition?.expose?.dataFields;
	const viewList = cardCompViewListOf(definition);
	const label = definition?.expose?.meta?.label ?? data.comp;
	// where its data lies, and the data its component reads now (null while its item is not read)
	const home = store.assetHome ?? null;
	const hold = cardCompHoldOf(data, home);
	const shown = cardCompDataShownOf(data, home);
	const isValueEditable = hold !== 'link' && Boolean(shown);
	const dataNowOf = () => {
		const dataNow = store.nodeGet(nodeId)?.data ?? data;
		const shownNow = cardCompDataShownOf(dataNow, home) ?? { lang: 'yaml', raw: '' };
		return { raw: shownNow.raw, lang: shownNow.lang || 'yaml', ...(dataNow.props ?? {}) };
	};
	// a text of its data written: in the card, or kept to be written into its item on Save
	const rawWrite = (raw, groupKey) => {
		if (raw === null || raw === undefined) return false;
		const dataNow = store.nodeGet(nodeId)?.data ?? data;
		const option = groupKey ? { groupKey } : {};
		return cardCompReferenceOf(dataNow) ? store.nodeCompAssetDataSet(nodeId, { raw, lang: dataNowOf().lang }, option) : store.nodeCompDataSet(nodeId, { raw }, option);
	};
	const sectionList = [];
	const viewPropertyList = viewList.length ? [{
		id: 'comp-view', label: 'View', kind: 'enum', value: viewList.some(view => view.id === data.props?.view) ? data.props.view : '',
		values: ['', ...viewList.map(view => view.id)],
		valueLabels: { '': 'Default', ...Object.fromEntries(viewList.map(view => [view.id, view.label ?? view.id])) },
		set: (value) => change(() => {
			const props = cardCompPropsWithView(store.nodeGet(nodeId)?.data?.props, value);
			return store.nodeCompViewSet(nodeId, props, { isTile: cardCompViewIsTile(definition, props) });
		}),
	}] : [];
	// its kind, along its family (Meeting › Instance › Zoom), its data kept
	const meta = definition?.expose?.meta;
	if (meta?.family?.length && meta.familyLeaf && compFamilyListGet) {
		const levelList = compFamilySwitchLevelList({ tagName: data.comp, meta }, compFamilyListGet());
		const isFormer = meta.isListed === false;
		if (levelList.length || isFormer) {
			sectionList.push({
				id: 'comp-kind', label: 'Kind', isLead: true,
				note: isFormer && meta.tagNow
					? `${data.comp} is a name of before: the card is drawn as ${meta.tagNow}, which it may take (its data kept).`
					: 'Another of its kind, chosen here: the card keeps its data, which the other reads its way.',
				propertyList: levelList.map(level => ({
					id: `comp-kind-${level.index}`, label: level.label, kind: 'enum', value: level.valueId,
					values: level.optionList.map(option => option.id),
					valueLabels: Object.fromEntries(level.optionList.map(option => [option.id, option.label])),
					set: (value) => {
						const option = level.optionList.find(one => one.id === value);
						return Boolean(option) && change(() => store.nodeCompSwitch(nodeId, option.tagName));
					},
				})),
				actionList: isFormer && meta.tagNow ? [{ id: 'comp-kind-now', label: `Use ${meta.tagNow}`, act: () => change(() => store.nodeCompSwitch(nodeId, meta.tagNow)) }] : [],
			});
		}
	}
	if (dataFields?.fieldList?.length && isValueEditable) {
		const valueById = dataFields.valueListGet({ raw: shown.raw, lang: shown.lang || 'yaml', ...(data.props ?? {}) }) ?? {};
		sectionList.push({
			id: 'comp-values', label,
			note: 'Typed here, or where they stand on the card (a click on a value).',
			// a value typed, or a property chosen (kind enum: valueList, valueLabels; a time format)
			propertyList: [...viewPropertyList, ...dataFields.fieldList.map(field => ({
				id: `comp-field-${field.id}`, label: field.label, value: valueById[field.id] ?? '',
				...(field.kind === 'enum' && Array.isArray(field.valueList)
					? { kind: 'enum', values: field.valueList, valueLabels: field.valueLabels ?? {} }
					: { kind: 'text', placeholder: field.placeholder ?? '', isMultiline: field.isMultiline === true }),
				// the data as it is now (a value typed is a step of its own, after the ones before it)
				set: (value) => change(() => rawWrite(dataFields.rawWithValue(dataNowOf(), field.id, value), `comp-field:${nodeId}/${field.id}`)),
			}))],
			actionList: [],
		});
	}
	// its entries, in their order (expose.dataFields.entries)
	const entries = dataFields?.entries;
	if (entries && isValueEditable) {
		const write = rawWrite;
		const entryList = entries.listGet(dataNowOf()) ?? [];
		sectionList.push({
			id: 'comp-entries', label: entries.label ?? 'Entries',
			note: entryList.length ? 'In the order the card shows them: drag one to move it. A name is typed on the card (a click on it).' : 'None yet.',
			reorder: { move: (indexFrom, indexTo) => change(() => write(entries.rawWithMove(dataNowOf(), indexFrom, indexTo))) },
			propertyList: entryList.map(entry => ({
				id: `comp-entry-${entry.key}`, label: entry.label, kind: 'text', value: entry.value ?? '', placeholder: entry.placeholder ?? '',
				set: (value) => change(() => write(entries.rawWithValue(dataNowOf(), entry.key, value), `comp-entry:${nodeId}/${entry.key}`)),
				remove: () => change(() => write(entries.rawWithRemove(dataNowOf(), entry.key))),
				removeTitle: `Take ${entry.label} away`,
			})),
			actionList: [{ id: 'comp-entry-add', label: 'Add an entry', act: () => change(() => write(entries.rawWithAdd(dataNowOf()))) }],
		});
	}
	if (viewPropertyList.length && !(dataFields?.fieldList?.length && isValueEditable)) {
		sectionList.push({ id: 'comp-values', label, note: 'How the card draws it: the views of a block of it in a document.', propertyList: viewPropertyList, actionList: [] });
	}
	sectionList.push(cardCompDataSectionBuild({ nodeId, data, store, change, dataFields, definition, hold, shown, rawWrite }));
	return sectionList;
}

// the section Its data of a card: the text of its data and where it lies (cardCompSectionListBuild)
function cardCompDataSectionBuild({ nodeId, data, store, change, dataFields, definition, hold, shown, rawWrite }) {
	const home = store.assetHome ?? null;
	const reference = cardCompReferenceOf(data);
	const itemName = reference ? reference.itemId || reference.name : '';
	const label = dataFields ? 'Its data as text' : 'Its data';
	const modeNote = definition?.expose?.editModeList?.length && !dataFields ? ` ${data.comp} edits it in its own modes too: the buttons over the card.` : '';
	const textProperty = (lang, value) => ({ id: 'comp-raw', label: lang || 'yaml', kind: 'text', isMultiline: true, value, set: text => change(() => rawWrite(text, `comp-raw:${nodeId}`)) });
	const referenceProperty = { id: 'comp-ref', label: 'reference', kind: 'text', isMultiline: true, value: data.raw ?? '', set: value => change(() => store.nodeCompDataSet(nodeId, { raw: value }, { groupKey: `comp-ref:${nodeId}` })) };
	if (hold === 'link') {
		return {
			id: 'comp-data', label,
			note: `Shows the item ${itemName}, which this diagram does not manage: it is changed where it is managed. The card keeps a copy of it, taken on Save, drawn if the item is gone.`,
			propertyList: [referenceProperty],
			actionList: [{
				id: 'comp-link-copy', label: 'Copy it into this diagram',
				isDisabled: !shown, reason: shown ? '' : 'The item is not read yet, and the card keeps no copy of it.',
				act: () => change(() => store.nodeCompLinkCopy(nodeId, shown)),
			}],
		};
	}
	if (hold === 'managed') {
		return {
			id: 'comp-data', label,
			note: `Kept in the item ${itemName}, which this diagram manages: what is typed here is written into it on Save.${modeNote}`,
			propertyList: shown ? [textProperty(shown.lang, shown.raw)] : [],
			actionList: [],
		};
	}
	const isPending = hold === 'pending' || cardCompPendingOf(data) === CARD_ASSET_PENDING_CREATE;
	const moveReason = !home ? 'This diagram manages no items for its cards here.' : home.isAvailable ? '' : home.reason;
	return {
		id: 'comp-data', label,
		note: isPending
			? `Written in the diagram for now: on Save it becomes an item this diagram manages.${modeNote}`
			: `Written in the diagram, as a block of ${data.comp} holds it in a document, in ${data.lang ?? 'yaml'}.${modeNote}`,
		propertyList: [textProperty(data.lang ?? 'yaml', data.raw ?? '')],
		actionList: isPending
			? [{ id: 'comp-asset-keep', label: 'Keep it inline', act: () => change(() => store.nodeCompAssetMoveDrop(nodeId)) }]
			: [{ id: 'comp-asset-move', label: 'Move into an asset item', isDisabled: Boolean(moveReason), reason: moveReason, act: () => change(() => store.nodeCompAssetMove(nodeId)) }],
	};
}

// whether a card of this component with these props draws a tile (a view isTile: the icon of a code
// block), so the card is as wide as the tile (width auto). Without a view written, the first view
// of the list (the component's default where its place decides nothing)
export function cardCompViewIsTile(definition, props = {}) {
	const viewList = cardCompViewListOf(definition);
	const viewId = viewList.some(view => view.id === props?.view) ? props.view : viewList[0]?.id;
	return viewList.find(view => view.id === viewId)?.isTile === true;
}

// the views a block of a component is drawn in (expose.blockViewList: [{ id, label, description,
// isTile? }]), [] for one without
export function cardCompViewListOf(definition) {
	const list = definition?.expose?.blockViewList;
	return Array.isArray(list) ? list.filter(view => view && typeof view.id === 'string' && view.id) : [];
}

// a new card: the component of an entry, or none; as high as what the component draws, and as wide
// as it when it draws a tile (entry.isTile)
export const CARD_COMP_WIDTH = 240;
export function cardCompNodeCreate(idNext, entry = null) {
	return {
		id: idNext(entry ? cardCompSlashNameOf(entry.compName) || 'comp' : 'comp'),
		renderer: { type: CARD_COMP_TYPE },
		size: { width: entry?.isTile ? 'auto' : entry?.sizeDefault?.width ?? CARD_COMP_WIDTH, height: 'auto' },
		data: cardCompDataOf(entry),
		handles: [
			{ id: 'in', direction: 'in', anchor: { side: 'left' } },
			{ id: 'out', direction: 'out', anchor: { side: 'right' } },
		],
	};
}
