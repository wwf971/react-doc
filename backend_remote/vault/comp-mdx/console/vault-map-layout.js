// The layout of the map of a vault (VaultMap.jsx): where the nodes of its two rows stand, and the
// way of every line from a workspace down to a doc page it mounts. Pure, so it is tested without a
// page (vault-map-layout.test.js): no two lines of different workspaces lie on each other.
//
//   ┌ workspace ┐   ┌ workspace ┐
//   └─────┬─────┘   └─────┬─────┘        each workspace has a lane of its own for the way
//         ├───────────┐   │              across, and each line its own place to arrive at,
//   ┌─────┴─────┐ ┌───┴───┴───┐ ┌─────   so no two lines lie on each other
//   │ doc page  │ │ doc page  │ │ doc
//
// It is laid out, never simulated: the rows are centered, the lines are right-angled. A row shows
// as many nodes as its place is wide; the rest is one node saying how many more.

export const NODE_WIDTH = 164;
export const NODE_HEIGHT = 44;
const NODE_GAP = 14;
const LANE_GAP = 7;
const ROW_GAP_MIN = 34;
// where a line leaves its workspace and where the first one arrives at a doc page, from the middle
// of the node: apart, so a line leaving never runs along one arriving
const PORT_OUT = 30;
const PORT_IN = -30;
const PORT_IN_STEP = 9;

// the nodes of one row that fit, and how many are left out
function rowFit(list, columnMax) {
	if (list.length <= columnMax) return { shownList: list, moreCount: 0 };
	const shownList = list.slice(0, Math.max(0, columnMax - 1));
	return { shownList, moreCount: list.length - shownList.length };
}

// the left edge of the node `index` of a row of `count` nodes, centered in `width`
export function nodeLeft(index, count, width) {
	const rowWidth = count * (NODE_WIDTH + NODE_GAP) - NODE_GAP;
	return Math.round((width - rowWidth) / 2) + index * (NODE_WIDTH + NODE_GAP);
}

export function vaultMapLayout({ workspaceList, docPageList, width }) {
	const columnMax = Math.max(1, Math.floor((width + NODE_GAP) / (NODE_WIDTH + NODE_GAP)));
	// the doc pages in the order their workspaces mount them, then those no workspace mounts: a
	// line then mostly goes down, not across
	const orderById = new Map();
	for (const workspace of workspaceList) for (const mount of workspace.mountList) if (!orderById.has(mount.docPageId)) orderById.set(mount.docPageId, orderById.size);
	const docPageOrderedList = [...docPageList].sort((a, b) => (orderById.get(a.rootId) ?? 1e9) - (orderById.get(b.rootId) ?? 1e9));
	const workspaceRow = rowFit(workspaceList, columnMax);
	const docPageRow = rowFit(docPageOrderedList, columnMax);
	const workspaceCount = workspaceRow.shownList.length + (workspaceRow.moreCount ? 1 : 0);
	const docPageCount = docPageRow.shownList.length + (docPageRow.moreCount ? 1 : 0);
	const docPageIndexById = new Map(docPageRow.shownList.map((root, index) => [root.rootId, index]));
	const lineList = [];
	const arriveCountById = new Map();
	let laneCount = 0;
	workspaceRow.shownList.forEach((workspace, workspaceIndex) => {
		const mountShownList = workspace.mountList.filter((mount) => docPageIndexById.has(mount.docPageId));
		if (mountShownList.length === 0) return;
		const lane = laneCount;
		laneCount += 1;
		for (const mount of mountShownList) {
			const arriveIndex = arriveCountById.get(mount.docPageId) ?? 0;
			arriveCountById.set(mount.docPageId, arriveIndex + 1);
			lineList.push({ workspaceIndex, docPageIndex: docPageIndexById.get(mount.docPageId), lane, arriveIndex, isMain: mount.isMain, alias: mount.alias });
		}
	});
	const workspaceTop = 0;
	const rowGap = workspaceCount ? Math.max(ROW_GAP_MIN, 14 + laneCount * LANE_GAP + 12) : 0;
	const docPageTop = workspaceCount ? NODE_HEIGHT + rowGap : 0;
	const pathList = lineList.map((line) => {
		const fromX = nodeLeft(line.workspaceIndex, workspaceCount, width) + NODE_WIDTH / 2 + PORT_OUT;
		const toX = nodeLeft(line.docPageIndex, docPageCount, width) + NODE_WIDTH / 2 + PORT_IN + line.arriveIndex * PORT_IN_STEP;
		const laneY = workspaceTop + NODE_HEIGHT + 14 + line.lane * LANE_GAP;
		return { ...line, toX, toY: docPageTop, d: `M ${fromX} ${workspaceTop + NODE_HEIGHT} V ${laneY} H ${toX} V ${docPageTop}` };
	});
	return {
		workspaceRow, docPageRow, workspaceCount, docPageCount, workspaceTop, docPageTop, pathList,
		height: (docPageCount ? docPageTop + NODE_HEIGHT : workspaceCount ? NODE_HEIGHT : 0),
	};
}
