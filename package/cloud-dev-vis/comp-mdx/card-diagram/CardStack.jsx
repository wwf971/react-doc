import { useContext, useEffect, useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { ViewportPortal } from '@xyflow/react';
import { FoldVertical, Rows3, UnfoldVertical } from '../../../../main/frontend/UICommon.js';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { CellField } from '../../../../main/comp-doc/cell/CellField.jsx';
import { CellValue } from '../../../../main/comp-doc/cell/CellValue.jsx';
import { DiagramRenderContext } from './DiagramRender.jsx';
import { cardIconToken } from './CardIconToken.jsx';
import { cardIconTextStrip } from './CardIconTokenData.js';
import { HEIGHT_FULL_WORDS } from './DiagramNodeResize.js';
import { CONTAIN_FOOTER_HEIGHT } from './DiagramContainFooter.js';
import { ContainFooter, ContainFooterAdd } from './ContainFooter.jsx';

// A stack (card-diagram-impl.md#a-container): a container of the base series. The cards dragged into
// it stay cards of the diagram (edited, selected and connected as ever) and stand in it one under
// another, side by side or in a grid (direction, columnCount), each as wide as its cell; the engine places them (DiagramERData.js: containPlace) from what
// the node holds (contain.nodeIdList, in that order) and how this kind lays them out (containLayoutOf).
// Its box follows the four size modes of every node: its own size (as wide as its widest card, as
// high as all of them), a width (its height follows), a height, a width and a height (what does not
// fit its body is clipped, and scrolls under the wheel; its reader may see it at its full height, the
// reader's alone). The editable counterpart of the scrolling stack of the switch layer (scene-stack),
// which holds scenes and cards in its own drawing, read only: the same look (a frame in a tone, a
// title bar), the same words for its height (HEIGHT_FULL_WORDS).
//
// Where it is drawn, it reads how it was placed from the canvas model of its diagram (the render
// context's canvasStore: containPlaced, and on a canvas containScrollBy, containHeightFullSet); a
// drawing without a canvas (DiagramStatic.jsx, a scene of the switch layer drawn still) gives it what
// that drawing placed, read only.
//
//   data     title (a cell text: words and icons, typed where it stands), tone, gap, direction
//            (column, the default; row; grid), columnCount (a grid: 2 when absent), isCountHidden (true:
//            the title bar says no count, for a stack whose cards are the parts of one thing, not many alike)
//   contain  { nodeIdList, footer? }: the nodes it holds, in the order they are read (written by the
//            editor: a card dropped on it goes in at the place marked, dragged out of it is a node of
//            its own again); its footer, a strip across its bottom whatever its layout, a message
//            typed where it stands (ContainFooter.jsx, DiagramContainFooter.js)
export const CARD_STACK_INSET = { top: 40, right: 10, bottom: 10, left: 10 };
export const CARD_STACK_GAP = 8;
const CARD_STACK_HEIGHT_EMPTY = 56;
export const cardStackToneList = ['slate', 'blue', 'teal', 'green', 'amber', 'red', 'violet'];

// the size modes in the words of a container (DiagramNodeResize.js: the four of every node)
export const CARD_STACK_SIZE_MODE_LIST = [
	{ id: 'fit', label: 'Its own size', note: 'As wide as its widest card, as high as all of them; a handle dragged gives it a size.' },
	{ id: 'wrap', label: 'A width, its height follows', note: 'Its cards take its width; it grows as they are added.' },
	{ id: 'tall', label: 'A height, its width follows', note: 'As wide as its widest card; what does not fit scrolls under the wheel.' },
	{ id: 'box', label: 'A width and a height', note: 'Its cards take its width; what does not fit scrolls under the wheel.' },
];

// how it lays out what it holds: one under another (the default), side by side, or in a grid
export const cardStackDirectionList = ['column', 'row', 'grid', 'free'];
export const CARD_STACK_DIRECTION_LABEL = { column: 'One under another', row: 'Side by side', grid: 'A grid', free: 'Where each is put' };

export function cardStackNormalize(data) {
	if (data.title !== undefined && typeof data.title !== 'string') throw new Error('The title of a stack is text.');
	if (data.direction !== undefined && !cardStackDirectionList.includes(data.direction)) throw new Error(`A stack lays out its cards as ${cardStackDirectionList.join(', ')}.`);
	if (data.columnCount !== undefined && !(Number.isInteger(data.columnCount) && data.columnCount >= 1)) throw new Error('The columns of a stack in a grid are a whole number, 1 or more.');
	if (data.tone !== undefined && !cardStackToneList.includes(data.tone)) throw new Error(`The tone of a stack is one of ${cardStackToneList.join(', ')}.`);
	if (data.gap !== undefined && (typeof data.gap !== 'number' || !(data.gap >= 0))) throw new Error('The gap of a stack is a number of pixels, 0 or more.');
	if (data.isCountHidden !== undefined && typeof data.isCountHidden !== 'boolean') throw new Error('isCountHidden of a stack is true or false.');
	return data;
}

// how it lays out what it holds, for the engine (contract.containLayoutOf)
export const cardStackLayoutOf = data => ({ direction: data.direction ?? 'column', columnCount: data.columnCount ?? 2, inset: CARD_STACK_INSET, gap: data.gap ?? CARD_STACK_GAP, heightEmpty: CARD_STACK_HEIGHT_EMPTY });

// a search finds a stack by its title or the message of its footer (what it holds is found as the
// cards they are)
export function cardStackSearchMatch(node, helper) {
	const isFound = helper.test(cardIconTextStrip(node.data?.title ?? '')) || helper.test(cardIconTextStrip(node.contain?.footer?.text ?? ''));
	return isFound ? { partList: [], childList: [], isWhole: true } : null;
}

// ---------- what every container card draws (card-diagram-impl.md#a-container) ----------
// A kind of another series that is a container (contract.containLayoutOf) draws its own frame and
// title, and takes these for what the engine does with what it holds: the wheel scrolling it, the
// line saying where a card dragged over it would go, the track of its scroll.

// what does not fit a container scrolls under the wheel; the wheel over a card it holds scrolls it
// too (DiagramRender.jsx). rootRef: the element of its card
export function useContainWheel(rootRef, nodeId, canvasStore) {
	useEffect(() => {
		const element = rootRef.current;
		if (!element || !canvasStore?.containScrollBy) return undefined;
		const onWheel = (event) => {
			if (event.ctrlKey || !canvasStore.containScrollBy(nodeId, event.deltaY)) return;
			event.preventDefault();
			event.stopPropagation();
		};
		element.addEventListener('wheel', onWheel, { passive: false });
		return () => element.removeEventListener('wheel', onWheel);
	}, [canvasStore, nodeId]); // eslint-disable-line react-hooks/exhaustive-deps
}

// a card dragged over a container: where it would go, a line between the cards (the editor's mark:
// index): across, between two cards one under another; upright, before a card side by side or in a
// grid. In the coordinates of the diagram, drawn over every node (the viewport portal of the
// canvas), so the card dragged never covers it. gap: the gap of its layout
export const ContainDropLine = observer(function ContainDropLine({ nodeId, editor, gap = CARD_STACK_GAP }) {
	const { canvasStore } = useContext(DiagramRenderContext);
	const store = editor?.store;
	const placed = canvasStore?.containPlaced?.get(nodeId) ?? null;
	const take = store?.nodeTakeMarkGet(nodeId) ?? null;
	// laid out freely, there is no line between cards: the card dragged stands where it will
	if (!take?.isContain || take.reason || !placed || placed.direction === 'free') return null;
	const slotList = placed.slotList.filter(slot => slot.id !== store.interaction?.nodeId);
	const clampY = y => Math.max(placed.bodyTop, Math.min(placed.bodyTop + placed.bodyHeight, y));
	let line;
	if (!slotList.length) line = { isAcross: true, x: placed.bodyLeft, y: placed.bodyTop + 4, length: placed.innerWidth };
	else {
		const index = Math.min(take.index ?? slotList.length, slotList.length);
		if (placed.direction === 'column') {
			const y = index < slotList.length ? slotList[index].y - gap / 2 : slotList[slotList.length - 1].y + slotList[slotList.length - 1].height + gap / 2;
			line = { isAcross: true, x: placed.bodyLeft, y: clampY(y), length: placed.innerWidth };
		} else {
			const slot = slotList[Math.min(index, slotList.length - 1)];
			const x = index < slotList.length ? slot.x - gap / 2 : slot.x + slot.width + gap / 2;
			line = { isAcross: false, x, y: clampY(slot.y), length: Math.max(12, Math.min(slot.y + slot.height, placed.bodyTop + placed.bodyHeight) - clampY(slot.y)) };
		}
	}
	return <ViewportPortal><span className={`doc-card-stack-drop${line.isAcross ? '' : ' is-upright'}`} style={line.isAcross ? { top: line.y, left: line.x, width: line.length } : { left: line.x, top: line.y, height: line.length }} aria-hidden="true" /></ViewportPortal>;
});

// a thin track on the right edge of a container that scrolls: how much of what it holds is in view
export const ContainScrollTrack = observer(function ContainScrollTrack({ nodeId }) {
	const { canvasStore } = useContext(DiagramRenderContext);
	const placed = canvasStore?.containPlaced?.get(nodeId) ?? null;
	if (!placed || !(placed.scrollMax > 0)) return null;
	const top = (placed.scroll / (placed.contentHeight || 1)) * 100;
	const height = (placed.bodyHeight / (placed.contentHeight || 1)) * 100;
	return <span className="doc-card-stack-scroll" aria-hidden="true"><span style={{ top: `${top}%`, height: `${height}%` }} /></span>;
});

export const CardStack = observer(function CardStack({ node, editor, nodeId }) {
	const { config, canvasStore } = useContext(DiagramRenderContext);
	const rootRef = useRef(null);
	// its title is a label of a canvas: words and icons, typed as every label is, no styles of words yet
	const cell = useCell({ tokenList: [cardIconToken], tokenIdList: [], isStyled: false, config });
	const store = editor?.store;
	const content = store?.nodeGet(nodeId)?.data ?? node.data;
	const isEditable = Boolean(editor) && !editor.isLocked && !store.isStructureFixed && !node.isDerived;
	const heldList = (store ? store.nodeGet(nodeId)?.contain?.nodeIdList : node.contain?.nodeIdList) ?? [];
	const placed = canvasStore?.containPlaced?.get(nodeId) ?? null;
	const inset = node.contain?.layout.inset ?? CARD_STACK_INSET;
	const gap = node.contain?.layout.gap ?? CARD_STACK_GAP;
	// its footer: the draft's in the editor (shown as it is typed), else as read
	const footer = store ? store.containFooterGet(nodeId) : node.contain?.footer ?? null;
	const footerHeight = node.contain?.layout.footerHeight ?? CONTAIN_FOOTER_HEIGHT;
	const isSelected = Boolean(store) && store.selection?.nodeId === nodeId;
	// its reader: a height given seen at its full height, or at that height again (never in the
	// editor, where its box is the author's; not where it is drawn still)
	const heightWords = !editor && canvasStore?.containHeightFullSet && placed?.isHeightGiven && (placed.isHeightFull || placed.scrollMax > 0)
		? (placed.isHeightFull ? HEIGHT_FULL_WORDS.toGiven : HEIGHT_FULL_WORDS.toFull) : null;
	// what does not fit scrolls under the wheel; the wheel over a card it holds scrolls it too
	useContainWheel(rootRef, nodeId, canvasStore);
	const select = isEditable ? () => editor.select(nodeId) : undefined;
	const commit = (text) => editor.change(() => store.nodeDataSet(nodeId, ['title'], text.trim() ? text : undefined));
	return (
		// as high as the engine placed it (its cards, or its height given): its node's height is not its
		// content's, since what it holds is drawn over it, not in it
		<div ref={rootRef} className={`doc-card-stack${isEditable ? ' is-editable' : ''}`} data-node-id={nodeId} data-tone={content.tone ?? 'slate'} style={{ '--doc-card-stack-inset-top': `${inset.top}px`, '--doc-card-stack-inset-bottom': `${inset.bottom}px`, ...(placed ? { height: placed.height } : {}) }}>
			<div className="doc-card-stack-title" onClickCapture={select}>
				<Rows3 size={13} aria-hidden="true" className="doc-card-stack-icon" />
				{isEditable
					? <CellField as="span" className="doc-card-stack-title-text nodrag nopan" cell={cell} value={content.title ?? ''} isEditable onCommit={commit} fieldKey={`diagram-stack-title:${nodeId}`} ariaLabel="The title of the stack" placeholder="Title" />
					: <span className="doc-card-stack-title-text"><CellValue cell={cell} text={content.title ?? ''} /></span>}
				{heldList.length && !content.isCountHidden ? <span className="doc-card-stack-count">{heldList.length}</span> : null}
				{heightWords ? (
					<button type="button" className="doc-card-stack-height nodrag nopan" title={heightWords.title} aria-label={heightWords.label} aria-pressed={placed.isHeightFull}
						onPointerDown={event => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); canvasStore.containHeightFullSet(nodeId, !placed.isHeightFull); }}>
						{placed.isHeightFull ? <FoldVertical size={13} aria-hidden="true" /> : <UnfoldVertical size={13} aria-hidden="true" />}
					</button>
				) : null}
			</div>
			{heldList.length === 0 && isEditable ? <div className="doc-card-stack-empty">Drag cards here</div> : null}
			<ContainScrollTrack nodeId={nodeId} />
			{footer ? <ContainFooter nodeId={nodeId} footer={footer} height={footerHeight} editor={editor} isEditable={isEditable} config={config} onSelect={select} /> : null}
			{!footer && isEditable && isSelected && placed ? <ContainFooterAdd nodeId={nodeId} editor={editor} box={placed} /> : null}
			<ContainDropLine nodeId={nodeId} editor={editor} gap={gap} />
		</div>
	);
});
