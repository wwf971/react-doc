import assert from 'node:assert/strict';
import test from 'node:test';
import {
	toolIsoWeekOf, toolMomentFields, toolMomentIso, toolMomentOfFields, toolMomentOfNumber, toolMomentPageText, toolMomentRelativeText, toolMomentRfc2822,
	toolMomentText, toolTimestampNumberRead, toolTimestampSettingRawBuild, toolTimestampSettingRead, toolTimestampText, toolTimestampUnitGuess,
	toolZoneOffsetOfParts, toolZoneOffsetParts, toolZoneOfKey, toolZoneTextRead,
} from './tool-timestamp.js';
import {
	TOOL_TIMESTAMP_PATTERN_LIST, toolTimestampDayFirstGuess, toolTimestampPatternCompile, toolTimestampPatternOfStrftime, toolTimestampRead,
	toolTimestampRecognize,
} from './tool-timestamp-pattern.js';

const JST = { kind: 'offset', minutes: 540 };
const UTC = { kind: 'offset', minutes: 0 };
// 2026-12-10 12:34:56 +09
const NOW_MS = Date.UTC(2026, 11, 10, 3, 34, 56);
const options = { zone: JST, nowMs: NOW_MS, dayFirst: false };
const iso = (ns, zone = JST) => toolMomentIso(toolMomentFields(ns, zone));
const first = (text, more = {}) => {
	const { readingList, message } = toolTimestampRecognize(text, { ...options, ...more });
	assert.ok(readingList.length, `${text}: ${message}`);
	return readingList[0];
};

test('a number is a timestamp, its unit guessed from its digits', () => {
	const guess = (text) => toolTimestampUnitGuess(toolTimestampNumberRead(text)).id;
	assert.equal(guess('1796873696'), 's');
	assert.equal(guess('1796873696789'), 'ms');
	assert.equal(guess('1796873696789123'), 'us');
	assert.equal(guess('1796873696789123456'), 'ns');
	assert.equal(guess('0'), 's');
	assert.equal(guess('99999999999'), 's');
	assert.equal(guess('100000000000'), 'ms');
	const reading = first('1796873696');
	assert.equal(reading.kind, 'number');
	assert.equal(reading.unitId, 's');
	assert.equal(reading.unitReason, '10 digits: seconds');
	assert.equal(iso(reading.ns), '2026-12-10T12:34:56+09:00');
	assert.equal(iso(first('1796873696789').ns), '2026-12-10T12:34:56.789+09:00');
	assert.equal(iso(first('1796873696789123').ns), '2026-12-10T12:34:56.789123+09:00');
	assert.equal(iso(first('1796873696789123456').ns), '2026-12-10T12:34:56.789123456+09:00');
});

test('a number keeps every digit, its separators and exponent read', () => {
	assert.deepEqual(toolTimestampNumberRead('1,796,873,696'), { sign: 1, intDigits: '1796873696', fracDigits: '' });
	assert.deepEqual(toolTimestampNumberRead('1 796 873 696'), { sign: 1, intDigits: '1796873696', fracDigits: '' });
	assert.deepEqual(toolTimestampNumberRead('1_796_873_696.5'), { sign: 1, intDigits: '1796873696', fracDigits: '5' });
	assert.deepEqual(toolTimestampNumberRead('1.765e9'), { sign: 1, intDigits: '1765000000', fracDigits: '' });
	assert.deepEqual(toolTimestampNumberRead('-0.5'), { sign: -1, intDigits: '0', fracDigits: '5' });
	assert.equal(toolTimestampNumberRead('12/10'), null);
	assert.equal(toolTimestampNumberRead('1,23'), null);
	const { ns } = toolMomentOfNumber(toolTimestampNumberRead('1796873696.123456789'), 's');
	assert.equal(toolTimestampText(ns, 's'), '1796873696.123456789');
	assert.equal(toolTimestampText(ns, 'ms'), '1796873696123.456789');
	assert.equal(toolTimestampText(ns, 'ns'), '1796873696123456789');
	assert.equal(toolTimestampText(-500_000_000n, 's'), '-0.5');
	assert.equal(iso(first('-1', { unitId: 's' }).ns, UTC), '1969-12-31T23:59:59Z');
});

test('a unit chosen is kept', () => {
	const reading = first('1796873696', { unitId: 'ms' });
	assert.equal(reading.unitId, 'ms');
	assert.equal(iso(reading.ns, UTC), '1970-01-21T19:07:53.696Z');
});

test('digits that are also a day are read the nearer to now first', () => {
	const { readingList } = toolTimestampRecognize('20261210', options);
	assert.equal(readingList[0].id, 'pattern:digits');
	assert.equal(iso(readingList[0].ns), '2026-12-10T00:00:00+09:00');
	assert.equal(readingList[1].kind, 'number');
	assert.equal(iso(first('20261210123456').ns), '2026-12-10T12:34:56+09:00');
});

test('the common patterns are recognized', () => {
	const cases = [
		['2026-12-10T12:34:56.789+09:00', '2026-12-10T12:34:56.789+09:00', 'iso'],
		['2026-12-10T03:34:56Z', '2026-12-10T12:34:56+09:00', 'iso'],
		['2026-12-10 12:34', '2026-12-10T12:34:00+09:00', 'date-time'],
		['2026-1-5', '2026-01-05T00:00:00+09:00', 'date-time'],
		['2026/12/10 12:34:56', '2026-12-10T12:34:56+09:00', 'slash'],
		['20261210T033456Z', '2026-12-10T12:34:56+09:00', 'iso-basic'],
		['20261210_12345678+09', '2026-12-10T12:34:56.780+09:00', 'react-doc'],
		['Thu, 10 Dec 2026 03:34:56 GMT', '2026-12-10T12:34:56+09:00', 'rfc2822'],
		['December 10, 2026 at 3:04 PM', '2026-12-10T15:04:00+09:00', 'month-name'],
		['Dec 10 2026', '2026-12-10T00:00:00+09:00', 'month-name'],
		['Thu Dec 10 2026 12:34:56 GMT+0900 (Japan Standard Time)', '2026-12-10T12:34:56+09:00', 'javascript'],
		['Thu Dec 10 12:34:56 JST 2026', '2026-12-10T12:34:56+09:00', 'date-command'],
		['2026年12月10日 12時34分', '2026-12-10T12:34:00+09:00', 'japanese'],
		['２０２６年１２月１０日（木） 午後3:04', '2026-12-10T15:04:00+09:00', 'japanese-colon'],
		['令和8年12月10日', '2026-12-10T00:00:00+09:00', 'japanese-era'],
		['平成元年1月8日', '1989-01-08T00:00:00+09:00', 'japanese-era'],
		['R8.12.10', '2026-12-10T00:00:00+09:00', 'japanese-era-short'],
		['12:34', '2026-12-10T12:34:00+09:00', 'time'],
		['3:04 pm', '2026-12-10T15:04:00+09:00', 'time'],
		['10.12.2026 15:04', '2026-12-10T15:04:00+09:00', 'day-first-dot'],
		['"2026-12-10 12:34"', '2026-12-10T12:34:00+09:00', 'date-time'],
		['2026-12-10 12:34 America/New_York', '2026-12-11T02:34:00+09:00', 'date-time'],
		['2026-07-10 12:34 America/New_York', '2026-07-11T01:34:00+09:00', 'date-time'],
	];
	for (const [text, want, id] of cases) {
		const reading = first(text);
		assert.equal(iso(reading.ns), want, text);
		assert.equal(reading.id, `pattern:${id}`, text);
	}
});

test('a text read two ways offers both, the reader\'s order first', () => {
	const monthFirst = toolTimestampRecognize('12/10/2026', { ...options, dayFirst: false }).readingList;
	assert.deepEqual(monthFirst.map((one) => iso(one.ns).slice(0, 10)), ['2026-12-10', '2026-10-12']);
	const dayFirst = toolTimestampRecognize('12/10/2026', { ...options, dayFirst: true }).readingList;
	assert.deepEqual(dayFirst.map((one) => iso(one.ns).slice(0, 10)), ['2026-10-12', '2026-12-10']);
	assert.equal(toolTimestampRecognize('25/12/2026', options).readingList.length, 1);
	assert.equal(toolTimestampDayFirstGuess('en-US'), false);
	assert.equal(toolTimestampDayFirstGuess('ja-JP'), false);
	assert.equal(toolTimestampDayFirstGuess('en-GB'), true);
	assert.equal(toolTimestampDayFirstGuess('de'), true);
});

test('what is not written is said', () => {
	const reading = first('2026-12-10');
	assert.deepEqual(reading.noteList, ['no time written: 00:00', 'no zone written: read in +09']);
	assert.equal(first('2026-12-10Z'.replace('Z', ' Z')).isZoneWritten, true);
	assert.deepEqual(first('12:34').noteList, ['no day written: today', 'no zone written: read in +09']);
	assert.deepEqual(first('2026-12-10 12:00 CST').noteList, ['CST read as US Central (-06); China Standard Time is +08']);
	assert.match(first('Wed, 10 Dec 2026 12:00:00 +0900').warningList[0], /It says Wednesday, but 2026-12-10 is a Thursday/);
});

test('a text not read says why', () => {
	assert.match(toolTimestampRecognize('2026-13-10', options).message, /13 is not a month/);
	assert.match(toolTimestampRecognize('2026-02-30', options).message, /has no day 30/);
	assert.match(toolTimestampRecognize('hello', options).message, /Not read as a timestamp or a time/);
	assert.deepEqual(toolTimestampRecognize('  ', options), { readingList: [], message: '' });
});

test('words: now, today', () => {
	assert.equal(first('now').ns, BigInt(NOW_MS) * 1_000_000n);
	assert.equal(iso(first('today').ns), '2026-12-10T00:00:00+09:00');
	assert.equal(iso(first('昨日').ns), '2026-12-09T00:00:00+09:00');
});

test('a pattern written reads the text by it, and says how far it read', () => {
	const read = (text, pattern) => toolTimestampRead(text, { readMode: 'pattern', pattern, ...options });
	assert.equal(iso(read('10-12-26 1430', 'DD-MM-YY HHmm').readingList[0].ns), '2026-12-10T14:30:00+09:00');
	assert.equal(iso(read('log 2026.12.10 at 14h30', "'log' YYYY.MM.DD 'at' HH'h'mm").readingList[0].ns), '2026-12-10T14:30:00+09:00');
	assert.equal(iso(read('2026-12-10 14:30:00', '%Y-%m-%d %H:%M:%S').readingList[0].ns), '2026-12-10T14:30:00+09:00');
	assert.equal(iso(read('ts=1796873696', "'ts='X").readingList[0].ns), '2026-12-10T12:34:56+09:00');
	assert.equal(iso(read('2026-12-10', 'YYYY-MM-DD[ HH:mm]').readingList[0].ns), '2026-12-10T00:00:00+09:00');
	assert.match(read('2026-1x-10', 'YYYY-MM-DD').message, /Read “2026-”; then the month \(2 digits\) was wanted, found “1x-10”/);
	assert.match(read('2026-12-10 extra', 'YYYY-MM-DD').message, /goes on after the pattern/);
	assert.match(read('2026', '').message, /No pattern/);
	assert.match(toolTimestampPatternCompile('YYYY[-MM').message, /not closed/);
	assert.match(toolTimestampPatternCompile("YYYY'x").message, /not closed/);
	assert.equal(toolTimestampPatternOfStrftime('%d/%m/%Y at %-I%p').pattern, "DD/MM/YYYY' at 'hA");
	assert.match(toolTimestampPatternOfStrftime('%j').message, /%j is not read/);
});

test('every common pattern reads its own example', () => {
	for (const preset of TOOL_TIMESTAMP_PATTERN_LIST) {
		const { readingList, message } = toolTimestampRead(preset.example, { readMode: 'pattern', pattern: preset.pattern, ...options });
		assert.ok(readingList.length, `${preset.id}: ${message}`);
	}
});

test('a moment is written in the forms of the tool', () => {
	const ns = toolMomentOfFields({ year: 2026, month: 12, day: 10, hour: 12, minute: 34, second: 56, fractionNs: 789_000_000 }, JST);
	const fields = toolMomentFields(ns, JST);
	assert.equal(toolMomentText(fields), '2026-12-10 12:34:56.789 +09');
	assert.equal(toolMomentIso(toolMomentFields(ns, UTC)), '2026-12-10T03:34:56.789Z');
	assert.equal(toolMomentRfc2822(fields), 'Thu, 10 Dec 2026 12:34:56 +0900');
	assert.equal(toolMomentPageText(fields), '20261210_12345678+09');
	assert.equal(toolMomentPageText(toolMomentFields(ns, { kind: 'offset', minutes: 330 })), '');
	assert.equal(toolMomentText(toolMomentFields(ns, toolZoneOfKey('Asia/Kolkata'))), '2026-12-10 09:04:56.789 +05:30');
	assert.deepEqual(toolIsoWeekOf(2026, 12, 10), { year: 2026, week: 50 });
	assert.deepEqual(toolIsoWeekOf(2027, 1, 1), { year: 2026, week: 53 });
	const nowNs = BigInt(NOW_MS) * 1_000_000n;
	assert.equal(toolMomentRelativeText(ns, NOW_MS), 'now');
	assert.equal(toolMomentRelativeText(nowNs, NOW_MS - 3 * 86400000 - 4 * 3600000 - 60000), 'in 3 days 4 h');
	assert.equal(toolMomentRelativeText(nowNs, NOW_MS + 5 * 60000 + 12000), '5 min 12 s ago');
	assert.equal(toolMomentRelativeText(nowNs, NOW_MS + 3 * 86400000 + 5 * 60000), '3 days ago');
});

test('zones are read from their keys and from texts', () => {
	assert.deepEqual(toolZoneOfKey('local'), { kind: 'local' });
	assert.deepEqual(toolZoneOfKey('+09'), { kind: 'offset', minutes: 540 });
	assert.deepEqual(toolZoneOfKey('Asia/Tokyo'), { kind: 'iana', name: 'Asia/Tokyo' });
	assert.equal(toolZoneOfKey('Nowhere/City'), null);
	assert.equal(toolZoneTextRead('JST').zone.minutes, 540);
	assert.equal(toolZoneTextRead('GMT+0900 (Japan Standard Time)').zone.minutes, 540);
	assert.equal(toolZoneTextRead('-05:30').zone.minutes, -330);
	assert.equal(toolZoneTextRead('XYZ'), null);
});

test('the zone a block is set to is read from its yaml and written back', () => {
	const read = (raw) => toolTimestampSettingRead({ raw });
	assert.deepEqual(read('zone: "+09"'), { zoneKey: '+09', problem: '' });
	assert.deepEqual(read('zone: +09'), { zoneKey: '+09', problem: '' });
	assert.deepEqual(read('zone: +05:30'), { zoneKey: '+05:30', problem: '' });
	assert.deepEqual(read('zone: 5.75'), { zoneKey: '+05:45', problem: '' });
	assert.deepEqual(read('zone: -3.5'), { zoneKey: '-03:30', problem: '' });
	assert.deepEqual(read('zone: UTC'), { zoneKey: '+00', problem: '' });
	assert.deepEqual(read('zone: Asia/Tokyo'), { zoneKey: 'Asia/Tokyo', problem: '' });
	assert.deepEqual(read('zone: local'), { zoneKey: 'local', problem: '' });
	assert.deepEqual(read(''), { zoneKey: 'local', problem: '' });
	assert.deepEqual(read('(Time ⇄ Unix timestamp: drawn by the page; nothing typed in it is kept)'), { zoneKey: 'local', problem: '' });
	assert.match(read('zone: Mars/Base').problem, /not one the tool knows/);
	assert.match(read('zone: +15').problem, /not one the tool knows/);
	for (const zoneKey of ['local', '+09', '+00', '-03:30', '+05:45', 'America/New_York']) {
		assert.equal(read(toolTimestampSettingRawBuild({ zoneKey })).zoneKey, zoneKey);
	}
	assert.equal(toolTimestampSettingRawBuild({ zoneKey: '+09' }), 'zone: "+09"\n');
});

test('an offset is set by its hours and the minutes after them', () => {
	assert.deepEqual(toolZoneOffsetParts(570), { hours: 9, minutes: 30, sign: 1 });
	assert.deepEqual(toolZoneOffsetParts(-210), { hours: -3, minutes: 30, sign: -1 });
	assert.equal(toolZoneOffsetOfParts(9, 30), 570);
	assert.equal(toolZoneOffsetOfParts(-3, 30), -210);
	assert.equal(toolZoneOffsetOfParts(0, 30), 30);
	assert.equal(toolZoneOffsetOfParts(14, 45), 840);
	assert.equal(toolZoneOffsetOfParts(-13, 0), -720);
});

