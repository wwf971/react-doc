import { useContext } from 'react';
import { observer } from 'mobx-react-lite';
import { ViewportPortal } from '@xyflow/react';
import { Plus } from '../../../../main/frontend/UICommon.js';
import { StoreContext } from '../../../../main/frontend/src/store/context.js';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { CellField } from '../../../../main/comp-doc/cell/CellField.jsx';
import { CellValue } from '../../../../main/comp-doc/cell/CellValue.jsx';
import { cardIconToken } from './CardIconToken.jsx';
import { containFooterFieldKey } from './DiagramContainFooter.js';

// The footer of a container drawn (card-diagram-impl.md#the-footer-of-a-container), by its mode:
// the kind of the container places it in the room the engine kept at the bottom of its box (the
// height of its layout's footerHeight), so it reads the same in every kind of container.
//
//   ContainFooter      the strip: a message (mode text) read, or typed where it stands in the
//                      editor (a cell of the cell editing kit: words and icons, no styles of words,
//                      as every label of a canvas); a click on it selects the container
//   ContainFooterAdd   on a container selected in the editor that has none: a + under the middle of
//                      its bottom edge (box: where the container is placed, in the coordinates of the
//                      diagram), drawn over the canvas (its viewport portal: a node's content is cut
//                      at its box, and the frame of what is selected runs along the edge); an empty
//                      footer whose words are then typed
// A right-click on it is a right-click on the container (its menu adds or removes the footer).
//
// props: { nodeId, footer ({ mode, text }), height, editor, isEditable, config, onSelect }
export const ContainFooter = observer(function ContainFooter({ nodeId, footer, height, editor, isEditable, config, onSelect }) {
	const cell = useCell({ tokenList: [cardIconToken], tokenIdList: [], isStyled: false, config });
	const commit = text => editor.change(() => editor.store.containFooterSet(nodeId, { mode: 'text', text }));
	return (
		<div className={`doc-contain-footer${footer.text ? '' : ' is-empty'}`} data-mode={footer.mode} data-search-part="footer" style={{ height }} onClickCapture={onSelect}>
			{isEditable
				? <CellField as="span" className="doc-contain-footer-text nodrag nopan" cell={cell} value={footer.text} isEditable onCommit={commit} fieldKey={containFooterFieldKey(nodeId)} ariaLabel="The footer of the container" placeholder="A message" />
				: <span className="doc-contain-footer-text"><CellValue cell={cell} text={footer.text} /></span>}
		</div>
	);
});

export function ContainFooterAdd({ nodeId, editor, box }) {
	const cellStore = useContext(StoreContext)?.cellStore;
	const add = (event) => {
		event.stopPropagation();
		if (editor.containFooterAdd) { editor.containFooterAdd(nodeId); return; }
		let isAdded = false;
		editor.change(() => { isAdded = editor.store.containFooterAdd(nodeId); });
		if (isAdded) cellStore?.fieldOpen(containFooterFieldKey(nodeId), '');
	};
	return (
		<ViewportPortal>
			<button type="button" className="doc-contain-footer-add nodrag nopan" style={{ left: box.x + box.width / 2, top: box.y + box.height }} title="Add a footer: a message at its bottom, typed where it stands" aria-label="Add a footer"
				onPointerDown={event => event.stopPropagation()} onClick={add}>
				<Plus size={11} aria-hidden="true" /><span>Footer</span>
			</button>
		</ViewportPortal>
	);
}
