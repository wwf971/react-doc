import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOM_SHOT_SIDE_MAX, domShotBoxPlace, domShotPlanGet, domShotRectClamp, domShotSliceListGet } from './dom-shot.js';

test('a rect is kept inside its element; one that leaves nothing is the whole', () => {
	assert.deepEqual(domShotRectClamp(undefined, 800, 1100), { x: 0, y: 0, width: 800, height: 1100 });
	assert.deepEqual(domShotRectClamp({ x: -20, y: 100, width: 300, height: 5000 }, 800, 1100), { x: 0, y: 100, width: 280, height: 1000 });
	assert.deepEqual(domShotRectClamp({ x: 900, y: 0, width: 10, height: 10 }, 800, 1100), { x: 0, y: 0, width: 800, height: 1100 });
});

test('a cut is as dense as the canvas, as wide as asked, and never past the longest side', () => {
	const part = domShotPlanGet({ elementWidth: 800, elementHeight: 2400, rect: { x: 0, y: 200, width: 800, height: 300 }, pixelRatio: 2 });
	assert.deepEqual([part.scale, part.width, part.height], [DOM_SHOT_SIDE_MAX / 800, DOM_SHOT_SIDE_MAX, Math.round(300 * DOM_SHOT_SIDE_MAX / 800)]);
	const whole = domShotPlanGet({ elementWidth: 800, elementHeight: 2400, pixelRatio: 2 });
	assert.deepEqual([whole.width, whole.height], [Math.round(800 * DOM_SHOT_SIDE_MAX / 2400), DOM_SHOT_SIDE_MAX]);
	const asked = domShotPlanGet({ elementWidth: 800, elementHeight: 400, widthAsked: 400, pixelRatio: 2 });
	assert.deepEqual([asked.scale, asked.width, asked.height], [0.5, 400, 200]);
	const small = domShotPlanGet({ elementWidth: 100, elementHeight: 50, widthAsked: 5000 });
	assert.equal(small.scale, 3, 'never enlarged past three times');
});

test('a tall element is cut into pieces a model reads at full size, where it may be cut', () => {
	// 800 wide: a piece holds 800 px of height at the density 1.96
	const even = domShotSliceListGet(2000, { width: 800 });
	assert.deepEqual(even.map((one) => one.height), [800, 800, 400]);
	assert.equal(even.reduce((sum, one) => sum + one.height, 0), 2000);
	const atBreaks = domShotSliceListGet(2000, { width: 800, breakList: [300, 700, 1300, 1650] });
	assert.deepEqual(atBreaks.map((one) => [one.y, one.height]), [[0, 700], [700, 600], [1300, 700]]);
	const short = domShotSliceListGet(500, { width: 800 });
	assert.deepEqual(short, [{ y: 0, height: 500 }]);
	const long = domShotSliceListGet(9000, { width: 800, countMax: 3 });
	assert.deepEqual([long.length, long[2].isCut], [3, true]);
});

test('a box of the element stands in a picture where the picture shows it', () => {
	const shot = { rect: { x: 0, y: 200, width: 800, height: 300 }, scale: 2 };
	assert.deepEqual(domShotBoxPlace({ x: 100, y: 250, width: 200, height: 40 }, shot), { x: 200, y: 100, width: 400, height: 80 });
	assert.deepEqual(domShotBoxPlace({ x: 100, y: 150, width: 200, height: 100 }, shot), { x: 200, y: 0, width: 400, height: 100 }, 'cut at the edge of the picture');
	assert.equal(domShotBoxPlace({ x: 100, y: 600, width: 200, height: 40 }, shot), null);
});
