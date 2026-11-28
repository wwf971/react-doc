import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countByKindText, countText, durationText, placeBuild, placeRead, shaShort, sizeText } from './code-format.js';

test('a size is said in the unit it fills', () => {
	assert.equal(sizeText(0), '0 B');
	assert.equal(sizeText(695), '695 B');
	assert.equal(sizeText(1536), '1.5 KB');
	assert.equal(sizeText(46 * 1024), '46 KB');
	assert.equal(sizeText(4534519), '4.3 MB');
	assert.equal(sizeText(21403114), '20 MB');
});

test('a count names one thing or several', () => {
	assert.equal(countText(1, 'parse', 'parses'), '1 parse');
	assert.equal(countText(0, 'parse', 'parses'), '0 parses');
	assert.equal(shaShort('f0ac1f5653651e46a2d898c1038e89bd678e9658'), 'f0ac1f5653');
});

test('a duration is short', () => {
	assert.equal(durationText(480), '480 ms');
	assert.equal(durationText(1234), '1.2 s');
	assert.equal(durationText(42000), '42 s');
	assert.equal(durationText(65000), '1 min 5 s');
});

test('what a parse found leaves out the kinds with nothing', () => {
	assert.equal(countByKindText({ package: 6, 'comp-mdx': 94, type: 0 }), '6 packages · 94 components');
	assert.equal(countByKindText({ package: 1 }), '1 package');
	assert.equal(countByKindText({}), 'nothing of react-doc');
});

test('a place is read from its path and written back', () => {
	assert.deepEqual(placeRead('/'), { section: '', id: '', rest: [] });
	assert.deepEqual(placeRead('/commit/w6v1/package/oa'), { section: 'commit', id: 'w6v1', rest: ['package', 'oa'] });
	assert.equal(placeBuild('commit', 'w6v1', ['package', 'oa']), '/commit/w6v1/package/oa');
	assert.equal(placeBuild('repo'), '/repo');
	assert.equal(placeBuild('parse', 'p1', ['comp-mdx']), '/parse/p1/comp-mdx');
});
