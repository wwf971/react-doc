// A node its holder has asked to make and has not seen made (card-diagram-impl.md#what-the-holder-is-making).
// Pure. A holder writing its things at once (a diagram whose holder writes at once) draws what it is
// making as soon as it is asked, before the write answers, so a set of things made together appears
// together; the node says it is not made yet, and, once the holder gives up waiting or the write is
// refused, why, with what may be done about it:
//
//   pending: { state, message?, actionList?: [{ id, label, title?, isDanger? }] }
//
//   making        asked, not answered yet: drawn a little faded, a turning mark
//   unconfirmed   no answer in the time its holder waits: it may be made or not; greyed out, dashed
//   failed        refused, or something it needs was not made: greyed out, dashed in the color of an error
//
// actionList: what the holder offers (Check again, Try again, Discard), drawn on the node as buttons,
// a click answered by the holder (config.nodePendingAction(nodeId, actionId)). The node is not moved,
// resized, selected or joined by a line meanwhile, and what it holds takes no pointer: it is not
// there yet. The holder takes it away (made: drawn as its thing; discarded: gone).
export const NODE_PENDING_STATE_LIST = ['making', 'unconfirmed', 'failed'];

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// the pending state of a node as written, checked: { state, message, actionList }. Throws on a value
// that is not one
export function nodePendingRead(pending, id = 'node') {
	if (!isObject(pending)) throw new Error(`${id}.pending is { state, message?, actionList? }.`);
	if (!NODE_PENDING_STATE_LIST.includes(pending.state)) throw new Error(`${id}.pending.state is one of ${NODE_PENDING_STATE_LIST.join(', ')}.`);
	if (pending.message !== undefined && typeof pending.message !== 'string') throw new Error(`${id}.pending.message is a text.`);
	if (pending.actionList !== undefined && !Array.isArray(pending.actionList)) throw new Error(`${id}.pending.actionList is a list.`);
	const actionList = (pending.actionList ?? []).map((action, index) => {
		if (!isObject(action) || typeof action.id !== 'string' || !action.id || typeof action.label !== 'string') throw new Error(`${id}.pending.actionList[${index}] is { id, label, title?, isDanger? }.`);
		return { id: action.id, label: action.label, title: typeof action.title === 'string' ? action.title : '', isDanger: action.isDanger === true };
	});
	return { state: pending.state, message: pending.message ?? '', actionList };
}

// the words said on a node pending, when its holder says none
export const NODE_PENDING_WORDS = { making: 'Being made…', unconfirmed: 'Not confirmed yet', failed: 'Not made' };
