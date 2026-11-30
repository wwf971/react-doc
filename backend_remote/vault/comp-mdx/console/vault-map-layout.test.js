import assert from 'node:assert/strict';
import { test } from 'node:test';

import { vaultMapLayout } from './vault-map-layout.js';

const workspace = (rootId, docPageIdList) => ({ rootId, kind: 'workspace', mountList: docPageIdList.map((docPageId, index) => ({ docPageId, alias: docPageId, isMain: index === 0 })) });
const docPage = (rootId) => ({ rootId, kind: 'docPage' });

// the segments of a path "M x y V y H x V y", as [x1, y1, x2, y2]
function segmentList(d) {
	const [, x0, y0, laneY, toX, toY] = d.match(/^M (\S+) (\S+) V (\S+) H (\S+) V (\S+)$/).map(Number);
	return [[x0, y0, x0, laneY], [x0, laneY, toX, laneY], [toX, laneY, toX, toY]];
}

function isOverlapping(a, b) {
	const isVertical = (s) => s[0] === s[2];
	if (isVertical(a) !== isVertical(b)) return false;
	const [fixed, lo, hi] = isVertical(a) ? [0, 1, 3] : [1, 0, 2];
	if (a[fixed] !== b[fixed]) return false;
	const [a1, a2] = [Math.min(a[lo], a[hi]), Math.max(a[lo], a[hi])];
	const [b1, b2] = [Math.min(b[lo], b[hi]), Math.max(b[lo], b[hi])];
	return Math.min(a2, b2) - Math.max(a1, b1) > 0.5;
}

test('no two lines of different workspaces lie on each other, whoever mounts what', () => {
	for (const width of [700, 1000, 1400]) {
		for (const [workspaceCount, docPageCount] of [[1, 3], [2, 2], [3, 5], [4, 4], [5, 7]]) {
			const docPageList = Array.from({ length: docPageCount }, (_one, index) => docPage(`p${index}`));
			// every workspace mounts every doc page: the most lines there can be
			const workspaceList = Array.from({ length: workspaceCount }, (_one, index) => workspace(`w${index}`, docPageList.map((one) => one.rootId).reverse()));
			const layout = vaultMapLayout({ workspaceList, docPageList, width });
			const lineList = layout.pathList.map((line) => ({ ...line, segmentList: segmentList(line.d) }));
			for (const a of lineList) {
				for (const b of lineList) {
					if (a.workspaceIndex >= b.workspaceIndex) continue;
					for (const sa of a.segmentList) for (const sb of b.segmentList) assert.equal(isOverlapping(sa, sb), false, `width ${width}, ${workspaceCount}x${docPageCount}: ${a.d} and ${b.d}`);
				}
			}
		}
	}
});

test('a row shows as many nodes as its place is wide, and says how many more', () => {
	const docPageList = Array.from({ length: 30 }, (_one, index) => docPage(`p${index}`));
	const layout = vaultMapLayout({ workspaceList: [workspace('w0', ['p29'])], docPageList, width: 700 });
	assert.equal(layout.docPageRow.shownList.length + 1, layout.docPageCount);
	assert.equal(layout.docPageRow.shownList.length + layout.docPageRow.moreCount, 30);
	assert.equal(layout.docPageRow.shownList[0].rootId, 'p29', 'a mounted doc page comes first, so its line is drawn');
	assert.equal(layout.pathList.length, 1);
});
