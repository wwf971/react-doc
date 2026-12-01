import { handleRoleAccepts } from './DiagramERData.js';
import { handleListOf } from './DiagramNodeHandle.js';

// A line let go on the empty canvas, a node made there for it (card-diagram-impl.md#a-line-let-go-where-nothing-takes-it).
//
// A new line drawn out of a handle and let go where no handle is opens the create panel at that
// place, offering only what can take the line: the kinds whose new node has a handle taking it, the
// cards of components and the objects of the page (a handle in and one out), and what the sources of
// the host answer for it. What is chosen is made there, moved so that its handle taking the line stands
// where the line was let go, and the line is drawn to it, in the step that made it.
//
// The rule is the handles' alone, read as every drop reads it (a handle's direction): the engine knows
// nothing of what a line means. A host saying more (what may follow what in its own model) says it in
// what its sources answer for a line (connectSearch), and may take the gesture whole (connectEmpty).
//
//   connect   { from: { nodeId, handleId }, position, roleList, fromPoint?, fromNode? }
//             what the panel is open for. position: where the line was let go, in units of the
//             canvas. roleList: the ends of the line a new node may take, the first preferred:
//             'target' when the handle the line leaves can send, 'source' when it can receive (both
//             for a handle of both ways, the line leaving it first, as connectionOrient orients a new
//             line). fromPoint: where that handle stands, when the canvas knows it. fromNode: the node
//             the line comes from, as written (what a source of the host reads to answer for the line)

// the head of a card: a handle standing on its header (or on a row, whose place is known only once
// drawn) is reckoned this far below its top
const CONNECT_HEAD_HALF = 20;
const CONNECT_SIZE_DEFAULT = { width: 160, height: 40 };

// what a line out of a handle may be joined to, or null when the handle is not there or takes no line
//   handle     the handle the line leaves, as its node writes it
//   fromNode   that node, as written
export function connectOf({ handle, from, position, fromPoint = null, fromNode = null } = {}) {
	if (!handle || !from?.nodeId || !from?.handleId || !position) return null;
	const roleList = [];
	if (handleRoleAccepts(handle, 'source')) roleList.push('target');
	if (handleRoleAccepts(handle, 'target')) roleList.push('source');
	if (!roleList.length) return null;
	return {
		from: { nodeId: from.nodeId, handleId: from.handleId },
		position: { x: position.x, y: position.y },
		roleList,
		...(fromPoint && Number.isFinite(fromPoint.x) && Number.isFinite(fromPoint.y) ? { fromPoint: { x: fromPoint.x, y: fromPoint.y } } : {}),
		...(fromNode ? { fromNode } : {}),
	};
}

// the side of a new node facing where the line comes from: the line came from the left of where it was
// let go, so the node takes it on its left; without the place of the handle, in on the left, out on the right
export function connectSideFacing(connect, role) {
	const from = connect?.fromPoint;
	const at = connect?.position;
	if (!from || !at) return role === 'target' ? 'left' : 'right';
	const dx = from.x - at.x;
	const dy = from.y - at.y;
	if (Math.abs(dx) >= Math.abs(dy)) return dx <= 0 ? 'left' : 'right';
	return dy <= 0 ? 'top' : 'bottom';
}

// the handle of a node (one about to be made, or just made) that takes the line: one taking the end the
// line needs (the roles in order), one of that way only (in, for the end of a line) before one of both
// ways, and of those one on the side facing where the line comes from. -> { handleId, role } | null,
// role the end of the line the node takes
export function connectHandlePick(node, connect) {
	if (!node || !connect) return null;
	const handleList = handleListOf(node).filter(handle => handle.id !== undefined && handle.id !== null);
	for (const role of connect.roleList ?? []) {
		const side = connectSideFacing(connect, role);
		const scored = handleList.filter(handle => handleRoleAccepts(handle, role)).map((handle, index) => ({
			handle, index,
			score: (handle.direction === (role === 'target' ? 'in' : 'out') ? 2 : 0) + (handle.anchor?.side === side ? 1 : 0),
		}));
		if (!scored.length) continue;
		scored.sort((a, b) => b.score - a.score || a.index - b.index);
		return { handleId: String(scored[0].handle.id), role };
	}
	return null;
}

// whether a node takes the line on one of its handles
export function connectNodeTakes(node, connect) {
	return connectHandlePick(node, connect) !== null;
}

// the box of a node from what is written, else what its kind says before it is drawn
function connectSizeOf(node, contract) {
	const estimate = contract?.sizeEstimate?.(node) ?? {};
	const axisOf = axis => (typeof node?.size?.[axis] === 'number' ? node.size[axis]
		: Number.isFinite(estimate[axis]) ? estimate[axis]
			: contract?.sizeDefault?.[axis] ?? CONNECT_SIZE_DEFAULT[axis]);
	return { width: axisOf('width'), height: axisOf('height') };
}

// where a node goes so that a handle of it stands at a point: its box from its size written, else the
// size its kind gives before it is drawn; a handle on its body (or on a part of an icon) is placed along
// its side, one on the header or on a row is reckoned at the head of the card. -> { x, y }, rounded
export function connectPlaceOf(node, handleId, point, contract = null) {
	const handle = handleListOf(node).find(item => String(item.id) === String(handleId));
	const { width, height } = connectSizeOf(node, contract);
	const target = handle?.anchor?.target ?? 'body';
	const offset = Number.isFinite(handle?.anchor?.offset) ? handle.anchor.offset : 0.5;
	const side = handle?.anchor?.side ?? (handle && handleRoleAccepts(handle, 'target') ? 'left' : 'right');
	const isHead = target === 'header' || target.includes('/');
	const down = isHead ? Math.min(CONNECT_HEAD_HALF, height / 2) : height * offset;
	const across = width * offset;
	const place = side === 'right' ? { x: point.x - width, y: point.y - down }
		: side === 'top' ? { x: point.x - across, y: point.y }
			: side === 'bottom' ? { x: point.x - across, y: point.y - height }
				: { x: point.x, y: point.y - down };
	return { x: Math.round(place.x), y: Math.round(place.y) };
}

// the create entries of a registry whose node takes the line (no connection with two free ends: the
// line has an end already). idNext: as a kind's nodeCreate takes it; the nodes are made only to be read
export function connectEntryListOf(registry, connect, idNext = prefix => prefix) {
	if (!connect) return [];
	return (registry?.createEntryList ?? []).filter((entry) => {
		if (entry.isConnection || typeof entry.create !== 'function') return false;
		let node;
		try { node = entry.create(idNext); } catch { return false; }
		return connectNodeTakes(node, connect);
	});
}

// the node a choice made for the line: the one it names ({ nodeId } or an id), else the first node made
// by it (not among idBeforeSet) that takes the line. -> { nodeId, handleId?, label? } | null
export function connectAnswerOf(answer, nodeList, idBeforeSet, connect) {
	const given = typeof answer === 'string' ? { nodeId: answer } : answer && typeof answer === 'object' && typeof answer.nodeId === 'string' ? answer : null;
	if (given) return given;
	const made = (nodeList ?? []).find(node => !idBeforeSet.has(node.id) && connectNodeTakes(node, connect));
	return made ? { nodeId: made.id } : null;
}
