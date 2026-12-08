import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardSheetCalloutGeometry, cardSheetCalloutNormalize } from './CardSheetCalloutData.js';
import { cardImageNormalize } from './CardImageData.js';
import { diagramNormalize } from './DiagramERData.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';

// DrawingML's wedgeRoundRectCallout (presetShapeDefinitions.xml): the pointer on the side facing the point, its base a
// quarter of that side, 2/12 to 5/12 before the middle, 7/12 to 10/12 after it
test('a callout points from the side facing its tip, its base where a spreadsheet puts it, its adjustments the same', () => {
	const below = cardSheetCalloutGeometry({ width: 120, height: 60, tip: { x: 20, y: 100 }, radius: 0 });
	assert.equal(below.side, 'bottom');
	assert.deepEqual(below.baseList, [[20, 60], [50, 60]]);
	assert.equal(below.path, 'M 0 0 L 0 0 L 120 0 L 120 0 L 120 60 L 120 60 L 50 60 L 20 100 L 20 60 L 0 60 L 0 60 Z');
	assert.deepEqual(below.adjustList, [-0.333, 1.167, 0]);
	// more beside than below (as parts of the width and the height): the right side, after its middle
	const right = cardSheetCalloutGeometry({ width: 120, height: 60, tip: { x: 200, y: 40 } });
	assert.equal(right.side, 'right');
	assert.deepEqual(right.baseList, [[120, 35], [120, 50]]);
	assert.ok(right.path.includes(' A 4 4 0 0 1 '), 'rounded corners');
	assert.equal(cardSheetCalloutGeometry({ width: 120, height: 60, tip: { x: -30, y: 10 } }).side, 'left');
	assert.equal(cardSheetCalloutGeometry({ width: 120, height: 60, tip: { x: 90, y: -50 } }).side, 'top');
	// the radius as a part of the shorter side, never past half of it
	assert.equal(cardSheetCalloutGeometry({ width: 120, height: 60, tip: { x: 0, y: 90 }, radius: 6 }).adjustList[2], 0.1);
	assert.equal(cardSheetCalloutGeometry({ width: 120, height: 60, tip: { x: 0, y: 90 }, radius: 99 }).adjustList[2], 0.5);
});

test('a callout needs its tip; an image its picture, never a script', () => {
	assert.throws(() => cardSheetCalloutNormalize({}), /needs tip/);
	assert.throws(() => cardSheetCalloutNormalize({ tip: { x: 1, y: 2 }, textSize: 'xl' }), /of size/);
	assert.doesNotThrow(() => cardSheetCalloutNormalize({ tip: { x: 1, y: 2 }, radius: 4, text: 'a', textSize: 's' }));
	assert.throws(() => cardImageNormalize({}), /needs src/);
	assert.throws(() => cardImageNormalize({ src: 'javascript:alert(1)' }), /never a script/);
	assert.throws(() => cardImageNormalize({ src: 'data:text/html,<b>' }), /data:image/);
	assert.doesNotThrow(() => cardImageNormalize({ src: 'data:image/svg+xml;base64,PHN2Zy8+', alt: 'Dataverse' }));
	const node = (id, type, data, extra = {}) => ({ id, renderer: { type }, position: { x: 0, y: 0 }, size: { width: 100, height: 50 }, data, handles: [], ...extra });
	assert.doesNotThrow(() => diagramNormalize({ version: 1, nodes: [node('c', 'card-sheet-callout', { tip: { x: 10, y: 90 } }, { style: { fill: '#ffffff', stroke: '#8a8a8a' } }), node('i', 'card-image', { src: 'data:image/png;base64,AA==' })], connections: [] }, cardDiagramNodeRegistry));
});
