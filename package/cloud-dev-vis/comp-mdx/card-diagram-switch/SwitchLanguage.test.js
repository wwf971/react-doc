import assert from 'node:assert/strict';
import test from 'node:test';
import { yamlParse } from '../../../../main/frontend/src/lib/yaml.js';
import { switchDocLanguageApply, switchDocLanguageMerge, switchLanguageListRead, switchSceneLanguageMapOf, switchSourceLanguageApply, switchTextIsLocalized } from './SwitchLanguage.js';
import { switchDocNormalize } from './SwitchData.js';
import { SWITCH_FOCUS_GAP, switchFocusCardOf, switchFocusFrameOf, switchFocusLineOf, switchFocusListRead } from './SwitchFocus.js';

const docText = `# the scenes, in two languages
version: 1
languageList: [en, jp]
sceneList:
  - path: /a
    label: { en: Door, jp: 入口 }
    focusList:
      - { id: door, label: { en: The door, jp: 入口 }, nodeIdList: [x], text: { en: One door, jp: ひとつの入口 } }
    diagram:
      nodes:
        - id: x
          renderer: { type: card-note }
          style: { fill: blue }
          data: { title: { en: Hello, jp: こんにちは }, text: plain }
  - path: /b
    diagram:
      nodes: [{ id: y, renderer: { type: card-note }, data: { title: Only English } }]
`;

test('languageList: codes in order, a label of each, refused when wrong', () => {
	assert.deepEqual(switchLanguageListRead(['en', { id: 'jp', label: 'Japanese' }]), [{ id: 'en', label: 'English' }, { id: 'jp', label: 'Japanese' }]);
	assert.deepEqual(switchLanguageListRead(undefined), []);
	assert.throws(() => switchLanguageListRead(['en', 'en']), /twice/);
	assert.throws(() => switchLanguageListRead('en'), /is a list/);
	assert.throws(() => switchLanguageListRead(['e n']), /code of letters/);
});

test('a text in several languages is a mapping of languages of the list to texts, and no other mapping', () => {
	const idSet = new Set(['en', 'jp']);
	assert.equal(switchTextIsLocalized({ en: 'a', jp: 'b' }, idSet), true);
	assert.equal(switchTextIsLocalized({ jp: 'b' }, idSet), true);
	assert.equal(switchTextIsLocalized({ fill: 'blue' }, idSet), false);
	assert.equal(switchTextIsLocalized({ en: 'a', size: 3 }, idSet), false);
	assert.equal(switchTextIsLocalized({}, idSet), false);
});

test('a document shown in a language: every text in it, its first words where the language has none; nothing else touched', () => {
	const doc = yamlParse(docText);
	const shownJp = switchDocLanguageApply(doc, 'jp');
	assert.equal(shownJp.sceneList[0].label, '入口');
	assert.equal(shownJp.sceneList[0].diagram.nodes[0].data.title, 'こんにちは');
	assert.equal(shownJp.sceneList[0].focusList[0].text, 'ひとつの入口');
	assert.deepEqual(shownJp.sceneList[0].diagram.nodes[0].style, { fill: 'blue' });
	assert.equal(shownJp.sceneList[1], doc.sceneList[1]);
	// a language not in the list: the first of the list
	assert.equal(switchDocLanguageApply(doc, 'fr').sceneList[0].label, 'Door');
	assert.deepEqual(doc.sceneList[0].label, { en: 'Door', jp: '入口' });
	// what the layer reads is the document shown
	const spec = switchDocNormalize(switchSourceLanguageApply(docText, 'jp'));
	assert.deepEqual(spec.languageList.map((item) => item.id), ['en', 'jp']);
	assert.equal(spec.sceneByPath.get('/a').focusList[0].label, '入口');
	// a text with no languages is left as it is
	assert.equal(switchSourceLanguageApply('version: 1\nsceneList: []\n', 'jp'), 'version: 1\nsceneList: []\n');
});

test('the languages of each scene: those its texts are written in; a scene in one language has none to switch', () => {
	const map = switchSceneLanguageMapOf(yamlParse(docText));
	assert.deepEqual(map.get('/a').map((item) => item.id), ['en', 'jp']);
	assert.equal(map.has('/b'), false);
});

test('an edit made in a language is written into that language; the other languages, and the comments, stay', () => {
	const shown = switchSourceLanguageApply(docText, 'jp');
	assert.equal(switchDocLanguageMerge(docText, shown, 'jp'), docText);
	const edited = shown.replace('こんにちは', 'やあ').replace('plain', 'plain, changed');
	const merged = switchDocLanguageMerge(docText, edited, 'jp');
	const doc = yamlParse(merged);
	assert.deepEqual(doc.sceneList[0].diagram.nodes[0].data.title, { en: 'Hello', jp: 'やあ' });
	assert.equal(doc.sceneList[0].diagram.nodes[0].data.text, 'plain, changed');
	assert.deepEqual(doc.sceneList[0].label, { en: 'Door', jp: '入口' });
	assert.match(merged, /^# the scenes, in two languages/);
	// a node added in the edit is taken as it is; a node removed goes
	const added = yamlParse(shown);
	added.sceneList[0].diagram.nodes.push({ id: 'z', renderer: { type: 'card-note' }, data: { title: '新しい' } });
	added.sceneList[1].diagram.nodes = [];
	const docAdded = yamlParse(switchDocLanguageMerge(docText, JSON.stringify(added), 'jp'));
	assert.equal(docAdded.sceneList[0].diagram.nodes[1].data.title, '新しい');
	assert.deepEqual(docAdded.sceneList[0].diagram.nodes[0].data.title, { en: 'Hello', jp: 'こんにちは' });
	assert.deepEqual(docAdded.sceneList[1].diagram.nodes, []);
});

test('a focus: read and refused when wrong; its frame around its nodes, its card beside it, the line between them', () => {
	assert.equal(switchFocusListRead(undefined, '/a'), undefined);
	assert.throws(() => switchFocusListRead([{ id: 'a' }], '/a'), /nodeIdList/);
	assert.throws(() => switchFocusListRead([{ id: 'a', nodeIdList: ['x'] }, { id: 'a', nodeIdList: ['x'] }], '/a'), /twice/);
	assert.throws(() => switchFocusListRead([{ id: 'a', nodeIdList: ['x'], side: 'up' }], '/a'), /side/);
	const rectById = { x: { x: 0, y: 0, width: 100, height: 50 }, y: { x: 200, y: 100, width: 100, height: 50 } };
	const focus = { id: 'f', nodeIdList: ['x', 'y', 'gone'], padding: 10 };
	const { frame, missingList } = switchFocusFrameOf(focus, (id) => rectById[id] ?? null);
	assert.deepEqual(frame, { x: -10, y: -10, width: 320, height: 170 });
	assert.deepEqual(missingList, ['gone']);
	const card = switchFocusCardOf(focus, frame, 100);
	assert.deepEqual(card, { x: 310 + SWITCH_FOCUS_GAP, y: -10, width: 360, height: 100 });
	// the two face each other over a common span: a level line between them
	assert.deepEqual(switchFocusLineOf(frame, card), { from: { x: 310, y: 40 }, to: { x: card.x, y: 40 } });
	const below = switchFocusCardOf({ ...focus, side: 'bottom' }, frame, 100);
	assert.equal(below.y, 160 + SWITCH_FOCUS_GAP);
	const lineBelow = switchFocusLineOf(frame, below);
	assert.equal(lineBelow.from.y, 160);
	assert.equal(lineBelow.to.y, below.y);
	assert.deepEqual(switchFocusCardOf({ ...focus, at: { x: 5, y: 6 } }, frame, 100), { x: 5, y: 6, width: 360, height: 100 });
});
