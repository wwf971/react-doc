import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { autorun, observable, runInAction } from 'mobx';
import { CLAUDE_DIRECT_MODEL_LIST } from '../direct/claude-direct.js';
import { claudeDirectHarness } from '../direct/claude-direct-harness.js';
import { AgentServiceStore } from '../service/AgentServiceStore.js';
import { AGENT_KEY_KEEP_SEG_LIST, agentKeyResolvedTextGet } from '../service/agent-service-view.js';
import { AI_WORD_JA } from './ai-word-ja.js';
import { aiLanguageGet, aiLanguageSet, aiWord, aiWordFill, aiWordMissingList, aiWordSet, aiWordTranslate } from './ai-word.js';

// The words of the package (ai-word.js): every text its sources give to the word function has its
// Japanese, and so has every text that reaches the function from a table of the code; a
// translation keeps the places of its text; the dictionary holds no text no source gives. The
// sources are read as they are when the test runs.

const here = dirname(fileURLToPath(import.meta.url));
const comp = join(here, '..');
// not searched: the demos stay English, and this folder is the words themselves
const FOLDER_SKIP_LIST = ['demo', 'word'];

// the sources of the package: [{ file (from comp-mdx, with /), text }]
function sourceListGet() {
	const list = [];
	const walk = (dir) => {
		for (const name of readdirSync(dir)) {
			const path = join(dir, name);
			const file = relative(comp, path).split(sep).join('/');
			if (statSync(path).isDirectory()) {
				if (!FOLDER_SKIP_LIST.includes(file)) walk(path);
			} else if (/\.(jsx?|tsx?)$/.test(name) && !/\.test\./.test(name)) list.push({ file, text: readFileSync(path, 'utf8') });
		}
	};
	walk(comp);
	return list;
}

const textUnescape = (text) => text.replace(/\\(.)/g, (whole, char) => (char === 'n' ? '\n' : char === 't' ? '\t' : char));
const COMPARE_BEFORE = /(===|!==|==|!=)\s*$/;
const COMPARE_AFTER = /^\s*(===|!==|==|!=)/;

// the first argument of a call, read from the character after its "(" to the comma or the bracket
// that ends it:
//   argText       the argument as it is written
//   literalList   the texts written in it: a literal, every branch of a choice between literals.
//                 not a text: what is compared (state === 'done'), what is handed to a function or
//                 names a key (labelOf('x'), table['x'])
//   isBuilt       a text built in the call (a template with a value in it)
function argumentFirstRead(text, start) {
	const literalList = [];
	// the brackets open at a place: true for one whose inside is no text of the call (the
	// arguments of a function, a key, an object)
	const bracketList = [];
	let isBuilt = false;
	let index = start;
	while (index < text.length) {
		const char = text[index];
		if (char === "'" || char === '"' || char === '`') {
			let end = index + 1;
			let isValued = false;
			while (end < text.length && text[end] !== char) {
				if (char === '`' && text[end] === '$' && text[end + 1] === '{') isValued = true;
				end += text[end] === '\\' ? 2 : 1;
			}
			const isCompared = COMPARE_BEFORE.test(text.slice(start, index)) || COMPARE_AFTER.test(text.slice(end + 1, end + 8));
			if (isValued) isBuilt = true;
			else if (!isCompared && !bracketList.some(Boolean)) literalList.push(textUnescape(text.slice(index + 1, end)));
			index = end + 1;
			continue;
		}
		if (char === '(' || char === '[' || char === '{') {
			// after a name or a closing bracket: a call, a key. anything else groups (an object holds no text)
			bracketList.push(char === '{' || /[\w)\]]$/.test(text.slice(start, index).trimEnd()));
		} else if (char === ')' || char === ']' || char === '}') {
			if (bracketList.length === 0) break;
			bracketList.pop();
		} else if (char === ',' && bracketList.length === 0) break;
		index += 1;
	}
	return { argText: text.slice(start, index).trim(), literalList: literalList.filter(Boolean), isBuilt };
}

// what the sources give to the word function (w, or aiWord by its own name):
//   textList       the literal texts, each once
//   builtList      the calls that build their text: 'file: w(…)'
//   indirectList   the calls that give no literal: [{ file, argText }]: their texts come from elsewhere
function sourceRead() {
	const textSet = new Set();
	const builtList = [];
	const indirectList = [];
	for (const source of sourceListGet()) {
		// a line that is a comment says nothing to a person
		const text = source.text.replace(/^\s*\/\/.*$/gm, '');
		for (const match of text.matchAll(/(?<![\w.$])(?:w|aiWord)\(/g)) {
			const read = argumentFirstRead(text, match.index + match[0].length);
			if (read.isBuilt) builtList.push(`${source.file}: w(${read.argText})`);
			else if (read.literalList.length === 0) indirectList.push({ file: source.file, argText: read.argText });
			for (const literal of read.literalList) textSet.add(literal);
		}
	}
	return { textList: [...textSet], builtList, indirectList };
}

// a table of the code, from its name to its closing line: the values of one of its keys
function tableValueListGet(file, name, key) {
	const source = readFileSync(join(comp, file), 'utf8');
	const start = source.indexOf(name);
	assert.ok(start >= 0, `${file} has no ${name}`);
	const endList = ['\n]', '\n}'].map((close) => source.indexOf(close, start)).filter((index) => index > 0);
	const block = source.slice(start, Math.min(...endList));
	return [...block.matchAll(new RegExp(`\\b${key}:\\s*'((?:[^'\\\\]|\\\\.)*)'`, 'g'))].map((match) => textUnescape(match[1]));
}

// THE TEXTS THAT REACH THE WORD FUNCTION FROM A TABLE OF THE CODE, by the call that draws them:
//   file -> { the argument of the call, as it is written -> the texts it may be }
// A call that gives no literal and is not listed here fails the test: list it, with the table (or
// the list) its texts are written in.
function indirectByCallGet() {
	const keepLabelList = AGENT_KEY_KEEP_SEG_LIST.map((one) => one.label);
	return {
		// the state of a tool on its row
		'chat/ChatMessageList.jsx': { 'view.label': tableValueListGet('chat/ChatMessageList.jsx', 'const TOOL_STATE_VIEW', 'label') },
		// where a key is kept: the two states of the switch
		'service/AgentKeyDialog.jsx': { 'one.label': keepLabelList, 'one.title': AGENT_KEY_KEEP_SEG_LIST.map((one) => one.title) },
		'service/agent-service-view.js': { 'found.label': keepLabelList },
		// the note of a model asked from the page
		'direct/claude-direct-harness.js': { 'model.note': CLAUDE_DIRECT_MODEL_LIST.map((model) => model.note).filter(Boolean) },
	};
}

const indirectTextListGet = () => Object.values(indirectByCallGet()).flatMap((byArgText) => Object.values(byArgText).flat());

const languageReset = () => {
	aiLanguageSet(null);
	aiWordSet(null);
};

test('every text the sources give to the word function has its Japanese', () => {
	const { textList, builtList } = sourceRead();
	assert.ok(textList.length > 150, `only ${textList.length} texts found: the search is broken`);
	// a text is given whole, with places for its values ({count}): a text built in the call has no entry
	assert.deepEqual(builtList, []);
	assert.deepEqual(textList.filter((text) => AI_WORD_JA[text] === undefined), []);
});

test('a text that reaches the word function from a table of the code has its Japanese', () => {
	const byCall = indirectByCallGet();
	const { indirectList } = sourceRead();
	const callText = (file, argText) => `${file}: w(${argText})`;
	// every call that gives no literal is listed, with where its texts are written
	assert.deepEqual(indirectList.filter((call) => !byCall[call.file]?.[call.argText]).map((call) => callText(call.file, call.argText)), []);
	// and nothing is listed that the sources do no more
	const listedList = Object.entries(byCall).flatMap(([file, byArgText]) => Object.keys(byArgText).map((argText) => ({ file, argText })));
	assert.deepEqual(listedList.filter((listed) => !indirectList.some((call) => call.file === listed.file && call.argText === listed.argText)).map((listed) => callText(listed.file, listed.argText)), []);
	const textList = indirectTextListGet();
	// seven states of a tool, two places of a key (a name and a meaning each), a note per model
	assert.ok(textList.length >= 7 + 4 + 4, `only ${textList.length} texts found: a table is read wrong`);
	assert.ok(textList.every((text) => typeof text === 'string' && text !== ''));
	assert.deepEqual(textList.filter((text) => AI_WORD_JA[text] === undefined), []);
});

test('a translation keeps the places of its text', () => {
	const placeListGet = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');
	const wrongList = Object.entries(AI_WORD_JA)
		.filter(([text, word]) => typeof word !== 'string' || word === '' || placeListGet(word) !== placeListGet(text))
		.map(([text]) => text);
	assert.deepEqual(wrongList, []);
});

test('the dictionary holds no text the sources do not give', () => {
	const usedSet = new Set([...sourceRead().textList, ...indirectTextListGet()]);
	assert.deepEqual(Object.keys(AI_WORD_JA).filter((text) => !usedSet.has(text)), []);
});

test('the dictionary says a text once', () => {
	// an object written with a text twice keeps the last without a word: read from the file as it is written
	const source = readFileSync(join(here, 'ai-word-ja.js'), 'utf8');
	const keyList = [...source.matchAll(/^\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_$][\w$]*))\s*:/gm)].map((match) => textUnescape(match[1] ?? match[2] ?? match[3]));
	assert.deepEqual(keyList.filter((key, index) => keyList.indexOf(key) !== index), []);
	// every entry stands at the start of a line of its own, so the search above sees all of them
	assert.equal(keyList.length, Object.keys(AI_WORD_JA).length);
});

test('the search reads a call as it is written', () => {
	const read = (source) => argumentFirstRead(source, source.indexOf('(') + 1);
	assert.deepEqual(read("w('Send')").literalList, ['Send']);
	assert.deepEqual(read("w('{name} is {size} (at most {sizeMax})', { name: w('a file') })").literalList, ['{name} is {size} (at most {sizeMax})']);
	assert.deepEqual(read("w(count === 1 ? '{count} file' : '{count} files', { count })").literalList, ['{count} file', '{count} files']);
	assert.deepEqual(read("w(isOpen ? 'Close' : (isBusy ? 'Wait' : 'Open'))").literalList, ['Close', 'Wait', 'Open']);
	// what is compared, handed to a function or names a key is no text of the call
	assert.deepEqual(read("w(state === 'done' ? 'Done' : labelOf('other'))").literalList, ['Done']);
	assert.deepEqual(read("w(LABEL['done'])"), { argText: "LABEL['done']", literalList: [], isBuilt: false });
	assert.deepEqual(read("w(found ? found.label : '')"), { argText: "found ? found.label : ''", literalList: [], isBuilt: false });
	assert.equal(read('w(`${count} files`)').isBuilt, true);
	assert.deepEqual(read("w('it\\'s here, now')").literalList, ["it's here, now"]);
});

test('aiWord: English as it is written, Japanese where the page shows it', () => {
	try {
		languageReset();
		assert.equal(aiLanguageGet(), 'en');
		assert.equal(aiWord('Send'), 'Send');
		assert.equal(aiWord('Remove {name}', { name: 'a.png' }), 'Remove a.png');
		aiLanguageSet(() => 'ja');
		assert.equal(aiLanguageGet(), 'ja');
		assert.equal(aiWord('Send'), '送信');
		assert.equal(aiWord('Remove {name}', { name: 'a.png' }), 'a.png を削除');
		assert.equal(aiWordTranslate('ja', 'Cancel'), 'キャンセル');
		assert.equal(aiWordTranslate('en', 'Cancel'), 'Cancel');
		// a language the package has not, and a page that fails to say one: English
		aiLanguageSet(() => 'fr');
		assert.deepEqual([aiLanguageGet(), aiWord('Send')], ['en', 'Send']);
		aiLanguageSet(() => { throw new Error('no language yet'); });
		assert.deepEqual([aiLanguageGet(), aiWord('Send')], ['en', 'Send']);
	} finally {
		languageReset();
	}
});

test('aiWord: the places of a text are filled by name, in any language', () => {
	try {
		languageReset();
		assert.equal(aiWordFill('{total} tokens ({prompt} in, {completion} out)', { total: 15, prompt: 10, completion: 5 }), '15 tokens (10 in, 5 out)');
		// a place nothing fills is kept as written; so is a brace that is no place
		assert.equal(aiWordFill('{count} of {total}', { count: 0 }), '0 of {total}');
		assert.equal(aiWordFill('{count} kept', { count: null }), '{count} kept');
		assert.equal(aiWord('{{ refers to something'), '{{ refers to something');
		aiLanguageSet(() => 'ja');
		assert.equal(aiWord('{total} tokens ({prompt} in, {completion} out)', { total: '1,234', prompt: '1,200', completion: 34 }), '1,234 トークン（入力 1,200、出力 34）');
	} finally {
		languageReset();
	}
});

test('aiWord: a text no dictionary has is drawn as written, and listed', () => {
	try {
		languageReset();
		aiLanguageSet(() => 'ja');
		assert.equal(aiWord('A text no dictionary has'), 'A text no dictionary has');
		assert.equal(aiWord('{count} texts no dictionary has', { count: 2 }), '2 texts no dictionary has');
		assert.ok(aiWordMissingList().includes('ja: A text no dictionary has'));
		assert.ok(aiWordMissingList().includes('ja: {count} texts no dictionary has'));
		// a text the dictionary has is not listed; neither is one drawn in English
		assert.equal(aiWord('Send'), '送信');
		aiLanguageSet(null);
		assert.equal(aiWord('Another text no dictionary has'), 'Another text no dictionary has');
		assert.deepEqual(aiWordMissingList().filter((one) => /Send|Another text/.test(one)), []);
		// what is no text is handed back as it is
		assert.equal(aiWord(''), '');
		assert.equal(aiWord(undefined), undefined);
	} finally {
		languageReset();
	}
});

test('aiWordSet: a page that words the package itself, and the dictionaries again', () => {
	try {
		languageReset();
		aiLanguageSet(() => 'ja');
		aiWordSet((text, valueByName) => `[${aiWordFill(text, valueByName)}]`);
		assert.equal(aiWord('Send'), '[Send]');
		assert.equal(aiWord('Remove {name}', { name: 'a.png' }), '[Remove a.png]');
		aiWordSet(null);
		assert.equal(aiWord('Send'), '送信');
		// what is no function is no wording: the dictionaries
		aiWordSet('ja');
		assert.equal(aiWord('Send'), '送信');
	} finally {
		languageReset();
	}
});

test('a text is read when it is drawn: what a table and a store say follows the language shown', async () => {
	const language = observable.box('en');
	const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
	let stop = () => {};
	try {
		languageReset();
		aiLanguageSet(() => language.get());
		// a note of a model and the note of the keys, of a harness made while English was shown
		const harness = claudeDirectHarness.create({});
		const model = (await harness.modelList()).data.data.find((one) => one.isDefault);
		assert.equal(model.note, 'the default');
		assert.match(harness.keyNote, /straight from this browser/);
		assert.equal(agentKeyResolvedTextGet({ source: 'none', isDefault: true }), 'default · none');
		// why a store is not ready, read by whatever follows it (an observer, here an autorun)
		const store = new AgentServiceStore({ harnessCreate: claudeDirectHarness.create, storageKey: 'word-test', storage: { tab: storage, browser: storage } });
		const seenList = [];
		stop = autorun(() => seenList.push(store.unreadyReason));
		runInAction(() => language.set('ja'));
		assert.deepEqual(seenList, ['Getting ready…', '準備中…']);
		assert.equal(model.note, AI_WORD_JA['the default']);
		assert.equal(harness.keyNote, AI_WORD_JA['Claude is asked straight from this browser: your key goes to the Claude API with each request, and to nobody else. What you ask is billed to the account of the key.']);
		assert.equal(agentKeyResolvedTextGet({ source: 'none', isDefault: true }), '既定 · なし');
		assert.equal(agentKeyResolvedTextGet({ source: 'group', group: { label: 'Team' }, isDefault: false }), 'Team（共有）');
		runInAction(() => language.set('en'));
		assert.deepEqual([seenList.at(-1), model.note], ['Getting ready…', 'the default']);
	} finally {
		stop();
		languageReset();
	}
});
