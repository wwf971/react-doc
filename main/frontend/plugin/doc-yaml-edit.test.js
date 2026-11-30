import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from 'yaml';
import { yamlTextDumpBuild, yamlTextUpdateBuild } from './doc-yaml-edit.ts';

// the text yamlTextUpdateBuild writes, checked to read as the value
function updated(source, value, option) {
  const result = yamlTextUpdateBuild(source, value, option);
  assert.equal(result.code, 0, result.message);
  assert.deepEqual(parse(result.data.text, option?.version === '1.1' ? { version: '1.1' } : undefined), value);
  return result.data;
}

const plan = `# a check plan, kept by hand
name: Legacy against Cloud   # what people read
option:
  batchSize: 1000
  pageSize: 500

actionList:
  # the members first
  - id: a1
    name: Members
    columnList: [new_name, new_code]
  - id: a2
    name: Areas   # second
  - id: a3
    name: Orders
`;

test('a value as the file holds it changes nothing', () => {
  const data = updated(plan, parse(plan));
  assert.equal(data.text, plan);
  assert.equal(data.isChanged, false);
  assert.deepEqual(data.operationList, []);
});

test('a scalar changed keeps every other line and its own comment', () => {
  const value = parse(plan);
  value.name = 'Legacy: Cloud';
  value.option.pageSize = 250;
  const data = updated(plan, value);
  assert.equal(data.text, plan.replace('name: Legacy against Cloud   #', 'name: "Legacy: Cloud"   #').replace('pageSize: 500', 'pageSize: 250'));
  assert.deepEqual(data.rewriteList, []);
});

test('a key added goes after the key before it in the value, a key removed takes its comment', () => {
  const source = 'a: 1\n# about b\nb: 2\nc: 3\n';
  const data = updated(source, { a: 1, x: { y: [1, 2] }, c: 3 });
  assert.equal(data.text, 'a: 1\nx:\n  y:\n    - 1\n    - 2\nc: 3\n');
});

test('items of a list are matched by their id: changed in place, removed, added, moved with their comments', () => {
  const value = parse(plan);
  const [a1, a2, a3] = value.actionList;
  a2.name = 'Areas of a member';
  value.actionList = [a3, a1, a2, { id: 'a4', name: 'Invoices' }];
  const data = updated(plan, value);
  assert.equal(data.text, `# a check plan, kept by hand
name: Legacy against Cloud   # what people read
option:
  batchSize: 1000
  pageSize: 500

actionList:
  - id: a3
    name: Orders
  # the members first
  - id: a1
    name: Members
    columnList: [new_name, new_code]
  - id: a2
    name: Areas of a member   # second
  - id: a4
    name: Invoices
`);
});

test('a list of strings is matched by place', () => {
  const source = 'tag:\n  - a   # first\n  - b\n  - c\n';
  assert.equal(updated(source, { tag: ['a', 'B', 'c', 'd'] }).text, 'tag:\n  - a   # first\n  - B\n  - c\n  - d\n');
  assert.equal(updated(source, { tag: ['a'] }).text, 'tag:\n  - a   # first\n');
});

test('a list whose items stand apart keeps a blank line before a new item', () => {
  const source = 'list:\n  - id: 1\n    x: a\n\n  - id: 2\n    x: b\n';
  assert.equal(updated(source, { list: [{ id: 1, x: 'a' }, { id: 2, x: 'b' }, { id: 3, x: 'c' }] }).text,
    'list:\n  - id: 1\n    x: a\n\n  - id: 2\n    x: b\n\n  - id: 3\n    x: c\n');
});

test('a flow collection stays flow while it fits its line', () => {
  const value = parse(plan);
  value.actionList[0].columnList = ['new_name', 'new_code', 'new_kind'];
  const data = updated(plan, value);
  assert.match(data.text, /^ {4}columnList: \[new_name, new_code, new_kind\]$/m);
  value.actionList[0].columnList = Array.from({ length: 30 }, (_, index) => `new_column_${index}`);
  const long = updated(plan, value);
  assert.match(long.text, /^ {4}columnList:\n {6}- new_column_0$/m);
  assert.deepEqual(long.rewriteList, ['actionList.0.columnList']);
});

test('another type, or a string of several lines, rewrites the node where it stands', () => {
  const source = 'a: 1 # one\nb: x\nc: 3\n';
  const data = updated(source, { a: { deep: true }, b: 'line 1\nline 2', c: 3 });
  assert.equal(data.text, 'a: # one\n  deep: true\nb: |-\n  line 1\n  line 2\nc: 3\n');
  assert.deepEqual(data.rewriteList.sort(), ['a', 'b']);
});

test('a list emptied, and filled again', () => {
  const source = 'a:\n  - 1\n  - 2\nb: []\n';
  assert.equal(updated(source, { a: [], b: [1] }).text, 'a: []\nb:\n  - 1\n');
});

test('yaml 1.1 quotes what PyYAML would read otherwise; times stay text', () => {
  const source = 'answer: no\ntime: 2026-11-30\n';
  const option = { version: '1.1', isTimeText: true };
  const data = yamlTextUpdateBuild(source, { answer: 'yes', time: '2026-11-30' }, option);
  assert.equal(data.code, 0, data.message);
  assert.equal(data.data.text, 'answer: "yes"\ntime: 2026-11-30\n');
});

test('an empty file, and a new file', () => {
  assert.equal(updated('', { a: [1] }).text, 'a:\n  - 1\n');
  assert.equal(yamlTextDumpBuild({ a: 'yes' }, { version: '1.1' }).data.text, 'a: "yes"\n');
});

test('refused: a file that does not parse, a value that is not plain data', () => {
  assert.equal(yamlTextUpdateBuild('a: [1\n', { a: 1 }).code, -1);
  assert.equal(yamlTextUpdateBuild('a: 1\n', { a: () => 1 }).code, -1);
  assert.equal(yamlTextUpdateBuild('a: 1\n---\nb: 2\n', { a: 1 }).code, -1);
});

test('whatever is changed, the text reads as the value', () => {
  const value = parse(plan);
  const change = [
    (one) => { one.option = 'none'; },
    (one) => { delete one.option; },
    (one) => { one.actionList = []; },
    (one) => { one.actionList.reverse(); },
    (one) => { one.actionList[1] = { id: 'a2', columnList: { x: 1 } }; },
    (one) => { one.actionList.splice(0, 2); },
    (one) => { one.extra = [{ id: 'q', list: [[1, 2], []] }]; },
    (one) => { one.actionList = one.actionList.map(({ id, ...rest }) => rest); },
  ];
  for (const each of change) {
    const one = structuredClone(value);
    each(one);
    updated(plan, one);
  }
});

test('the runner answers a request on stdin (doc-yaml-runner.ts)', async () => {
  const { spawnSync } = await import('node:child_process');
  const runner = new URL('./doc-yaml-runner.ts', import.meta.url).pathname;
  const ask = (request) => {
    const done = spawnSync(process.execPath, ['--import', 'tsx', runner], { input: typeof request === 'string' ? request : JSON.stringify(request), encoding: 'utf-8' });
    return JSON.parse(done.stdout);
  };
  const answer = ask({ op: 'update', text: 'a: 1 # one\nb: 2\n', value: { a: 'yes', b: 2 }, option: { version: '1.1' } });
  assert.deepEqual(answer, { code: 0, data: { text: 'a: "yes" # one\nb: 2\n', isChanged: true, rewriteList: [] } });
  assert.equal(ask({ op: 'dump', value: { a: [1] } }).data.text, 'a:\n  - 1\n');
  assert.equal(ask({ op: 'update', text: 'a: [1\n', value: {} }).code, -1);
  assert.equal(ask('not json').code, -2);
  assert.equal(ask({ op: 'other' }).code, -2);
});
