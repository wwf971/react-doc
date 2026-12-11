import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { autorun, observable, runInAction } from 'mobx';
import { PUBLIC_LINK_STATE_WORD, PUBLIC_LINK_WHY_WORD, publicLinkDraftProblemGet, publicLinkDurationLabelOf, publicLinkRefusalTextGet, publicLinkValidityListOf } from '../link/public-link.js';
import { publicLinkApiMemoryCreate } from '../link/public-link-api-memory.js';
import { PublicLinkStore } from '../link/PublicLinkStore.js';
import { PUBLIC_LINK_WORD_JA } from './public-link-word-ja.js';
import {
	PUBLIC_LINK_LANGUAGE_LIST, publicLinkLanguageGet, publicLinkLanguageSet, publicLinkWord, publicLinkWordFill, publicLinkWordMissingList, publicLinkWordSet, publicLinkWordTranslate,
} from './public-link-word.js';

// The words of the package (public-link-word.js): every text its sources give to the word function
// has its Japanese, and so has every text that reaches the function from a table of the code; a
// translation keeps the places of its text; the dictionary holds no text no source gives. The
// sources are read as they are when the test runs.

const here = dirname(fileURLToPath(import.meta.url));
const comp = join(here, '..');
// not searched: the demonstration stays English, and this folder is the words themselves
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

// what the sources give to the word function (w, or publicLinkWord by its own name):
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
		for (const match of text.matchAll(/(?<![\w.$])(?:w|publicLinkWord)\(/g)) {
			const read = argumentFirstRead(text, match.index + match[0].length);
			if (read.isBuilt) builtList.push(`${source.file}: w(${read.argText})`);
			else if (read.literalList.length === 0) indirectList.push({ file: source.file, argText: read.argText });
			for (const literal of read.literalList) textSet.add(literal);
		}
	}
	return { textList: [...textSet], builtList, indirectList };
}

// THE TEXTS THAT REACH THE WORD FUNCTION FROM A TABLE OF THE CODE, by the call that draws them:
//   file -> { the argument of the call, as it is written -> the texts it may be }
// A call that gives no literal and is not listed here fails the test: list it, with the table (or
// the list) its texts are written in.
function indirectByCallGet() {
	const stateWordList = Object.values(PUBLIC_LINK_STATE_WORD);
	return {
		// the state of a link in its row
		'link/PublicLinkPanel.jsx': { 'PUBLIC_LINK_STATE_WORD[state]': stateWordList },
		// the state of a link in its details, and why each state of its history began
		'link/PublicLinkDetail.jsx': { 'PUBLIC_LINK_STATE_WORD[state]': stateWordList, 'PUBLIC_LINK_WHY_WORD[row.why]': Object.values(PUBLIC_LINK_WHY_WORD) },
	};
}

const indirectTextListGet = () => Object.values(indirectByCallGet()).flatMap((byArgText) => Object.values(byArgText).flat());

const languageReset = () => {
	publicLinkLanguageSet(null);
	publicLinkWordSet(null);
};

test('every text the sources give to the word function has its Japanese', () => {
	const { textList, builtList } = sourceRead();
	assert.ok(textList.length > 120, `only ${textList.length} texts found: the search is broken`);
	// a text is given whole, with places for its values ({count}): a text built in the call has no entry
	assert.deepEqual(builtList, []);
	assert.deepEqual(textList.filter((text) => PUBLIC_LINK_WORD_JA[text] === undefined), []);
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
	// three states of a link, drawn in two places, and four reasons a state began
	assert.ok(textList.length >= 3 + 3 + 4, `only ${textList.length} texts found: a table is read wrong`);
	assert.ok(textList.every((text) => typeof text === 'string' && text !== ''));
	assert.deepEqual(textList.filter((text) => PUBLIC_LINK_WORD_JA[text] === undefined), []);
});

test('a translation keeps the places of its text', () => {
	const placeListGet = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');
	const wrongList = Object.entries(PUBLIC_LINK_WORD_JA)
		.filter(([text, word]) => typeof word !== 'string' || word === '' || placeListGet(word) !== placeListGet(text))
		.map(([text]) => text);
	assert.deepEqual(wrongList, []);
});

test('the dictionary holds no text the sources do not give', () => {
	const usedSet = new Set([...sourceRead().textList, ...indirectTextListGet()]);
	assert.deepEqual(Object.keys(PUBLIC_LINK_WORD_JA).filter((text) => !usedSet.has(text)), []);
});

test('the dictionary says a text once', () => {
	// an object written with a text twice keeps the last without a word: read from the file as it is written
	const source = readFileSync(join(here, 'public-link-word-ja.js'), 'utf8');
	const keyList = [...source.matchAll(/^\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_$][\w$]*))\s*:/gm)].map((match) => textUnescape(match[1] ?? match[2] ?? match[3]));
	assert.deepEqual(keyList.filter((key, index) => keyList.indexOf(key) !== index), []);
	// every entry stands at the start of a line of its own, so the search above sees all of them
	assert.equal(keyList.length, Object.keys(PUBLIC_LINK_WORD_JA).length);
});

test('the search reads a call as it is written', () => {
	const read = (source) => argumentFirstRead(source, source.indexOf('(') + 1);
	assert.deepEqual(read("w('Copy')").literalList, ['Copy']);
	assert.deepEqual(read("w('{label}: {says} (at most {countMax})', { label: w('a link') })").literalList, ['{label}: {says} (at most {countMax})']);
	assert.deepEqual(read("w(count === 1 ? '{count} link' : '{count} links', { count })").literalList, ['{count} link', '{count} links']);
	assert.deepEqual(read("w(isOpen ? 'Close' : (isBusy ? 'Wait' : 'Open'))").literalList, ['Close', 'Wait', 'Open']);
	// what is compared, handed to a function or names a key is no text of the call
	assert.deepEqual(read("w(state === 'revoked' ? 'Revoked' : labelOf('other'))").literalList, ['Revoked']);
	assert.deepEqual(read("w(WORD['revoked'])"), { argText: "WORD['revoked']", literalList: [], isBuilt: false });
	assert.deepEqual(read("w(found ? found.label : '')"), { argText: "found ? found.label : ''", literalList: [], isBuilt: false });
	assert.equal(read('w(`${count} links`)').isBuilt, true);
	assert.deepEqual(read("w('it\\'s here, now')").literalList, ["it's here, now"]);
});

test('publicLinkWord: English as it is written, Japanese where the page shows it', () => {
	try {
		languageReset();
		assert.deepEqual(PUBLIC_LINK_LANGUAGE_LIST, ['en', 'ja']);
		assert.equal(publicLinkLanguageGet(), 'en');
		assert.equal(publicLinkWord('Copy'), 'Copy');
		assert.equal(publicLinkWord('revoked {time}', { time: '12-04 10:00 +09' }), 'revoked 12-04 10:00 +09');
		publicLinkLanguageSet(() => 'ja');
		assert.equal(publicLinkLanguageGet(), 'ja');
		assert.equal(publicLinkWord('Copy'), 'コピー');
		assert.equal(publicLinkWord('revoked {time}', { time: '12-04 10:00 +09' }), '12-04 10:00 +09 無効化');
		assert.equal(publicLinkWordTranslate('ja', 'Cancel'), 'やめる');
		assert.equal(publicLinkWordTranslate('en', 'Cancel'), 'Cancel');
		// a language the package has not, and a page that fails to say one: English
		publicLinkLanguageSet(() => 'fr');
		assert.deepEqual([publicLinkLanguageGet(), publicLinkWord('Copy')], ['en', 'Copy']);
		publicLinkLanguageSet(() => { throw new Error('no language yet'); });
		assert.deepEqual([publicLinkLanguageGet(), publicLinkWord('Copy')], ['en', 'Copy']);
	} finally {
		languageReset();
	}
});

test('publicLinkWord: the places of a text are filled by name, in any language', () => {
	try {
		languageReset();
		assert.equal(publicLinkWordFill('{count} links, {active} active', { count: 3, active: 2 }), '3 links, 2 active');
		// a place nothing fills is kept as written; so is a brace that is no place
		assert.equal(publicLinkWordFill('{count} of {total}', { count: 0 }), '0 of {total}');
		assert.equal(publicLinkWordFill('{count} active', { count: null }), '{count} active');
		assert.equal(publicLinkWord('{{ is no place'), '{{ is no place');
		publicLinkLanguageSet(() => 'ja');
		assert.equal(publicLinkWord('{count} links, {active} active', { count: 3, active: 2 }), '3 件（有効 2 件）');
		assert.equal(publicLinkWord('at most {countMax} links that are not revoked are kept; {count} are now', { countMax: 5, count: 4 }), '無効化されていないリンクは最大 5 件まで保持できます（現在 4 件）');
	} finally {
		languageReset();
	}
});

test('publicLinkWord: a text no dictionary has is drawn as written, and listed', () => {
	try {
		languageReset();
		publicLinkLanguageSet(() => 'ja');
		assert.equal(publicLinkWord('A text no dictionary has'), 'A text no dictionary has');
		assert.equal(publicLinkWord('{count} texts no dictionary has', { count: 2 }), '2 texts no dictionary has');
		assert.ok(publicLinkWordMissingList().includes('ja: A text no dictionary has'));
		assert.ok(publicLinkWordMissingList().includes('ja: {count} texts no dictionary has'));
		// a text the dictionary has is not listed; neither is one drawn in English
		assert.equal(publicLinkWord('Copy'), 'コピー');
		publicLinkLanguageSet(null);
		assert.equal(publicLinkWord('Another text no dictionary has'), 'Another text no dictionary has');
		assert.deepEqual(publicLinkWordMissingList().filter((one) => /Copy|Another text/.test(one)), []);
		// what is no text is handed back as it is
		assert.equal(publicLinkWord(''), '');
		assert.equal(publicLinkWord(undefined), undefined);
	} finally {
		languageReset();
	}
});

test('publicLinkWordSet: a page that words the package itself, and the dictionaries again', () => {
	try {
		languageReset();
		publicLinkLanguageSet(() => 'ja');
		publicLinkWordSet((text, valueByName) => `[${publicLinkWordFill(text, valueByName)}]`);
		assert.equal(publicLinkWord('Copy'), '[Copy]');
		assert.equal(publicLinkWord('ended {time}', { time: '10:00 +09' }), '[ended 10:00 +09]');
		publicLinkWordSet(null);
		assert.equal(publicLinkWord('Copy'), 'コピー');
		// what is no function is no wording: the dictionaries
		publicLinkWordSet('ja');
		assert.equal(publicLinkWord('Copy'), 'コピー');
	} finally {
		languageReset();
	}
});

test('a text is read when it is drawn: what a table, a list and a store say follows the language shown', async () => {
	const language = observable.box('en');
	const permissionList = [{ id: 'read', label: 'Read', says: 'it is shown' }];
	const store = new PublicLinkStore({ api: publicLinkApiMemoryCreate({ permissionList, linkCountMax: 1 }), target: { documentId: 'd1' } });
	let stop = () => {};
	try {
		languageReset();
		publicLinkLanguageSet(() => language.get());
		// the validities of a list made while English was shown, and one length of time
		const validityList = publicLinkValidityListOf(undefined);
		assert.deepEqual(validityList.map((one) => one.label), ['1 hour', '24 hours', '7 days', '30 days', 'No end']);
		assert.deepEqual([60, 90, 120, 1].map(publicLinkDurationLabelOf), ['1 minute', '90 seconds', '2 minutes', '1 second']);
		// why no link can be issued, read by whatever follows the store (an observer, here an autorun)
		await store.load();
		await store.create({ permissionList: ['read'], expire: 'none' });
		const seenList = [];
		stop = autorun(() => seenList.push(store.issueReason));
		const refused = await store.create({ permissionList: ['read'], expire: 'none' });
		assert.equal(refused.code, -10);
		runInAction(() => language.set('ja'));
		assert.deepEqual(seenList, ['the limit of 1 link is reached: revoke one, or forget one that has expired', PUBLIC_LINK_WORD_JA['the limit of {count} link is reached: revoke one, or forget one that has expired'].replace('{count}', '1')]);
		assert.equal(store.refusalTextOf(refused), seenList[1]);
		assert.deepEqual(validityList.map((one) => one.label), ['1 時間', '24 時間', '7 日間', '30 日間', '無期限']);
		assert.deepEqual(store.validityList.map((one) => one.label), ['1 時間', '24 時間', '7 日間', '30 日間', '無期限']);
		assert.deepEqual([60, 90, 120, 1].map(publicLinkDurationLabelOf), ['1 分間', '90 秒間', '2 分間', '1 秒間']);
		// the tables of the code stay as they are written: a state and a reason are worded where they are drawn
		assert.deepEqual([PUBLIC_LINK_STATE_WORD.revoked, publicLinkWord(PUBLIC_LINK_STATE_WORD.revoked)], ['Revoked', '無効化済']);
		assert.deepEqual([PUBLIC_LINK_WHY_WORD.timePassed, publicLinkWord(PUBLIC_LINK_WHY_WORD.timePassed)], ['its time passed', '有効期間が終了']);
		assert.equal(publicLinkRefusalTextGet({ code: -3 }), 'このリンクはもうありません');
		assert.equal(publicLinkDraftProblemGet({ permissionList: ['read'], note: 'x'.repeat(201) }), 'メモが 200 文字を超えています');
		assert.equal((await new PublicLinkStore({ target: {} }).load()).message, 'このページにはリンク API が設定されていません');
		// what a service answered is drawn as it comes, and so are the words of the host
		assert.equal(publicLinkRefusalTextGet({ code: -8, message: 'your account holds no role that issues links' }), 'your account holds no role that issues links');
		assert.equal(store.describe.permissionList[0].label, 'Read');
		runInAction(() => language.set('en'));
		assert.deepEqual([seenList.at(-1), validityList.at(-1).label], [seenList[0], 'No end']);
	} finally {
		stop();
		store.dispose();
		languageReset();
	}
});
