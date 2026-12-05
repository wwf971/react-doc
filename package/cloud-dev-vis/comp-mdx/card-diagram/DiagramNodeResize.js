// How a node is resized (card-diagram-impl.md#resizing). Pure. One policy for every node of every
// series, read from what the node is, so no kind has to ask for resize handles; a kind for which the
// rule is wrong says so in its contract. It stands under two things decided before it, never beside
// them: whether the node may be selected at all (the rule of selecting, DiagramSelect.js: a node no
// gesture selects shows no handle), and whether the diagram may be changed here (an editor locked, a
// structure given: every handle greyed out, with the reason).
//
// **Each axis of a node is in one of three states** (nodeResizeAxisStateOf):
//
//   given     its size is written: the handles change it
//   givable   its box follows what it holds there, and a handle dragged gives it a size: the kind lists
//             the size mode that has it (a card whose height follows, wrap: dragged, its height is given,
//             box). A press that changes nothing gives nothing
//   none      not resized, with the reason, in the words of a reader
//
// read in this order: a node derived by a feature, drawn around others (a background, a group around
// what it holds) or pinned to the viewport has none; a kind listing its size modes
// (contract.sizeModeList) has its mode's axes given, and the others givable where a listed mode has
// them; a kind saying its axes (contract.resizeAxisList: ['width'] an icon, [] a mark) has those given;
// any other node: a node as wide as its words (isWidthFit) none, a node as high as its content (height
// auto: a table, a note) its width, a node drawn to a size both. Last, what places the node (a feature
// of the editor: a member of a group placed by rules) keeps the axes it decides
// (axisAllowedListOf, the editor's nodeResizeAxisListGet).
//
// **The handles** (nodeResizePolicyOf, drawn by DiagramResizeHandles.jsx on the frame of the node
// selected, at the size of the screen whatever the zoom, in a layer over every node):
//
//            ━━━                   a bar outside the middle of each edge (clear of a handle where lines
//                                  attach there), in pairs: left and right
//     ●──────────────●             for the width, top and bottom for the height; one dimension alone.
//     │              │             Only where that axis is given or givable. A double click on a bar of
//    ┃│              │┃            an axis given lets its size go, where the kind lists the mode without
//     │              │             it (the box following what it holds there again)
//     ●──────────────●             a circle at each corner, always: both dimensions (the ratio of the box
//            ━━━                   kept or not: DiagramResizeCorner, Shift the other), one where the other
//                                  is not resized, greyed out where none is (the reason as its title)
//
// cursors: a corner of two axes nwse-resize / nesw-resize, of one axis ew-resize / ns-resize, a bar
// ew-resize or ns-resize, a handle greyed out not-allowed. A node locked in place grows from its right
// and bottom edges only: a handle that would move its place (the left and top bars, every corner but
// the bottom right one, where it changes the axis of that side) is greyed out, saying so.
//
// **How the box follows a handle dragged** (nodeResizeModeOf): live, the box changing as the pointer
// moves (what it holds laid out again at each move), or drop, an outline of the box to be (its size
// said beside it) while the pointer moves, the node unchanged until the pointer is let go, then the box
// written once. The component config key DiagramResizeMode (auto, the default: what the host chooses
// for the node, else live; live; drop, for every node), and the host's config.resizeModeOf(node) ->
// 'live' | 'drop' | undefined (an application whose cards are heavy to lay out again: a code block).
//
// The contract of a kind says only what differs from the rule: sizeModeList (its size modes, below),
// or resizeAxisList (['width', 'height'] | ['width'] | ['height'] | [], for a kind without modes),
// and sizeMin (the smallest box a handle makes). Nothing else: no flag for handles, no handle of its own.
export const NODE_RESIZE_AXIS_LIST = ['width', 'height'];
export const NODE_RESIZE_CORNER_LIST = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
export const NODE_RESIZE_BAR_LIST = [{ position: 'left', axis: 'width' }, { position: 'right', axis: 'width' }, { position: 'top', axis: 'height' }, { position: 'bottom', axis: 'height' }];
export const NODE_RESIZE_MODE_LIST = ['live', 'drop'];
export const NODE_RESIZE_MODE_SETTING_LIST = ['auto', ...NODE_RESIZE_MODE_LIST];

// how the box of a node follows a handle dragged: the setting of whoever edits (DiagramResizeMode:
// live, drop), else, auto, what the host chooses for the node (config.resizeModeOf), else live
export function nodeResizeModeOf(node, { setting = 'auto', modeOf = null } = {}) {
	if (NODE_RESIZE_MODE_LIST.includes(setting)) return setting;
	const chosen = typeof modeOf === 'function' ? modeOf(node) : undefined;
	return NODE_RESIZE_MODE_LIST.includes(chosen) ? chosen : 'live';
}
const AXIS_WORD = { width: 'width', height: 'height' };

// the mode of a box whose given axes are these
function sizeModeOfAxisList(axisList) {
	const isWidth = axisList.includes('width');
	const isHeight = axisList.includes('height');
	if (isWidth) return isHeight ? 'box' : 'wrap';
	return isHeight ? 'tall' : 'fit';
}

// why no axis of a node is resized, whatever the axis: '' when the node itself does not forbid it
function nodeResizeNoneReasonOf(node) {
	if (node.isDerived) return 'It is made by a feature of the diagram: its size is not its own.';
	if (node.around) return 'It is drawn around what it covers: its size follows them.';
	if (node.group?.isFit) return 'Its box is around what it holds: give it a box of its own (Size › Box) to resize it.';
	if (node.pin !== undefined) return 'It stands in a corner of the view: it keeps its size.';
	return '';
}

// the state of each axis: { width: { state, reason }, height: { state, reason } } (state given |
// givable | none; reason '' unless none)
export function nodeResizeAxisStateOf(node, contract, { axisAllowedListOf = null } = {}) {
	const stateOf = (state, reason = '') => ({ state, reason });
	if (!node) return { width: stateOf('none', 'Nothing is there.'), height: stateOf('none', 'Nothing is there.') };
	const noneReason = nodeResizeNoneReasonOf(node);
	let result;
	if (noneReason) result = { width: stateOf('none', noneReason), height: stateOf('none', noneReason) };
	else if (contract?.sizeModeList) {
		const listed = nodeSizeModeIdListOf(contract);
		const given = NODE_SIZE_MODE_BY_ID[nodeSizeModeOf(node)].axisList;
		result = Object.fromEntries(NODE_RESIZE_AXIS_LIST.map((axis) => {
			if (given.includes(axis)) return [axis, stateOf('given')];
			if (listed.includes(sizeModeOfAxisList([...given, axis]))) return [axis, stateOf('givable')];
			return [axis, stateOf('none', `Its ${AXIS_WORD[axis]} follows what it holds: this kind of node takes none of its own.`)];
		}));
	} else if (Array.isArray(contract?.resizeAxisList)) {
		result = Object.fromEntries(NODE_RESIZE_AXIS_LIST.map(axis => [axis, contract.resizeAxisList.includes(axis) ? stateOf('given') : stateOf('none', `This kind of node keeps its ${AXIS_WORD[axis]}.`)]));
	} else if (node.isWidthFit) {
		result = { width: stateOf('none', 'It is as wide as its words.'), height: stateOf('none', 'It is as high as its words.') };
	} else {
		result = { width: stateOf('given'), height: node.size?.height === 'auto' ? stateOf('none', 'Its height follows what it holds.') : stateOf('given') };
	}
	// what places the node keeps the axes it decides
	if (axisAllowedListOf) {
		const allowed = axisAllowedListOf(NODE_RESIZE_AXIS_LIST.filter(axis => result[axis].state !== 'none'));
		for (const axis of NODE_RESIZE_AXIS_LIST) {
			if (result[axis].state !== 'none' && !allowed.includes(axis)) result[axis] = stateOf('none', `Its ${AXIS_WORD[axis]} is decided by what places it.`);
		}
	}
	return result;
}

// What the handles of a node are, and what each does: the one policy drawn by DiagramResizeHandles.jsx
// and read by whoever must keep clear of the handles. context:
//   isSelected     the node is the thing selected, alone
//   isSelectable   a gesture of the rule of selecting may select it (DiagramSelect.js): when not, no handle
//   isOtherMode    another mode of the node is open (its handles where lines attach): no handle
//   isEditable     the diagram may be changed here; editReason, why not (every handle greyed out)
//   axisAllowedListOf(axisList)   what places the node keeps of the axes (the editor's features)
// -> { isShown, axis, axisList, reason, cornerList: [{ position, axisList, isDisabled, reason, cursor }],
//      barList: [{ position, axis, isGiving, isDisabled, reason, cursor, modeFollow }] }
//   axisList   the axes some handle changes (given or givable); reason, why none when there is none
//   isGiving   the bar gives its axis a size (it follows what it holds now)
//   modeFollow the mode a double click on the bar takes the node to (its axis let go), or null
export function nodeResizePolicyOf(node, contract, { isSelected = false, isSelectable = true, isOtherMode = false, isEditable = true, editReason = '', axisAllowedListOf = null } = {}) {
	const axis = nodeResizeAxisStateOf(node, contract, { axisAllowedListOf });
	const axisList = NODE_RESIZE_AXIS_LIST.filter(one => axis[one].state !== 'none');
	const isShown = Boolean(node) && isSelected && isSelectable && !isOtherMode;
	const reasonNone = axisList.length ? '' : [...new Set(NODE_RESIZE_AXIS_LIST.map(one => axis[one].reason))].join(' ');
	// the axes a corner changes: both where both are resized (where a kind of size modes lists the mode
	// giving both), else the one that is
	let cornerAxisList = axisList;
	if (axisList.length === 2 && contract?.sizeModeList && !nodeSizeModeIdListOf(contract).includes('box')) {
		const given = axisList.filter(one => axis[one].state === 'given');
		cornerAxisList = given.length ? given : [axisList[0]];
	}
	const isPositionLocked = Boolean(node?.isPositionLocked);
	const lockReason = 'It is locked in place: resize it from its right or bottom edge.';
	// whether a handle at these sides, changing these axes, moves the place of the node
	const isMovingOf = (sideList, axisChanged) => (sideList.includes('left') && axisChanged.includes('width')) || (sideList.includes('top') && axisChanged.includes('height'));
	const disabledOf = (sideList, axisChanged) => {
		if (!axisChanged.length) return reasonNone || 'It is not resized.';
		if (!isEditable) return editReason || 'The diagram is not changed here.';
		if (isPositionLocked && isMovingOf(sideList, axisChanged)) return lockReason;
		return '';
	};
	const cornerList = NODE_RESIZE_CORNER_LIST.map((position) => {
		const reason = disabledOf(position.split('-'), cornerAxisList);
		const cursor = reason ? 'not-allowed'
			: cornerAxisList.length === 2 ? (position === 'top-left' || position === 'bottom-right' ? 'nwse-resize' : 'nesw-resize')
				: cornerAxisList[0] === 'width' ? 'ew-resize' : 'ns-resize';
		return { position, axisList: cornerAxisList, isDisabled: Boolean(reason), reason, cursor };
	});
	const barList = NODE_RESIZE_BAR_LIST.filter(bar => axisList.includes(bar.axis)).map((bar) => {
		const reason = disabledOf([bar.position], [bar.axis]);
		return {
			position: bar.position,
			axis: bar.axis,
			isGiving: axis[bar.axis].state === 'givable',
			isDisabled: Boolean(reason),
			reason,
			cursor: reason ? 'not-allowed' : bar.axis === 'width' ? 'ew-resize' : 'ns-resize',
			modeFollow: axis[bar.axis].state === 'given' ? nodeSizeModeWithoutAxisOf(node, contract, bar.axis) : null,
		};
	});
	return { isShown, axis, axisList, reason: reasonNone, cornerList, barList };
}

// the axes the handles of a node change by the size written (given), as before the policy above:
// what a kind's size is resized in without a size being given. Read by whoever still asks for it
export function nodeResizeAxisListOf(node, contract) {
	const axis = nodeResizeAxisStateOf(node, contract);
	return NODE_RESIZE_AXIS_LIST.filter(one => axis[one].state === 'given');
}

// the axes a handle gives a size, the box following what it holds there now (nodeResizeAxisStateOf:
// givable): a card whose height follows has its height given by its top or bottom bar, or a corner
export function nodeResizeAxisGivableListOf(node, contract) {
	const axis = nodeResizeAxisStateOf(node, contract);
	return NODE_RESIZE_AXIS_LIST.filter(one => axis[one].state === 'givable');
}

// where the resize handles of a box stand, for whoever must keep clear of them (the origin of a
// parametric group): the corners, and the middles of the edges of the axes resized (axisList: the
// axes of the policy, nodeResizePolicyOf; its bars stand a little outside those middles)
export function nodeResizeHandlePointListOf(box, axisList) {
	if (!axisList.length) return [];
	const isWidth = axisList.includes('width');
	const isHeight = axisList.includes('height');
	const pointList = [[0, 0], [1, 0], [0, 1], [1, 1]];
	if (isWidth) pointList.push([0, 0.5], [1, 0.5]);
	if (isHeight) pointList.push([0.5, 0], [0.5, 1]);
	return pointList.map(([fx, fy]) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy }));
}

// The size modes of a node: how its box is taken, for a kind whose box follows what it holds (a
// text, a component in a card). contract.sizeModeList lists the modes of the kind (an id, or
// { id, label, note } in the kind's own words), the first being that of a node with no size
// written; the edit card switches between them (Box) when there are several. The mode is read from
// the size as written, never written beside it, so the two cannot disagree:
//
//   fit    no size: as wide and as high as what it holds (a text: its words, lines broken only
//          where they say); a handle dragged gives it the size it changes, where the kind lists
//          that mode (a text's side: wrap)
//   wrap   a width alone: what it holds takes that width (a text wraps within it, a long word
//          too), its height follows; its width resized, and its height given by a corner or a bar
//          of the height, where the kind lists box
//   tall   a height alone: as wide as what it holds, its height given; its height resized
//   box    a width and a height; both resized
// what does not fit an axis given is the kind's to show: a component in a card scrolls it
// (card-diagram-impl.md#a-component-in-a-card)
// The four are the size modes of every node, whatever it is (free, a fixed width, a fixed height,
// a fixed width and height: card-diagram-impl.md#size-modes): a kind lists those it has and may say
// them in its own words (a text: "Fits the words"), never a mode of its own or a flag beside its size
export const NODE_SIZE_MODE_BY_ID = {
	fit: { id: 'fit', label: 'Its own size', note: 'As large as what it holds; a handle dragged gives it a size.', sizeText: 'no size', axisList: [] },
	wrap: { id: 'wrap', label: 'A width, its height follows', note: '', sizeText: 'a width alone', axisList: ['width'] },
	tall: { id: 'tall', label: 'A height, its width follows', note: '', sizeText: 'a height alone', axisList: ['height'] },
	box: { id: 'box', label: 'A width and a height', note: '', sizeText: 'a width and a height', axisList: ['width', 'height'] },
};

// A reader of a container whose height is given (tall, box) may see it at its full height: its
// height then follows what it holds, as in wrap or fit, for that reader only and never saved
// (DiagramERStore.containHeightFullSet; the scrolling stack of the switch layer, stackHeightFullSet).
// What the button switching it says, in the words of the modes above, by what a click does
export const HEIGHT_FULL_WORDS = {
	toFull: { label: 'Its height follows what it holds', title: 'Its height follows what it holds: all of it shown, nothing scrolls (for you, not saved)' },
	toGiven: { label: 'Back to its height', title: 'Back to the height it is given: what does not fit scrolls' },
};

// the modes a kind lists, each with its words: [{ id, label, note, sizeText, axisList }]
export function nodeSizeModeListOf(contract) {
	return (Array.isArray(contract?.sizeModeList) ? contract.sizeModeList : []).map((item) => {
		const id = typeof item === 'string' ? item : item?.id;
		const mode = NODE_SIZE_MODE_BY_ID[id];
		if (!mode) return null;
		return typeof item === 'string' ? mode : { ...mode, label: item.label ?? mode.label, note: item.note ?? mode.note };
	}).filter(Boolean);
}

// the ids of the modes a kind lists
export function nodeSizeModeIdListOf(contract) {
	return nodeSizeModeListOf(contract).map(mode => mode.id);
}

// the mode a node takes when the size of one axis is let go (a double click on a bar of that axis):
// its box follows what it holds there again; null where the kind does not list that mode
export function nodeSizeModeWithoutAxisOf(node, contract, axis) {
	if (!node || !contract?.sizeModeList) return null;
	const modeNext = { box: { height: 'wrap', width: 'tall' }, wrap: { width: 'fit' }, tall: { height: 'fit' } }[nodeSizeModeOf(node)]?.[axis] ?? null;
	return modeNext && nodeSizeModeIdListOf(contract).includes(modeNext) ? modeNext : null;
}

// the mode of a node as normalized (size: { width, height }, each a number or 'auto')
export function nodeSizeModeOf(node) {
	const isWidth = typeof node.size?.width === 'number';
	const isHeight = typeof node.size?.height === 'number';
	if (isWidth) return isHeight ? 'box' : 'wrap';
	return isHeight ? 'tall' : 'fit';
}

// the size a node takes in a mode, from the box it has now (as measured, else as written): the
// same box at the moment of the switch, so nothing jumps; undefined: no size at all. Rounded up,
// a pixel spare: the browser rounds what it measures, and a box a hair narrower than its words
// would wrap the last of them
export function nodeSizeOfMode(mode, boxNow) {
	if (mode === 'fit') return undefined;
	const width = Math.max(1, Math.ceil(boxNow.width) + 1);
	const height = Math.max(1, Math.ceil(boxNow.height) + 1);
	if (mode === 'wrap') return { width };
	if (mode === 'tall') return { height };
	return { width, height };
}
