import { LoaderCircle, TriangleAlert } from '../../../../main/frontend/UICommon.js';
import { NODE_PENDING_WORDS } from './DiagramNodePending.js';

// What a node its holder is making says of itself (DiagramNodePending.js, card-diagram-impl.md#what-the-holder-is-making):
// a mark over its top left corner, inside it, at the size of the screen whatever the zoom: a turning
// mark while it is made, else a warning; what the holder says of it; the buttons of what the holder
// offers (onAction(actionId)). The rest of the node is drawn faded or greyed out by DiagramVisualEdit.css
// ([data-pending]).
export function DiagramNodePendingMark({ pending, onAction }) {
	const stop = (event) => event.stopPropagation();
	const text = pending.message || NODE_PENDING_WORDS[pending.state];
	return (
		<div className="doc-vis-pending-mark nodrag nopan" data-state={pending.state} role="status" title={text}
			onPointerDown={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop}>
			{pending.state === 'making' ? <LoaderCircle size={12} className="doc-spin" aria-hidden="true" /> : <TriangleAlert size={12} aria-hidden="true" />}
			<span className="doc-vis-pending-text">{text}</span>
			{onAction ? pending.actionList.map((action) => (
				<button key={action.id} type="button" className="doc-vis-pending-action" title={action.title || action.label} {...(action.isDanger ? { 'data-danger': '' } : {})}
					onClick={(event) => { event.stopPropagation(); onAction(action.id); }}>{action.label}</button>
			)) : null}
		</div>
	);
}
