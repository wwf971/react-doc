// What the create panel is about: its target (card-diagram-impl.md#actions-and-states-of-the-create-panel).
// Pure. The panel of a double-click on the empty canvas (or the bar's +) has none, which is the
// canvas; the panel of a right-click is about what was clicked:
//
//   { kind: 'canvas', position }                    the empty canvas
//   { kind: 'node', nodeId, position }              a node
//   { kind: 'line', connectionId, position }        a line
//   { kind: 'selection', position, label }          many things selected at once
//   (a feature may name kinds of its own: a parametric group, { kind: 'group', groupId })
//
// **An entry of the panel is offered only for what it acts on.** The engine and the features build
// their entries for the target they are given (createActionListGet(target)); a host gives one list for
// the whole diagram (config.createActionList), and each of its entries says what it is for:
// targetKindList, the kinds of target above, ['canvas'] when it says nothing, since an action of the
// create panel makes something at a place. So a right-click on a card never offers what a double-click
// on the empty canvas does (making a box, picking files) as if it were done to the card. An entry may
// narrow it further to the things it acts on, targetIs(target, editor) (a host whose cards are of several
// sorts: a step of a pipeline is moved, its column is not; editor: the editor asking, its draft).
//
// **What a right-click opens.** The panel of a right-click opens when something is offered for what
// was clicked: an entry of the engine or of a feature, or an entry of the host made for it, one naming
// that kind in its targetKindList (createActionListMadeFor). An entry saying nothing is of the panel of
// a double-click, and opens no panel of a right-click by itself: the empty canvas of a document has a
// menu only where something is meant for a right-click there.
export const CREATE_TARGET_KIND_DEFAULT_LIST = Object.freeze(['canvas']);

// the kind of what the panel is about ('canvas' when it is about nothing)
export function createTargetKindOf(target) {
	return target?.kind ?? 'canvas';
}

// whether an entry a host gives is offered for the target: of its kind, and, where the entry narrows
// it, one of the things it acts on
export function createActionIsForTarget(action, target, editor) {
	const kindList = Array.isArray(action?.targetKindList) ? action.targetKindList : CREATE_TARGET_KIND_DEFAULT_LIST;
	if (!kindList.includes(createTargetKindOf(target))) return false;
	return typeof action?.targetIs !== 'function' || Boolean(action.targetIs(target ?? { kind: 'canvas' }, editor));
}

// the entries of a host's list offered for the target. An entry that cannot be done there now says why
// (reasonGet(target, editor): a reason, or nothing): it is listed greyed out with it, never hidden
export function createActionListForTarget(actionList, target, editor) {
	return (actionList ?? []).filter(action => createActionIsForTarget(action, target, editor)).map((action) => {
		const reason = typeof action.reasonGet === 'function' ? action.reasonGet(target ?? { kind: 'canvas' }, editor) : '';
		return reason ? { ...action, isDisabled: true, reason, start: () => undefined } : action;
	});
}

// the entries of a host's list made for a right-click on the target: offered for it, listed (not
// isHidden), and naming its kind themselves. Any of them opens the panel of a right-click
export function createActionListMadeFor(actionList, target, editor) {
	const kind = createTargetKindOf(target);
	return createActionListForTarget(actionList, target, editor).filter(action => !action.isHidden && Array.isArray(action.targetKindList) && action.targetKindList.includes(kind));
}
