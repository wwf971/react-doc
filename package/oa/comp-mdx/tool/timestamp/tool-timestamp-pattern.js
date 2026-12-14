import {
	toolMomentFields, toolMomentIsInRange, toolMomentOfFields, toolMomentOfMs, toolMomentOfNumber, toolTimestampDigitCount,
	toolTimestampNumberRead, toolTimestampUnitGuess, toolTimestampUnitOf, toolUtcMsOf, toolZoneLabel, toolZoneTextRead,
} from './tool-timestamp.js';

// How a text is read as a moment (doc/tool-timestamp.md#reading-a-text): by a pattern, or recognized.
//
// A **pattern** says where each part of a time stands in a text, in the tokens of Day.js and Moment
// (YYYY-MM-DD HH:mm:ss), with a part that may be missing in [ ] (as Java writes one) and words kept as
// they are in ' ' ('T', 'at '). A letter that is no token stands for itself (the T of ISO 8601, 年, 時).
// A space stands for any spaces, or none. A pattern of strftime (%Y-%m-%d %H:%M:%S) is read too.
//
//   YYYY YY      the year (YY: 69 to 99 in the 1900s, 00 to 68 in the 2000s)
//   M MM         the month (MM: two digits)        MMM MMMM  its name: Dec, December
//   D DD         the day (D: 10th too)             ddd dddd  the day of the week: Thu, Thursday, 木
//   H HH h hh    the hour (with A: 1 to 12)         A a       AM, PM, a.m., 午前, 午後
//   m mm         the minute                        s ss      the second
//   S            decimals of the second: any number of digits; SS, SSS, …: exactly as many
//   Z            the zone: Z, UTC, +09:00, +0900, +09, GMT+9, JST, Asia/Tokyo
//   E e          a Japanese era and its year: 令和8, R8, 平成元
//   X x          a unix timestamp in seconds, in milliseconds
//
// **Recognizing** a text tries every common pattern (TOOL_TIMESTAMP_PATTERN_LIST) and the number it may
// be, and answers every reading found, the likeliest first, so a text read two ways (12/10/2026: the
// 10th of December or the 12th of October; 20261210: a day, or a timestamp of 1970) offers the other.
//
// A reading:
//   { id, kind: number | pattern | word, label, pattern, ns, unitId?, unitReason?, isZoneWritten,
//     noteList: what was taken for what is not written (no zone: read in +09), warningList }

const MONTH_NAME_LIST = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WEEKDAY_NAME_LIST = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_KANJI = '日月火水木金土';
// the eras of Japan: the year before their first (令和1 is 2019)
const ERA_YEAR_BEFORE = Object.freeze({ 令和: 2018, r: 2018, 平成: 1988, h: 1988, 昭和: 1925, s: 1925, 大正: 1911, t: 1911, 明治: 1867, m: 1867 });

const ZONE_REGEX = '\\s*((?:[a-z_]+(?:/[a-z0-9_+-]+)+|z(?![a-z])|(?:utc|gmt)(?:\\s*[+-]\\d{1,2}(?::?\\d{2})?)?|[+-]\\d{1,2}(?::?\\d{2})?|[a-z]{2,5}(?![a-z]))(?:\\s*\\([^)]*\\))?)';
const MERIDIEM_REGEX = '\\s*((?:am|pm|a\\.m\\.|p\\.m\\.)(?![a-z])|午前|午後)';
const WEEKDAY_REGEX = '([a-z]{2,9}\\.?|[日月火水木金土](?:曜日?)?)';

// the tokens of a pattern, the longest first where one starts another; each regex has one group
const TOKEN_LIST = Object.freeze([
	{ token: 'YYYY', field: 'year', regex: '(\\d{4})', label: 'the year (4 digits)' },
	{ token: 'YY', field: 'yearShort', regex: '(\\d{2})', label: 'the year (2 digits)' },
	{ token: 'MMMM', field: 'monthName', regex: '([a-z]{3,9}\\.?)', label: 'the name of the month' },
	{ token: 'MMM', field: 'monthName', regex: '([a-z]{3,9}\\.?)', label: 'the name of the month' },
	{ token: 'MM', field: 'month', regex: '(\\d{2})', label: 'the month (2 digits)' },
	{ token: 'M', field: 'month', regex: '(\\d{1,2})', label: 'the month' },
	{ token: 'DD', field: 'day', regex: '(\\d{2})', label: 'the day (2 digits)' },
	{ token: 'D', field: 'day', regex: '(\\d{1,2})(?:st|nd|rd|th)?', label: 'the day' },
	{ token: 'dddd', field: 'weekday', regex: WEEKDAY_REGEX, label: 'the day of the week' },
	{ token: 'ddd', field: 'weekday', regex: WEEKDAY_REGEX, label: 'the day of the week' },
	{ token: 'HH', field: 'hour', regex: '(\\d{2})', label: 'the hour (2 digits)' },
	{ token: 'H', field: 'hour', regex: '(\\d{1,2})', label: 'the hour' },
	{ token: 'hh', field: 'hour', regex: '(\\d{2})', label: 'the hour (2 digits)' },
	{ token: 'h', field: 'hour', regex: '(\\d{1,2})', label: 'the hour' },
	{ token: 'mm', field: 'minute', regex: '(\\d{2})', label: 'the minute (2 digits)' },
	{ token: 'm', field: 'minute', regex: '(\\d{1,2})', label: 'the minute' },
	{ token: 'ss', field: 'second', regex: '(\\d{2})', label: 'the second (2 digits)' },
	{ token: 's', field: 'second', regex: '(\\d{1,2})', label: 'the second' },
	{ token: 'A', field: 'meridiem', regex: MERIDIEM_REGEX, label: 'AM or PM' },
	{ token: 'a', field: 'meridiem', regex: MERIDIEM_REGEX, label: 'AM or PM' },
	{ token: 'Z', field: 'zone', regex: ZONE_REGEX, label: 'the zone' },
	{ token: 'E', field: 'era', regex: '(令和|平成|昭和|大正|明治|[rhstm](?=\\d|元))', label: 'the era (令和, R)' },
	{ token: 'e', field: 'eraYear', regex: '(元|\\d{1,2})', label: 'the year of the era' },
	{ token: 'X', field: 'unixSecond', regex: '([+-]?\\d+(?:\\.\\d+)?)', label: 'a unix timestamp in seconds' },
	{ token: 'x', field: 'unixMilli', regex: '([+-]?\\d+(?:\\.\\d+)?)', label: 'a unix timestamp in milliseconds' },
]);

// the tokens, for a legend of the patterns (the tool's ? beside a pattern)
export const TOOL_TIMESTAMP_TOKEN_LEGEND = Object.freeze([
	{ token: 'YYYY · YY', label: 'year: 2026 · 26' },
	{ token: 'M · MM · MMM', label: 'month: 1 · 01 · Jan, January' },
	{ token: 'D · DD', label: 'day: 5 · 05 (5th too)' },
	{ token: 'ddd', label: 'day of the week: Thu, Thursday, 木 (checked)' },
	{ token: 'H · HH', label: 'hour: 9 · 09 (with A: 1 to 12)' },
	{ token: 'mm · ss', label: 'minute, second' },
	{ token: 'S · SSS', label: 'decimals of the second: any number · exactly 3' },
	{ token: 'A', label: 'AM, PM, 午前, 午後' },
	{ token: 'Z', label: 'zone: Z, UTC, +09:00, +0900, JST, Asia/Tokyo' },
	{ token: 'E e', label: 'Japanese era and its year: 令和8, R8, 平成元' },
	{ token: 'X · x', label: 'unix timestamp: seconds · milliseconds' },
	{ token: '[ … ]', label: 'a part that may be missing' },
	{ token: "' … '", label: "words kept as they are: 'T', 'at '" },
	{ token: '%Y-%m-%d', label: 'strftime is read too' },
]);

// the common patterns, in the order recognizing tries them: what the tool recognizes is exactly these
// (and a number, and now / today). Day first and month first are both tried; which comes first is the
// reader's (dayFirst)
export const TOOL_TIMESTAMP_PATTERN_LIST = Object.freeze([
	{ id: 'iso', label: 'ISO 8601', pattern: "YYYY-MM-DD'T'HH:mm[:ss[.S]][Z]", example: '2026-12-10T12:34:56.789+09:00' },
	{ id: 'date-time', label: 'Date and time', pattern: 'YYYY-M-D[ H:mm[:ss[.S]]][A][Z]', example: '2026-12-10 12:34:56' },
	{ id: 'slash', label: 'Date and time, slashes', pattern: 'YYYY/M/D[ H:mm[:ss[.S]]][A][Z]', example: '2026/12/10 12:34' },
	{ id: 'dot', label: 'Date and time, dots', pattern: 'YYYY.M.D[ H:mm[:ss[.S]]][Z]', example: '2026.12.10 12:34' },
	{ id: 'iso-basic', label: 'ISO 8601, basic', pattern: "YYYYMMDD'T'HHmm[ss[.S]][Z]", example: '20261210T123456Z' },
	{ id: 'react-doc', label: 'react-doc moment', pattern: "YYYYMMDD'_'HHmmss[SS][Z]", example: '20261210_12345678+09' },
	{ id: 'digits', label: 'Digits', pattern: 'YYYYMMDD[HHmm[ss[SSS]]]', example: '20261210123456' },
	{ id: 'month-first', label: 'Month first (US)', pattern: 'M/D/YYYY[ h:mm[:ss[.S]]][A][Z]', example: '12/10/2026 3:04 PM', order: 'month' },
	{ id: 'day-first', label: 'Day first', pattern: 'D/M/YYYY[ H:mm[:ss[.S]]][A][Z]', example: '10/12/2026 15:04', order: 'day' },
	{ id: 'day-first-dot', label: 'Day first, dots', pattern: 'D.M.YYYY[ H:mm[:ss[.S]]][Z]', example: '10.12.2026 15:04' },
	{ id: 'day-first-dash', label: 'Day first, dashes', pattern: 'D-M-YYYY[ H:mm[:ss[.S]]][Z]', example: '10-12-2026 15:04', order: 'day' },
	{ id: 'month-first-dash', label: 'Month first, dashes', pattern: 'M-D-YYYY[ h:mm[:ss[.S]]][A][Z]', example: '12-10-2026 3:04 PM', order: 'month' },
	{ id: 'rfc2822', label: 'RFC 2822 (mail, HTTP)', pattern: '[ddd, ]D MMM YYYY[ H:mm[:ss]][Z]', example: 'Thu, 10 Dec 2026 12:34:56 +0900' },
	{ id: 'month-name', label: 'Month name first', pattern: "[dddd, ]MMMM D[,] YYYY[[,] ['at ']h[:mm[:ss]]][A][Z]", example: 'December 10, 2026 3:04 PM' },
	{ id: 'javascript', label: 'JavaScript Date', pattern: 'ddd MMM D YYYY HH:mm:ss Z', example: 'Thu Dec 10 2026 12:34:56 GMT+0900 (Japan Standard Time)' },
	{ id: 'date-command', label: 'date command', pattern: 'ddd MMM D HH:mm:ss Z YYYY', example: 'Thu Dec 10 12:34:56 JST 2026' },
	{ id: 'japanese', label: 'Japanese', pattern: 'YYYY年M月D日[(ddd)][ ][A][H時[m分[s秒]]]', example: '2026年12月10日 12時34分' },
	{ id: 'japanese-colon', label: 'Japanese, clock', pattern: 'YYYY年M月D日[(ddd)][ ][A]H:mm[:ss]', example: '2026年12月10日(木) 12:34' },
	{ id: 'japanese-era', label: 'Japanese era', pattern: 'Ee年M月D日[(ddd)][ ][A][H時[m分[s秒]]]', example: '令和8年12月10日' },
	{ id: 'japanese-era-short', label: 'Japanese era, short', pattern: 'Ee.M.D', example: 'R8.12.10' },
	{ id: 'time', label: 'Time of day (today)', pattern: 'H:mm[:ss[.S]][A][Z]', example: '12:34:56' },
	{ id: 'time-japanese', label: 'Time of day (today), Japanese', pattern: '[A]H時[m分[s秒]]', example: '午後3時15分' },
	{ id: 'month-day', label: 'Month and day (this year)', pattern: 'M/D[ H:mm[:ss]][A]', example: '12/10 12:34', order: 'month' },
	{ id: 'day-month', label: 'Day and month (this year)', pattern: 'D/M[ H:mm[:ss]]', example: '10/12 12:34', order: 'day' },
	{ id: 'month-day-japanese', label: 'Month and day (this year), Japanese', pattern: 'M月D日[(ddd)][ ][A][H時[m分]]', example: '12月10日 15時' },
	{ id: 'month-name-day', label: 'Month name and day (this year)', pattern: "MMMM D[[,] ['at ']h[:mm[:ss]]][A][Z]", example: 'Dec 10 3 PM' },
]);

// the words read as a moment of their own
const WORD_LIST = Object.freeze([
	{ id: 'now', label: 'Now', wordList: ['now', '今', 'いま'] },
	{ id: 'today', label: 'Today, its start', wordList: ['today', '今日', 'きょう'], dayShift: 0 },
	{ id: 'yesterday', label: 'Yesterday, its start', wordList: ['yesterday', '昨日', 'きのう'], dayShift: -1 },
	{ id: 'tomorrow', label: 'Tomorrow, its start', wordList: ['tomorrow', '明日', 'あした'], dayShift: 1 },
]);

const STRFTIME_TOKEN = Object.freeze({
	Y: 'YYYY', y: 'YY', m: 'MM', '-m': 'M', d: 'DD', '-d': 'D', e: 'D', H: 'HH', '-H': 'H', I: 'hh', '-I': 'h', M: 'mm', '-M': 'm', S: 'ss', '-S': 's',
	f: 'S', z: 'Z', Z: 'Z', p: 'A', b: 'MMM', h: 'MMM', B: 'MMMM', a: 'ddd', A: 'dddd', s: 'X', T: 'HH:mm:ss', F: 'YYYY-MM-DD', R: 'HH:mm',
});

// ---------- compiling a pattern ----------

// a pattern of strftime written in the tokens above: %Y-%m-%d %H:%M:%S is YYYY-MM-DD HH:mm:ss; its
// other letters are kept as they are
export function toolTimestampPatternOfStrftime(text) {
	let result = '';
	let literal = '';
	const literalFlush = () => {
		if (literal) result += /[A-Za-z[\]']/.test(literal) ? `'${literal.replace(/'/g, "''")}'` : literal;
		literal = '';
	};
	for (let index = 0; index < text.length; index += 1) {
		if (text[index] !== '%') {
			literal += text[index];
			continue;
		}
		const isNoPad = text[index + 1] === '-';
		const letter = text[index + (isNoPad ? 2 : 1)] ?? '';
		if (letter === '%') {
			literal += '%';
			index += 1;
			continue;
		}
		const token = STRFTIME_TOKEN[isNoPad ? `-${letter}` : letter] ?? STRFTIME_TOKEN[letter];
		if (!token) return { pattern: '', message: `%${letter} is not read by the tool (it reads %Y %y %m %d %e %H %I %M %S %f %p %z %Z %b %B %a %A %s %T %F %R)` };
		literalFlush();
		result += token;
		index += isNoPad ? 2 : 1;
	}
	literalFlush();
	return { pattern: result, message: '' };
}

// a pattern as its parts: { nodeList, message }; a node is { kind: token, token, field, regex, label } |
// { kind: fraction, count } | { kind: literal, text } | { kind: space } | { kind: optional, nodeList }
export function toolTimestampPatternCompile(patternText) {
	const written = String(patternText ?? '');
	if (!written.trim()) return { nodeList: [], message: 'No pattern: type one, or choose a common one.' };
	let pattern = written;
	if (written.includes('%')) {
		const converted = toolTimestampPatternOfStrftime(written);
		if (converted.message) return { nodeList: [], message: converted.message };
		pattern = converted.pattern;
	}
	const stack = [[]];
	const literalAdd = (text) => {
		const list = stack[stack.length - 1];
		const last = list[list.length - 1];
		if (last?.kind === 'literal') last.text += text;
		else list.push({ kind: 'literal', text });
	};
	let index = 0;
	while (index < pattern.length) {
		const char = pattern[index];
		const list = stack[stack.length - 1];
		if (char === '[') {
			const node = { kind: 'optional', nodeList: [] };
			list.push(node);
			stack.push(node.nodeList);
			index += 1;
		} else if (char === ']') {
			if (stack.length === 1) return { nodeList: [], message: `A ] with no [ before it, at ${index + 1}.` };
			stack.pop();
			index += 1;
		} else if (char === "'") {
			const end = pattern.indexOf("'", index + 1);
			if (end === index + 1) {
				literalAdd("'");
				index += 2;
			} else if (end < 0) {
				return { nodeList: [], message: `A ' opened at ${index + 1} is not closed.` };
			} else {
				literalAdd(pattern.slice(index + 1, end));
				index = end + 1;
			}
		} else if (/\s/.test(char)) {
			while (index < pattern.length && /\s/.test(pattern[index])) index += 1;
			if (list[list.length - 1]?.kind !== 'space') list.push({ kind: 'space' });
		} else if (char === 'S') {
			let count = 0;
			while (pattern[index + count] === 'S') count += 1;
			list.push({ kind: 'fraction', count, label: count === 1 ? 'the decimals of the second' : `the decimals of the second (${count} digits)` });
			index += count;
		} else {
			const tokenOne = TOKEN_LIST.find((one) => pattern.startsWith(one.token, index));
			if (tokenOne) {
				list.push({ kind: 'token', ...tokenOne });
				index += tokenOne.token.length;
			} else {
				literalAdd(char);
				index += 1;
			}
		}
	}
	if (stack.length > 1) return { nodeList: [], message: 'A [ is not closed by a ].' };
	return { nodeList: stack[0], message: '' };
}

function regexEscape(text) {
	return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

// the regex of nodes, every group of a token listed in fieldList in its order
function regexOfNodes(nodeList, fieldList) {
	return nodeList.map((node) => {
		if (node.kind === 'token') {
			fieldList.push(node.field);
			return node.regex;
		}
		if (node.kind === 'fraction') {
			fieldList.push('fraction');
			return node.count === 1 ? '(\\d+)' : `(\\d{${node.count}})`;
		}
		if (node.kind === 'space') return '\\s*';
		if (node.kind === 'literal') return regexEscape(node.text).replace(/\s+/g, '\\s*');
		return `(?:${regexOfNodes(node.nodeList, fieldList)})?`;
	}).join('');
}

function nodeLabelOf(node) {
	if (node.kind === 'token' || node.kind === 'fraction') return node.label;
	if (node.kind === 'literal') return `“${node.text}”`;
	return 'a space';
}

// why a text does not match a pattern: how far it is read, and what was wanted there
function patternMissExplain(text, nodeList) {
	for (let count = nodeList.length; count >= 0; count -= 1) {
		const match = new RegExp(`^\\s*${regexOfNodes(nodeList.slice(0, count), [])}`, 'i').exec(text);
		if (!match) continue;
		const at = match[0].length;
		const textRead = text.slice(0, at).trim();
		const textRest = text.slice(at, at + 16);
		if (count === nodeList.length) return `The text goes on after the pattern: “${textRest}”.`;
		const wanted = nodeLabelOf(nodeList[count]);
		const head = textRead ? `Read “${textRead}”; then ${wanted}` : `${wanted.replace(/^./, (letter) => letter.toUpperCase())}`;
		return `${head} was wanted${at < text.length ? `, found “${textRest}”` : ', and the text ends'}.`;
	}
	return 'The text does not match the pattern.';
}

// ---------- reading a text ----------

// a text as typed: its spaces at the ends and quotes around it taken off, the digits and signs of a
// full-width font (２０２６) read as digits; every character stays where it was
export function toolTimestampTextNormalize(text) {
	let written = String(text ?? '').replace(/[\uFF01-\uFF5E]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ').trim();
	if (/^(["'`“「]).*(["'`”」])$/.test(written) && written.length >= 2) written = written.slice(1, -1).trim();
	return written;
}

function monthOfName(name) {
	const word = name.replace(/\.$/, '').toLowerCase();
	if (word.length < 3) return 0;
	return MONTH_NAME_LIST.findIndex((one) => one.startsWith(word) || (word === 'sept' && one === 'september')) + 1;
}

function weekdayOfName(name) {
	const kanji = WEEKDAY_KANJI.indexOf(name[0]);
	if (kanji >= 0 && /^.(?:曜日?)?$/.test(name)) return kanji;
	const word = name.replace(/\.$/, '').toLowerCase();
	if (word.length < 2) return -1;
	return WEEKDAY_NAME_LIST.findIndex((one) => one.startsWith(word));
}

const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// the parts of a time matched by a pattern made a moment: defaults for what is not written (the day of
// today, the year of now, 00:00, the zone given), each said in a note; { reading } or { message }
//   zone    what a time is read in when it writes none; nowMs: now
function fieldsRead(raw, { zone, nowMs }) {
	const noteList = [];
	const warningList = [];
	if (raw.unixSecond !== undefined || raw.unixMilli !== undefined) {
		const unitId = raw.unixSecond !== undefined ? 's' : 'ms';
		const number = toolTimestampNumberRead(raw.unixSecond ?? raw.unixMilli);
		const { ns } = toolMomentOfNumber(number, unitId);
		return { reading: { ns, isZoneWritten: true, noteList, warningList } };
	}
	let zoneUsed = zone;
	let isZoneWritten = false;
	if (raw.zone !== undefined) {
		const read = toolZoneTextRead(raw.zone);
		if (!read) return { message: `“${raw.zone.trim()}” is not a zone the tool knows: write it as +09:00, UTC or Asia/Tokyo.` };
		zoneUsed = read.zone;
		isZoneWritten = true;
		if (read.note) noteList.push(read.note);
	}
	const now = toolMomentFields(toolMomentOfMs(nowMs), zoneUsed);
	let year = raw.year !== undefined ? Number(raw.year) : null;
	if (raw.yearShort !== undefined) {
		const short = Number(raw.yearShort);
		year = short >= 69 ? 1900 + short : 2000 + short;
	}
	if (raw.era !== undefined) {
		const before = ERA_YEAR_BEFORE[raw.era.toLowerCase()] ?? ERA_YEAR_BEFORE[raw.era];
		const eraYear = raw.eraYear === '元' ? 1 : Number(raw.eraYear ?? 1);
		if (eraYear < 1) return { message: `${raw.era}${raw.eraYear}: the years of an era start at 1 (元年).` };
		year = before + eraYear;
	}
	let month = raw.month !== undefined ? Number(raw.month) : null;
	if (raw.monthName !== undefined) {
		month = monthOfName(raw.monthName);
		if (!month) return { message: `“${raw.monthName}” is not the name of a month.` };
	}
	let day = raw.day !== undefined ? Number(raw.day) : null;
	if (year === null && month === null && day === null) {
		({ year, month, day } = now);
		noteList.push('no day written: today');
	} else {
		if (year === null) {
			year = now.year;
			noteList.push(`no year written: ${year}`);
		}
		if (month === null) month = 1;
		if (day === null) day = 1;
	}
	let hour = raw.hour !== undefined ? Number(raw.hour) : 0;
	const minute = raw.minute !== undefined ? Number(raw.minute) : 0;
	const second = raw.second !== undefined ? Number(raw.second) : 0;
	if (raw.hour === undefined && raw.meridiem !== undefined) return { message: `${raw.meridiem.trim()} with no hour.` };
	if (month < 1 || month > 12) return { message: `${month} is not a month (1 to 12).` };
	const monthLength = new Date(toolUtcMsOf(year, month + 1, 0)).getUTCDate();
	if (day < 1 || day > monthLength) return { message: `${year}-${String(month).padStart(2, '0')} has no day ${day} (it has ${monthLength}).` };
	if (raw.meridiem !== undefined) {
		if (hour < 1 || hour > 12) return { message: `With ${raw.meridiem.trim()} the hour is 1 to 12, not ${hour}.` };
		const isAfternoon = /^(?:pm|p\.m\.|午後)$/i.test(raw.meridiem.trim());
		hour = (hour % 12) + (isAfternoon ? 12 : 0);
	}
	if (minute > 59) return { message: `${minute} is not a minute (0 to 59).` };
	if (second > 59) return { message: second === 60 ? 'A leap second (:60): the tool counts as unix time does, without them; write :59.' : `${second} is not a second (0 to 59).` };
	let dayShift = 0;
	if (hour === 24) {
		if (minute || second || Number(raw.fraction ?? 0)) return { message: 'The hour 24 is only 24:00, the end of the day.' };
		hour = 0;
		dayShift = 1;
	}
	if (hour > 24) return { message: `${hour} is not an hour (0 to 23).` };
	if (raw.hour === undefined) noteList.push('no time written: 00:00');
	const fractionDigits = raw.fraction ?? '';
	if (fractionDigits.length > 9) noteList.push('decimals finer than a nanosecond dropped');
	const fractionNs = Number(fractionDigits.slice(0, 9).padEnd(9, '0'));
	const ns = toolMomentOfFields({ year, month, day: day + dayShift, hour, minute, second, fractionNs }, zoneUsed);
	if (!isZoneWritten) noteList.push(`no zone written: read in ${toolZoneLabel(zoneUsed)}`);
	if (raw.weekday !== undefined) {
		const weekdayWritten = weekdayOfName(raw.weekday);
		if (weekdayWritten < 0) return { message: `“${raw.weekday}” is not a day of the week.` };
		const weekdayOfDay = new Date(toolUtcMsOf(year, month, day)).getUTCDay();
		if (weekdayWritten !== weekdayOfDay) warningList.push(`It says ${WEEKDAY_LONG[weekdayWritten]}, but ${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} is a ${WEEKDAY_LONG[weekdayOfDay]}.`);
	}
	if (!toolMomentIsInRange(ns)) return { message: 'Out of the range of dates (about 275,760 years either side of 1970).' };
	return { reading: { ns, isZoneWritten, noteList, warningList } };
}

// A text read by one pattern (compiled): { reading } or { message } saying how far it was read
export function toolTimestampPatternRead(text, compiled, { zone, nowMs }) {
	if (compiled.message) return { message: compiled.message };
	const fieldList = [];
	const regex = new RegExp(`^\\s*${regexOfNodes(compiled.nodeList, fieldList)}\\s*$`, 'i');
	const match = regex.exec(text);
	if (!match) return { message: patternMissExplain(text, compiled.nodeList), isMiss: true };
	const raw = {};
	fieldList.forEach((field, index) => {
		if (match[index + 1] !== undefined && raw[field] === undefined) raw[field] = match[index + 1];
	});
	return fieldsRead(raw, { zone, nowMs });
}

let patternCompiledList = null;

function patternCompiledListGet() {
	if (!patternCompiledList) patternCompiledList = TOOL_TIMESTAMP_PATTERN_LIST.map((one) => ({ ...one, compiled: toolTimestampPatternCompile(one.pattern) }));
	return patternCompiledList;
}

// whether a reader writes the day before the month (10/12/2026 the 10th of December), as far as the
// language of the browser says: not in American English, nor in Japanese, Chinese and Korean (12/10 is
// 12月10日); in the other languages, yes
export function toolTimestampDayFirstGuess(language = globalThis.navigator?.language ?? '') {
	return !/^(?:en(?:-(?:US|PH|CA))?|(?:ja|zh|ko)(?:-.*)?)$/i.test(language);
}

// the common patterns in the order they are tried: of two patterns differing only by the day or the
// month first (12/10/2026), the one the reader writes first
function patternOrderedList(dayFirst) {
	const orderFirst = dayFirst ? 'day' : 'month';
	const list = [...patternCompiledListGet()];
	for (let index = 0; index + 1 < list.length; index += 1) {
		const [one, next] = [list[index], list[index + 1]];
		if (one.order && next.order && one.order !== next.order && next.order === orderFirst) {
			list[index] = next;
			list[index + 1] = one;
			index += 1;
		}
	}
	return list;
}

// a number read as a timestamp: in its unit (unitId), or in the one its digits say (auto)
function numberReadingOf(number, unitId) {
	const isAuto = !toolTimestampUnitOf(unitId);
	const unit = isAuto ? toolTimestampUnitGuess(number) : toolTimestampUnitOf(unitId);
	const { ns, isCut } = toolMomentOfNumber(number, unit.id);
	const digitCount = toolTimestampDigitCount(number);
	const noteList = [`${unit.label.toLowerCase()} since 1970-01-01 00:00:00 UTC`, ...(isCut ? ['decimals finer than a nanosecond dropped'] : [])];
	return {
		id: 'number', kind: 'number', label: `Unix timestamp in ${unit.label.toLowerCase()}`, pattern: '', ns, unitId: unit.id,
		unitReason: isAuto ? `${digitCount} digit${digitCount === 1 ? '' : 's'}: ${unit.label.toLowerCase()}` : `${unit.label.toLowerCase()}, as chosen`,
		isZoneWritten: true, noteList, warningList: [],
	};
}

function wordReadingOf(text, { zone, nowMs }) {
	const word = WORD_LIST.find((one) => one.wordList.includes(text.toLowerCase()));
	if (!word) return null;
	if (word.id === 'now') return { id: 'word', kind: 'word', label: word.label, pattern: '', ns: toolMomentOfMs(nowMs), isZoneWritten: true, noteList: [], warningList: [] };
	const today = toolMomentFields(toolMomentOfMs(nowMs), zone);
	const ns = toolMomentOfFields({ year: today.year, month: today.month, day: today.day + word.dayShift }, zone);
	return { id: 'word', kind: 'word', label: word.label, pattern: '', ns, isZoneWritten: false, noteList: [`in ${toolZoneLabel(zone)}`], warningList: [] };
}

// Every way a text is read (recognizing): { readingList, message }. A number is a timestamp (in unitId,
// or by its digits); words (now, today, 昨日); the common patterns. Readings of one moment are one. The
// likeliest first: a text of digits only (20261210) read both as a timestamp and as a day puts the
// nearer to now first; otherwise the number, then the patterns in their order, day first or month
// first as the reader writes them.
//   zone     what a time writing none is read in;  nowMs: now;  unitId: s, ms, us, ns, or auto
//   dayFirst the reader writes the day first (toolTimestampDayFirstGuess)
export function toolTimestampRecognize(textGiven, { zone, nowMs, unitId = 'auto', dayFirst = true }) {
	const text = toolTimestampTextNormalize(textGiven);
	if (!text) return { readingList: [], message: '' };
	const readingList = [];
	const number = toolTimestampNumberRead(text);
	if (number) {
		const reading = numberReadingOf(number, unitId);
		if (toolMomentIsInRange(reading.ns)) readingList.push(reading);
	}
	const word = wordReadingOf(text, { zone, nowMs });
	if (word) readingList.push(word);
	let messageFirst = '';
	for (const preset of patternOrderedList(dayFirst)) {
		const result = toolTimestampPatternRead(text, preset.compiled, { zone, nowMs });
		if (result.reading) readingList.push({ ...result.reading, id: `pattern:${preset.id}`, kind: 'pattern', label: preset.label, pattern: preset.pattern });
		else if (!result.isMiss && !messageFirst) messageFirst = `Read as ${preset.label} (${preset.pattern}), but: ${result.message}`;
	}
	const isDigitsOnly = /^\d+$/.test(text);
	if (isDigitsOnly && toolTimestampUnitOf(unitId) === null) {
		const distance = (reading) => Math.abs(Number(reading.ns / 1_000_000n) - nowMs);
		readingList.sort((a, b) => distance(a) - distance(b));
	}
	const seen = new Set();
	const readingListOne = readingList.filter((reading) => {
		const key = `${reading.ns}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	if (readingListOne.length) return { readingList: readingListOne, message: '' };
	return { readingList: [], message: messageFirst || 'Not read as a timestamp or a time. Read it by a pattern: choose Pattern, and write how the text is laid out.' };
}

// A text read as the tool is set: recognized, or by the pattern written. { readingList, message }
//   readMode   recognize | pattern;  pattern: the pattern written (pattern)
export function toolTimestampRead(textGiven, { readMode = 'recognize', pattern = '', zone, nowMs, unitId = 'auto', dayFirst = true }) {
	if (readMode !== 'pattern') return toolTimestampRecognize(textGiven, { zone, nowMs, unitId, dayFirst });
	const text = toolTimestampTextNormalize(textGiven);
	if (!text) return { readingList: [], message: '' };
	const result = toolTimestampPatternRead(text, toolTimestampPatternCompile(pattern), { zone, nowMs });
	if (!result.reading) return { readingList: [], message: result.message };
	return { readingList: [{ ...result.reading, id: 'pattern', kind: 'pattern', label: 'The pattern', pattern }], message: '' };
}
