import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetUsageListScan } from './doc-asset-ref.js';

test('a reference after a fenced block that is a list item is found', () => {
  const text = [
    '- notes',
    '  - ```text view=icon',
    '    aaaa',
    '    ```',
    '- two icons and text',
    '  <!--renderComp=Code,view=icon,title=weekly query-->',
    '  ```asset',
    '  store: local',
    '  itemId: abc',
    '  ```',
    '  1. ```asset',
    '     store: local',
    '     itemId: unmarked',
    '     ```',
  ].join('\n');
  const usageList = assetUsageListScan(text, 'doc.md');
  assert.deepEqual(usageList.map((usage) => [usage.compName, usage.reference.itemId, usage.place.sourceLine]), [['Code', 'abc', 6]]);
});

test('a use inside a block (a card of a diagram) is placed at the block, the card the part of it', async () => {
  const { assetUsageNestedBuild } = await import('./doc-asset-ref.js');
  const text = ['---', 'title: A', '---', '<!--renderComp=Anchor,id=flow-->', '<!--renderComp=CardDiagram-->', '```yaml', 'nodes: []', '```'].join('\n');
  const usage = assetUsageNestedBuild(text, '~docs/a.md', { blockLine: 2, holderCompName: 'CardDiagram', compName: 'MathBlock', part: 'node:math-1', label: 'math-1', raw: 'store: local\nitemId: wmath\n' });
  assert.equal(usage.place.docPath, '~docs/a.md');
  assert.equal(usage.place.sourceLine, 2);
  assert.equal(usage.place.fragment, 'flow');
  assert.equal(usage.compName, 'MathBlock');
  assert.equal(usage.reference.itemId, 'wmath');
  assert.deepEqual(usage.holder, { compName: 'CardDiagram', part: 'node:math-1', label: 'math-1' });
});
