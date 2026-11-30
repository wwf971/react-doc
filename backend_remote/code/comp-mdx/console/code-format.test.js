import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countByKindText, countText, placeBuild, placeRead, shaShort, sizeText } from './code-format.js';

// what every console says the same way (a size, a count, a duration, a place) is tested in the kit
// (remote-console: remote-format.test.js); it is reached through this module too

test('a sha is said by its first characters', () => {
	assert.equal(shaShort('f0ac1f5653651e46a2d898c1038e89bd678e9658'), 'f0ac1f5653');
	assert.equal(shaShort(undefined), '');
});

test('what a parse found leaves out the kinds with nothing', () => {
	assert.equal(countByKindText({ package: 6, 'comp-mdx': 94, type: 0 }), '6 packages · 94 components');
	assert.equal(countByKindText({ package: 1 }), '1 package');
	assert.equal(countByKindText({}), 'nothing of react-doc');
});

test('the helpers of the kit are handed on', () => {
	assert.equal(sizeText(1536), '1.5 KB');
	assert.equal(countText(1, 'parse', 'parses'), '1 parse');
	assert.deepEqual(placeRead('/commit/w6v1/package/oa'), { section: 'commit', id: 'w6v1', rest: ['package', 'oa'] });
	assert.equal(placeBuild('parse', 'p1', ['comp-mdx']), '/parse/p1/comp-mdx');
});
