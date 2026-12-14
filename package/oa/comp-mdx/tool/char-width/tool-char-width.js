import { TOOL_CHAR_WIDTH_PAIR_BY_GROUP, TOOL_CHAR_WIDTH_UNICODE_VERSION } from './tool-char-width-data.js';

// The converter between 全角 and 半角 (doc/tool-char-width.md): a text written to full width or to half
// width, by groups of pairs the reader switches on and off. Pure: no React, no page. The pairs are read
// from Unicode by script-build/tool-char-width-data-build.py into tool-char-width-data.js.
//
// Three sorts of groups:
//   width    a character and its other width, both ways: Ａ A, ガ ｶﾞ (one and two), ￥ ¥, ← ￩, ㄱ ﾡ
//   square   one character standing for several, Japanese words: ㍼ 昭和, ㈱ (株), ㌔ キロ. Each is kept,
//            unfolded (㍼ → 昭和) or joined (昭和 → ㍼, any width: （株） and ｷﾛ join too), in either
//            direction; by default unfolded to full width, joined to half width (era names and company
//            marks only: a word in a square joins inside a longer word too, トンネル → ㌧ネル)
//   unfold   the other characters standing for others, unfolded only (① 1, ㎏ kg, Ⅳ IV, ℡ TEL, ﬁ fi):
//            joining them back would take every 1 for a ①. What they unfold to is then written at the
//            width asked (㎏ → ｋｇ to full width)
// and hiragana, to half width only, as the katakana of half width (が → ｶﾞ: hiragana has none).
//
// A conversion answers its text as segments, each changed one with what it was and its group, so a
// reader sees every change (toolCharWidthConvert).

export { TOOL_CHAR_WIDTH_UNICODE_VERSION };

export const TOOL_CHAR_WIDTH_DIRECTION_LIST = Object.freeze([
	{ id: 'full', label: '→ 全角', title: 'To full width' },
	{ id: 'half', label: '→ 半角', title: 'To half width' },
]);

// the groups; example [full side, half side] (square, unfold: [the characters, the one standing for them])
export const TOOL_CHAR_WIDTH_GROUP_LIST = Object.freeze([
	{ id: 'ascii', kind: 'width', label: 'Letters, digits, symbols', example: ['Ａ', 'A'] },
	{ id: 'space', kind: 'width', label: 'Space', example: ['全角スペース', 'space'] },
	{ id: 'katakana', kind: 'width', label: 'Katakana', example: ['ガ', 'ｶﾞ'] },
	{ id: 'hiragana', kind: 'hiragana', label: 'Hiragana as katakana', example: ['が', 'ｶﾞ'], directionList: ['half'] },
	{ id: 'sign', kind: 'width', label: 'Yen and other signs', example: ['￥', '¥'] },
	{ id: 'arrow', kind: 'width', label: 'Arrows and shapes', example: ['←', '￩'] },
	{ id: 'hangul', kind: 'width', label: 'Hangul', example: ['ㄱ', 'ﾡ'] },
	{ id: 'compat', kind: 'unfold', label: 'Others standing for several', example: ['1, kg', '①, ㎏'] },
	{ id: 'era', kind: 'square', label: 'Era names, company marks', example: ['昭和', '㍼'] },
	{ id: 'square', kind: 'square', label: 'Katakana words in a square', example: ['キロ', '㌔'] },
]);

export const TOOL_CHAR_WIDTH_SQUARE_MODE_LIST = Object.freeze(['keep', 'unfold', 'join']);

// what each direction starts with: everything a reader of that width expects, nothing that changes a
// text more than it says (arrows made half width, ① unfolded to full width, words joined into squares
// inside longer words)
export function toolCharWidthSettingDefault(direction) {
	return direction === 'full'
		? { groupIdList: ['ascii', 'space', 'katakana', 'sign', 'arrow', 'hangul'], modeByGroup: { era: 'unfold', square: 'unfold' } }
		: { groupIdList: ['ascii', 'space', 'katakana', 'sign', 'hangul', 'compat'], modeByGroup: { era: 'join', square: 'keep' } };
}

export function toolCharWidthGroupOf(groupId) {
	return TOOL_CHAR_WIDTH_GROUP_LIST.find((group) => group.id === groupId) ?? null;
}

// the pairs of a group, as in tool-char-width-data.js
export function toolCharWidthPairList(groupId) {
	return TOOL_CHAR_WIDTH_PAIR_BY_GROUP[groupId] ?? [];
}

const VOICED_MARK_SET = new Set(['゙', '゚', 'ﾞ', 'ﾟ']);
const tableCache = new Map();

// the maps of a direction and its setting: width (the characters changed one for one, or one for two:
// ガ ｶﾞ, keys of one or two characters), unfold (a character for the ones it stands for), join (the
// characters, as NFKC writes them, for the one standing for them)
function tableOf(direction, setting) {
	const key = `${direction}|${[...setting.groupIdList].sort().join(',')}|${setting.modeByGroup?.era}|${setting.modeByGroup?.square}`;
	if (tableCache.has(key)) return tableCache.get(key);
	const isOn = new Set(setting.groupIdList);
	const width = new Map();
	const unfold = new Map();
	const join = new Map();
	const katakanaHalf = new Map();
	for (const group of TOOL_CHAR_WIDTH_GROUP_LIST) {
		const pairList = toolCharWidthPairList(group.id);
		if (group.kind === 'width' && isOn.has(group.id)) {
			for (const [full, half] of pairList) {
				if (direction === 'full') width.set(half, { text: full, groupId: group.id });
				else {
					width.set(full, { text: half, groupId: group.id });
					// a katakana written with a combining mark (カ followed by U+3099) is the same character
					const decomposed = full.normalize('NFD');
					if (decomposed !== full) width.set(decomposed, { text: half, groupId: group.id });
				}
			}
		}
		if (group.id === 'katakana') for (const [full, half] of pairList) katakanaHalf.set(full, half);
		const mode = group.kind === 'square' ? setting.modeByGroup?.[group.id] ?? 'keep' : group.kind === 'unfold' && isOn.has(group.id) ? 'unfold' : 'keep';
		if (mode === 'unfold') for (const [char, plain] of pairList) unfold.set(char, { text: plain, groupId: group.id });
		if (mode === 'join') for (const [char, plain] of pairList) join.set(plain, { text: char, groupId: group.id });
	}
	const joinFirstSet = new Set([...join.keys()].map((plain) => Array.from(plain)[0]));
	const joinLengthMax = Math.max(0, ...[...join.keys()].map((plain) => Array.from(plain).length * 2));
	const table = { width, unfold, join, joinFirstSet, joinLengthMax, katakanaHalf, isHiragana: direction === 'half' && isOn.has('hiragana'), isKatakana: isOn.has('katakana') };
	tableCache.set(key, table);
	return table;
}

// the longest key of the width map at a place: two characters first (ｶﾞ, カ + U+3099), then one
function widthAt(charList, index, width) {
	if (index + 1 < charList.length) {
		const two = charList[index] + charList[index + 1];
		if (width.has(two)) return { ...width.get(two), length: 2 };
	}
	return width.has(charList[index]) ? { ...width.get(charList[index]), length: 1 } : null;
}

// a text through the width map, character by character (what a character unfolds to)
function widthText(text, width) {
	const charList = Array.from(text);
	let out = '';
	for (let index = 0; index < charList.length;) {
		const found = widthAt(charList, index, width);
		out += found ? found.text : charList[index];
		index += found ? found.length : 1;
	}
	return out;
}

// the longest run of characters at a place that NFKC writes as the characters of a square joined
// (昭和, （株）, ｷﾛ); never one cut before a voiced mark (ｷﾞ is not キ)
function joinAt(charList, index, table) {
	if (!table.join.size) return null;
	const first = charList[index].normalize('NFKC')[0];
	if (!table.joinFirstSet.has(first)) return null;
	for (let length = Math.min(table.joinLengthMax, charList.length - index); length >= 2; length -= 1) {
		if (VOICED_MARK_SET.has(charList[index + length])) continue;
		const written = charList.slice(index, index + length).join('');
		const found = table.join.get(written.normalize('NFKC'));
		if (found) return { ...found, length, from: written };
	}
	return null;
}

const HIRAGANA_FIRST = 0x3041;
const HIRAGANA_LAST = 0x3096;
const KATAKANA_KEPT_REGEX = /[゠-ヿㇰ-ㇿ]/u;

// A text written to a width (direction: full | half) by a setting ({ groupIdList, modeByGroup }):
//   segmentList   [{ text, from?, groupId? }]: the text in order; a changed one says what it was and why
//   countByGroup  { groupId: how many changes }
//   keptList      the katakana left as they are, having no half-width form (ヵ ヶ ヮ)
//   text          the text written
export function toolCharWidthConvert(textGiven, { direction = 'half', setting = toolCharWidthSettingDefault(direction) } = {}) {
	const table = tableOf(direction, setting);
	const charList = Array.from(String(textGiven ?? ''));
	const segmentList = [];
	const countByGroup = {};
	const keptSet = new Set();
	let plain = '';
	const changeAdd = (text, from, groupId) => {
		if (text === from) {
			plain += text;
			return;
		}
		if (plain) segmentList.push({ text: plain });
		plain = '';
		segmentList.push({ text, from, groupId });
		countByGroup[groupId] = (countByGroup[groupId] ?? 0) + 1;
	};
	for (let index = 0; index < charList.length;) {
		const char = charList[index];
		const joined = joinAt(charList, index, table);
		if (joined) {
			changeAdd(joined.text, joined.from, joined.groupId);
			index += joined.length;
			continue;
		}
		const unfolded = table.unfold.get(char);
		if (unfolded) {
			changeAdd(widthText(unfolded.text, table.width), char, unfolded.groupId);
			index += 1;
			continue;
		}
		const code = char.codePointAt(0);
		if (table.isHiragana && code >= HIRAGANA_FIRST && code <= HIRAGANA_LAST) {
			const isMarked = charList[index + 1] === '゙' || charList[index + 1] === '゚';
			const written = isMarked ? char + charList[index + 1] : char;
			const katakana = Array.from(written.normalize('NFC')).map((one) => String.fromCodePoint(one.codePointAt(0) + 0x60)).join('');
			const half = table.katakanaHalf.get(katakana);
			if (half) changeAdd(half, written, 'hiragana');
			else {
				plain += written;
				keptSet.add(written);
			}
			index += written.length === 1 ? 1 : 2;
			continue;
		}
		const found = widthAt(charList, index, table.width);
		if (found) {
			const from = charList.slice(index, index + found.length).join('');
			changeAdd(found.text, from, found.groupId);
			index += found.length;
			continue;
		}
		if (direction === 'half' && table.isKatakana && KATAKANA_KEPT_REGEX.test(char)) keptSet.add(char);
		plain += char;
		index += 1;
	}
	if (plain) segmentList.push({ text: plain });
	return { segmentList, countByGroup, keptList: [...keptSet], text: segmentList.map((segment) => segment.text).join('') };
}

// what a conversion changed, in words: 12 changed: 5 letters, digits, symbols · 3 katakana
export function toolCharWidthSummary({ countByGroup }) {
	const partList = TOOL_CHAR_WIDTH_GROUP_LIST.filter((group) => countByGroup[group.id]).map((group) => `${countByGroup[group.id]} ${group.label.toLowerCase()}`);
	const total = Object.values(countByGroup).reduce((sum, count) => sum + count, 0);
	return total ? `${total} changed: ${partList.join(' · ')}` : 'Nothing changed.';
}
