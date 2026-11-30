import { compHoldLetGo, compHoldTake, compHoldTakeReasonGet } from '../../../../main/comp-doc/registry/comp-expose.js';
import { CARD_COMP_TYPE, CARD_COMP_WIDTH, cardCompSlashNameOf } from './CardCompData.js';
import { CARD_ASSET_CACHE_KEY, CARD_ASSET_PENDING_KEY, cardCompDataShownOf, cardCompDataWith } from './CardCompAssetHome.js';

// A card holding a component that holds others (card-diagram-impl.md#a-node-holding-others): the kind
// card-comp answers the contract of a holder (DiagramNodeTake.js) through the component registry of the
// page. Its component says what it takes and lets go (expose.hold:
// main/doc_page_impl_mdx_comp.md#a-component-holding-others); a card dropped on it is a block of a
// document, { comp, lang, raw, props }, what a card holding a component writes in its data. The engine
// and this file know no component: a weekly timetable taking a meeting is all the timetable's.

// the block a card holds, as a block of a document holds it: the data its component reads, wherever it
// lies (in the card, or in an item: what a holder holds is the data, never a reference to it); null for
// an empty card, or one whose item is not read yet. home: where the items of the cards lie
// (CardCompAssetHome.js)
export function cardCompBlockOf(node, home = null) {
	const data = node?.data ?? {};
	if (node?.renderer?.type !== CARD_COMP_TYPE || !data.comp) return null;
	const shown = cardCompDataShownOf(data, home);
	if (!shown) return null;
	return { comp: data.comp, lang: shown.lang || 'yaml', raw: shown.raw, ...(data.props && Object.keys(data.props).length ? { props: { ...data.props } } : {}) };
}

// the data of a card as its component reads it ({ raw, lang, ...props }: what expose.hold is given);
// null while the item it names is not read
function compDataOf(node, home) {
	const data = node.data ?? {};
	const shown = cardCompDataShownOf(data, home);
	return shown ? { raw: shown.raw, lang: shown.lang || 'yaml', ...(data.props ?? {}) } : null;
}

// the holder's data with what its component answered ({ raw, props? }): in the card, or to be written
// into the item it names (assetPending)
function holderDataWith(node, result, home) {
	const shown = cardCompDataShownOf(node.data ?? {}, home);
	const data = cardCompDataWith(node.data ?? {}, { lang: shown?.lang, raw: result.raw });
	if (result.props !== undefined) data.props = result.props;
	return data;
}

function homeOf(editor) {
	return editor?.store?.assetHome ?? null;
}

// what a holder is told besides the block: how to read the components of the page (the time of what
// it is given), and the preferences of a package, resolved as the card's component would be
function holdContextOf(editor) {
	return {
		compDefinitionGet: (name) => editor?.compDefinitionGet?.(name) ?? null,
		packageConfigGet: (name) => editor?.packageConfigGet?.(name) ?? {},
	};
}

// the holder's definition: a card holding a component that holds, else null
function holderDefinitionOf(holder, editor) {
	const data = holder?.data ?? {};
	if (holder?.renderer?.type !== CARD_COMP_TYPE || !data.comp || !compDataOf(holder, homeOf(editor))) return null;
	const definition = editor?.compDefinitionGet?.(data.comp) ?? null;
	return definition?.expose?.hold ? definition : null;
}

// contract.nodeTakeReasonGet of card-comp: undefined when its component holds nothing; else '' or why not
export function cardCompTakeReasonGet({ holder, dropped, editor }) {
	const definition = holderDefinitionOf(holder, editor);
	if (!definition) return undefined;
	const block = cardCompBlockOf(dropped, homeOf(editor));
	if (!block) return dropped?.renderer?.type === CARD_COMP_TYPE && dropped.data?.comp ? 'its data is not read yet' : 'it holds the cards of components';
	return compHoldTakeReasonGet(definition, compDataOf(holder, homeOf(editor)), block, holdContextOf(editor)) ?? undefined;
}

// contract.nodeTake of card-comp: the holder's data with the dropped card's block in it
export function cardCompTake({ holder, dropped, editor }) {
	const definition = holderDefinitionOf(holder, editor);
	const home = homeOf(editor);
	const block = cardCompBlockOf(dropped, home);
	if (!definition || !block) throw new Error(`${holder?.id} does not take ${dropped?.id ?? 'it'}.`);
	const result = compHoldTake(definition, compDataOf(holder, home), block, holdContextOf(editor));
	return holderDataWith(holder, result, home);
}

// what a card lets go of its held block of a key: { holderData, block }, or null when it lets nothing go
export function cardCompLetGo({ node, editor, key }) {
	const definition = holderDefinitionOf(node, editor);
	if (!definition) return null;
	const home = homeOf(editor);
	const result = compHoldLetGo(definition, compDataOf(node, home), key);
	if (!result) return null;
	return { holderData: holderDataWith(node, result, home), block: result.block };
}

// whether a card can let what it holds go: its component lets go (expose.hold.letGo)
export function cardCompIsReleasing(node, editor) {
	return Boolean(holderDefinitionOf(node, editor)?.expose?.hold?.letGo);
}

// the node a block let go becomes, without its id and its place: a card holding it, as wide as its
// component starts (expose.nodeSizeDefault), its lines to come by an in and an out handle
export function cardCompNodeOfBlock(block, definition) {
	return {
		idPrefix: cardCompSlashNameOf(block.comp) || 'comp',
		renderer: { type: CARD_COMP_TYPE },
		size: { width: definition?.expose?.nodeSizeDefault?.width ?? CARD_COMP_WIDTH, height: 'auto' },
		// the block as a document holds it: none of what the card it came from kept besides
		data: Object.fromEntries(Object.entries(block).filter(([key]) => key !== CARD_ASSET_PENDING_KEY && key !== CARD_ASSET_CACHE_KEY)),
		handles: [
			{ id: 'in', direction: 'in', anchor: { side: 'left' } },
			{ id: 'out', direction: 'out', anchor: { side: 'right' } },
		],
	};
}
