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
// on the empty canvas does (making a box, picking files) as if it were done to the card.
export const CREATE_TARGET_KIND_DEFAULT_LIST = Object.freeze(['canvas']);

// the kind of what the panel is about ('canvas' when it is about nothing)
export function createTargetKindOf(target) {
	return target?.kind ?? 'canvas';
}

// whether an entry a host gives is offered for the target
export function createActionIsForTarget(action, target) {
	const kindList = Array.isArray(action?.targetKindList) ? action.targetKindList : CREATE_TARGET_KIND_DEFAULT_LIST;
	return kindList.includes(createTargetKindOf(target));
}

// the entries of a host's list offered for the target
export function createActionListForTarget(actionList, target) {
	return (actionList ?? []).filter(action => createActionIsForTarget(action, target));
}
