import { useContext } from 'react';
import { observer } from 'mobx-react-lite';
import { Group } from '../../../../main/frontend/UICommon.js';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { CellField } from '../../../../main/comp-doc/cell/CellField.jsx';
import { CellValue } from '../../../../main/comp-doc/cell/CellValue.jsx';
import { DiagramRenderContext } from './DiagramRender.jsx';
import { cardIconToken } from './CardIconToken.jsx';
import { cardIconTextStrip } from './CardIconTokenData.js';
import { selectKeyOfNode } from './DiagramSelect.js';

// A group (card-diagram-impl.md#groups): things of a diagram held together by membership (group.nodeIdList
// of its node, other groups among them), each keeping its own place. Hidden (the default), nothing of it
// is drawn while it is read, nor while it is edited and not selected; its frame shown (group.isFrameShown),
// its frame and its name are drawn always, the name taking the pointer (a click selects the group, a
// drag moves it). Either way its box takes no pointer, so what it holds is reached through it as ever. Selected, it is framed on its box (as every node selected is) and shows its name
// over its top left corner, typed where it stands (the cell editing kit), with how many things it holds;
// that chip is what drags it, and everything in it with it.
//
// Its box is one of two size modes (DiagramNodeResize.js, in its own words): around what it holds (fit:
// no size written, the box derived from theirs as the engine places it) or a box of its own (box: its
// place and size written, resized by its handles; what it holds may stand partly or wholly out of it,
// and is never resized with it).
//
//   data    name (a cell text: words and icons; empty: the grey word Group)
//   group   { nodeIdList, padding? }: what it holds; the room around them of a box derived from them
export const GROUP_TYPE = 'group';
export const GROUP_NAME_DEFAULT = 'Group';

export const GROUP_SIZE_MODE_LIST = [
	{ id: 'fit', label: 'Around what it holds', note: 'Its box follows what it holds: nothing to resize.' },
	{ id: 'box', label: 'A box of its own', note: 'Its place and size are its own; what it holds may stand partly or wholly out of it, and is not resized with it.' },
];

export function groupNormalize(data) {
	if (data.name !== undefined && typeof data.name !== 'string') throw new Error('The name of a group is text.');
	return data;
}

// a search finds a group by its name (what it holds is found as the things they are)
export function groupSearchMatch(node, helper) {
	return helper.test(cardIconTextStrip(node.data?.name ?? '')) ? { partList: [], childList: [], isWhole: true } : null;
}

// the name of a group in words, the grey default where it has none
export function groupNameOf(node) {
	const name = cardIconTextStrip(node?.data?.name ?? '').trim();
	return { name: name || GROUP_NAME_DEFAULT, isNameDefault: !name };
}

export const GroupCard = observer(function GroupCard({ node, editor, nodeId }) {
	const { config } = useContext(DiagramRenderContext);
	// its name is a label of a canvas: words and icons, typed as every label is
	const cell = useCell({ tokenList: [cardIconToken], tokenIdList: [], isStyled: false, config });
	const store = editor?.store;
	const written = store?.nodeGet(nodeId) ?? node;
	const isFrameShown = written.group?.isFrameShown === true;
	// shown, its frame and its name, whoever reads it
	const frame = isFrameShown ? (
		<span className="doc-vis-group-label" title={store ? 'Click to select the group; drag to move it and everything in it' : undefined}>
			<Group size={11} aria-hidden="true" className="doc-vis-group-icon" />
			<span className="doc-vis-group-label-name" {...(written.data?.name ? {} : { 'data-default': true })}><CellValue cell={cell} text={written.data?.name || GROUP_NAME_DEFAULT} /></span>
		</span>
	) : null;
	if (!store) return <div className={`doc-vis-group${isFrameShown ? ' is-frame-shown' : ''}`} data-node-id={nodeId} aria-hidden={isFrameShown ? undefined : 'true'}>{frame}</div>;
	const selection = store.selection;
	const isSelected = (selection?.nodeId === nodeId && !selection.connectionId) || store.selectManyHas(selectKeyOfNode(nodeId));
	if (!isSelected) return <div className={`doc-vis-group${isFrameShown ? ' is-frame-shown' : ''}`} data-node-id={nodeId} aria-hidden={isFrameShown ? undefined : 'true'}>{frame}</div>;
	const count = written.group?.nodeIdList?.length ?? 0;
	const isEditable = !editor.isLocked && !store.isStructureFixed && !node.isDerived;
	const commit = (text) => editor.change(() => store.nodeDataSet(nodeId, ['name'], text.trim() ? text : undefined));
	return (
		<div className={`doc-vis-group is-selected${isFrameShown ? ' is-frame-shown' : ''}`} data-node-id={nodeId}>
			<div className="doc-vis-group-chip" title="Drag to move the group and everything in it">
				<Group size={12} aria-hidden="true" className="doc-vis-group-icon" />
				{isEditable
					? <CellField as="span" className="doc-vis-group-name nodrag nopan" cell={cell} value={written.data?.name ?? ''} isEditable onCommit={commit} fieldKey={`diagram-group-name:${nodeId}`} ariaLabel="The name of the group" placeholder={GROUP_NAME_DEFAULT} />
					: <span className="doc-vis-group-name"><CellValue cell={cell} text={written.data?.name || GROUP_NAME_DEFAULT} /></span>}
				<span className="doc-vis-group-count" title={`${count} ${count === 1 ? 'thing' : 'things'} in it`}>{count}</span>
			</div>
		</div>
	);
});
