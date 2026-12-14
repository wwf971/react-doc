import { yamlParse, yamlStringify } from '../../../../../main/frontend/src/lib/yaml.js';
import { oaZoneParse, oaZoneText } from '../../time/oa-time.js';

// The converter between a time and a unix timestamp (doc/tool-timestamp.md): moments, zones, numbers
// read as timestamps, and the forms a moment is written in. Pure: no React, no page. How a text is read
// as a time (the patterns) is in tool-timestamp-pattern.js.
//
// A moment is a BigInt of nanoseconds since 1970-01-01 00:00:00 UTC: exact in every unit a timestamp is
// written in (a timestamp of nanoseconds now has 19 digits, past what a Number holds exactly).
//
// A zone is one of
//   { kind: 'local' }              the zone of the browser, its offset at each moment (summer time)
//   { kind: 'offset', minutes }    +09, -05:30: the same offset all year
//   { kind: 'iana', name }         Asia/Tokyo, America/New_York: its offset at each moment
// and a zone chosen is kept as a key: 'local', '+09', '+05:30', 'Asia/Tokyo' (toolZoneOfKey).
//
// What the tool keeps is its setting, in its block (toolTimestampSettingRead): the zone it is set to,
// which a time writing none is read in and every moment is shown in. Nothing typed in it is kept.

const NS_PER_MS = 1_000_000n;
const NS_PER_SECOND = 1_000_000_000n;
// the moments a Date holds: 8.64e15 ms either side of 1970 (about 275,760 years)
const MS_MAX = 8.64e15;

// the units a timestamp is written in, and the most digits a timestamp of each has while it is read as
// that unit when nothing says which (toolTimestampUnitGuess): seconds up to 11 digits (to the year
// 5138), milliseconds to 14, microseconds to 17, nanoseconds beyond
export const TOOL_TIMESTAMP_UNIT_LIST = Object.freeze([
	{ id: 's', label: 'Seconds', short: 's', nsPer: NS_PER_SECOND, digitMax: 11 },
	{ id: 'ms', label: 'Milliseconds', short: 'ms', nsPer: NS_PER_MS, digitMax: 14 },
	{ id: 'us', label: 'Microseconds', short: 'µs', nsPer: 1_000n, digitMax: 17 },
	{ id: 'ns', label: 'Nanoseconds', short: 'ns', nsPer: 1n, digitMax: Infinity },
]);

const WEEKDAY_SHORT_LIST = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LONG_LIST = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_SHORT_LIST = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (value, length = 2) => String(value).padStart(length, '0');

export function toolTimestampUnitOf(unitId) {
	return TOOL_TIMESTAMP_UNIT_LIST.find((unit) => unit.id === unitId) ?? null;
}

// ---------- BigInt arithmetic ----------

function bigFloorDiv(a, b) {
	const quotient = a / b;
	return a % b !== 0n && (a < 0n) !== (b < 0n) ? quotient - 1n : quotient;
}

function bigMod(a, b) {
	return a - bigFloorDiv(a, b) * b;
}

function mod(a, b) {
	return ((a % b) + b) % b;
}

// the milliseconds of a moment (rounded down), and whether a Date can hold it
export function toolMomentMs(ns) {
	return Number(bigFloorDiv(ns, NS_PER_MS));
}

export function toolMomentIsInRange(ns) {
	return Math.abs(toolMomentMs(ns)) <= MS_MAX;
}

export function toolMomentOfMs(ms) {
	return BigInt(Math.floor(ms)) * NS_PER_MS;
}

// ---------- numbers ----------

// A number as written: digits, a sign, decimals, an exponent (1.7653e9). Groups of three may be
// separated by a comma, an apostrophe or a space (1,765,337,696), underscores stand anywhere between
// digits (1_765_337_696). Answers { sign, intDigits, fracDigits } with the exponent applied, or null
// for a text that is not a number.
export function toolTimestampNumberRead(text) {
	let written = String(text ?? '').trim();
	if (/^[+-]?\d{1,3}([,' ])\d{3}(?:\1\d{3})*(?:\.\d+)?$/.test(written)) written = written.replace(/[,' ]/g, '');
	written = written.replace(/(\d)_(?=\d)/g, '$1');
	const match = /^([+-])?(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i.exec(written);
	if (!match || !(match[2] || match[3])) return null;
	const exponent = Number(match[4] ?? 0);
	let digits = `${match[2] ?? ''}${match[3] ?? ''}`;
	let point = (match[2] ?? '').length + exponent;
	if (point < 0) {
		digits = '0'.repeat(-point) + digits;
		point = 0;
	}
	if (point > digits.length) digits += '0'.repeat(point - digits.length);
	const intDigits = digits.slice(0, point).replace(/^0+(?=\d)/, '') || '0';
	const fracDigits = digits.slice(point).replace(/0+$/, '');
	return { sign: match[1] === '-' ? -1 : 1, intDigits, fracDigits };
}

// the digits before the point (0 for a number under 1)
export function toolTimestampDigitCount(number) {
	return number.intDigits === '0' ? 0 : number.intDigits.length;
}

// the unit a number is read in when nothing says which: by its digits (TOOL_TIMESTAMP_UNIT_LIST)
export function toolTimestampUnitGuess(number) {
	const digitCount = toolTimestampDigitCount(number);
	return TOOL_TIMESTAMP_UNIT_LIST.find((unit) => digitCount <= unit.digitMax);
}

// the moment a number is in a unit: { ns, isCut } (isCut: decimals finer than a nanosecond dropped)
export function toolMomentOfNumber(number, unitId) {
	const unit = toolTimestampUnitOf(unitId) ?? TOOL_TIMESTAMP_UNIT_LIST[0];
	const placeCount = String(unit.nsPer).length - 1;
	const fraction = number.fracDigits.slice(0, placeCount).padEnd(placeCount, '0');
	const whole = BigInt(number.intDigits) * unit.nsPer + BigInt(fraction || '0');
	return { ns: number.sign < 0 ? -whole : whole, isCut: number.fracDigits.length > placeCount };
}

// a moment as a timestamp of a unit, every digit kept: 1765337696, 1765337696.789, -0.5
export function toolTimestampText(ns, unitId) {
	const unit = toolTimestampUnitOf(unitId) ?? TOOL_TIMESTAMP_UNIT_LIST[0];
	const magnitude = ns < 0n ? -ns : ns;
	const whole = magnitude / unit.nsPer;
	const rest = magnitude % unit.nsPer;
	const placeCount = String(unit.nsPer).length - 1;
	const fraction = rest ? `.${pad(rest, placeCount).replace(/0+$/, '')}` : '';
	return `${ns < 0n ? '-' : ''}${whole}${fraction}`;
}

// ---------- zones ----------

// the zones people write by their letters, and what they are read as. Some letters name more than one
// zone (CST: US Central or China, IST: India, Ireland or Israel): read as the first, said in a note
// (TOOL_ZONE_ABBREVIATION_NOTE)
export const TOOL_ZONE_ABBREVIATION = Object.freeze({
	UT: 0, UTC: 0, GMT: 0, Z: 0, WET: 0, WEST: 60, BST: 60, CET: 60, CEST: 120, EET: 120, EEST: 180, MSK: 180,
	IST: 330, ICT: 420, WIB: 420, HKT: 480, SGT: 480, AWST: 480, JST: 540, KST: 540, ACST: 570, AEST: 600, AEDT: 660,
	NZST: 720, NZDT: 780, HST: -600, AKST: -540, AKDT: -480, PST: -480, PDT: -420, MST: -420, MDT: -360, CST: -360,
	CDT: -300, EST: -300, EDT: -240,
});
export const TOOL_ZONE_ABBREVIATION_NOTE = Object.freeze({
	CST: 'CST read as US Central (-06); China Standard Time is +08',
	IST: 'IST read as India (+05:30)',
	BST: 'BST read as British Summer Time (+01)',
});

const ianaFormatByName = new Map();

function ianaFormatOf(name) {
	if (!ianaFormatByName.has(name)) {
		ianaFormatByName.set(name, new Intl.DateTimeFormat('en-US', {
			timeZone: name, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
		}));
	}
	return ianaFormatByName.get(name);
}

// a name of the time zone database the browser knows (Asia/Tokyo), as the browser writes it; '' for none
export function toolZoneIanaName(name) {
	if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$|^UTC$/i.test(String(name ?? ''))) return '';
	try {
		return ianaFormatOf(name).resolvedOptions().timeZone;
	} catch {
		return '';
	}
}

// the names of the zones the browser knows, for choosing one
export function toolZoneIanaNameList() {
	try {
		return Intl.supportedValuesOf('timeZone');
	} catch {
		return ['UTC', 'Europe/London', 'Europe/Paris', 'Asia/Shanghai', 'Asia/Tokyo', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney'];
	}
}

// the zone of the browser by its name (Asia/Tokyo), '' when the browser does not say
export function toolZoneLocalName() {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
	} catch {
		return '';
	}
}

// the milliseconds of a day and time read as if in UTC (years before 100 kept as written)
export function toolUtcMsOf(year, month, day, hour = 0, minute = 0, second = 0) {
	const date = new Date(0);
	date.setUTCFullYear(year, month - 1, day);
	date.setUTCHours(hour, minute, second, 0);
	return date.getTime();
}

function ianaOffsetAt(name, ms) {
	const secondMs = ms - mod(ms, 1000);
	const part = Object.fromEntries(ianaFormatOf(name).formatToParts(new Date(secondMs)).map((one) => [one.type, one.value]));
	const yearWritten = Number(part.year);
	const year = /^b/i.test(part.era ?? '') ? 1 - yearWritten : yearWritten;
	const local = toolUtcMsOf(year, Number(part.month), Number(part.day), Number(part.hour) % 24, Number(part.minute), Number(part.second));
	return Math.round((local - secondMs) / 60000);
}

// the zone a key names: 'local', an offset (+09, +05:30, UTC, Z), a name of the database (Asia/Tokyo);
// null for none
export function toolZoneOfKey(key) {
	const written = String(key ?? '').trim();
	if (!written || written === 'local') return { kind: 'local' };
	const minutes = oaZoneParse(written);
	if (minutes !== null) return { kind: 'offset', minutes };
	const name = toolZoneIanaName(written);
	return name ? { kind: 'iana', name } : null;
}

// the key of a zone, as a zone chosen is kept
export function toolZoneKeyOf(zone) {
	if (!zone || zone.kind === 'local') return 'local';
	return zone.kind === 'offset' ? oaZoneText(zone.minutes) : zone.name;
}

// the offset of a zone at a moment (milliseconds), in minutes
export function toolZoneOffsetAt(zone, ms) {
	if (zone?.kind === 'offset') return zone.minutes;
	if (zone?.kind === 'iana') return ianaOffsetAt(zone.name, ms);
	return -new Date(ms).getTimezoneOffset();
}

// what a zone is called: +09, Asia/Tokyo, the browser's (Asia/Tokyo)
export function toolZoneLabel(zone) {
	if (!zone || zone.kind === 'local') {
		const name = toolZoneLocalName();
		return name ? `${name} (this browser)` : 'This browser\'s zone';
	}
	return zone.kind === 'offset' ? (zone.minutes === 0 ? 'UTC' : oaZoneText(zone.minutes)) : zone.name;
}

// A zone written in a text (the Z of a pattern): Z, UTC, GMT+9, +09:00, +0900, +9, the letters of a zone
// (JST, PST: TOOL_ZONE_ABBREVIATION), a name of the database (Asia/Tokyo); a name in parentheses after it
// (GMT+0900 (Japan Standard Time)) is read over. Answers { zone, note } or null.
export function toolZoneTextRead(text) {
	const written = String(text ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
	if (!written) return null;
	const upper = written.toUpperCase();
	if (Object.hasOwn(TOOL_ZONE_ABBREVIATION, upper) && !/^(?:UTC|GMT|UT|Z)$/.test(upper)) {
		return { zone: { kind: 'offset', minutes: TOOL_ZONE_ABBREVIATION[upper] }, note: TOOL_ZONE_ABBREVIATION_NOTE[upper] ?? '' };
	}
	const minutes = upper === 'UT' ? 0 : oaZoneParse(written);
	if (minutes !== null) return { zone: { kind: 'offset', minutes }, note: '' };
	const name = toolZoneIanaName(written);
	return name ? { zone: { kind: 'iana', name }, note: '' } : null;
}

// the offsets a zone is set to: whole hours from -12 to +14, and the half and three-quarter hours of
// the zones that have them (+05:30 India, +09:30 Adelaide, +05:45 Nepal, -03:30 Newfoundland)
export const TOOL_ZONE_OFFSET_MIN = -12 * 60;
export const TOOL_ZONE_OFFSET_MAX = 14 * 60;
export const TOOL_ZONE_MINUTE_LIST = Object.freeze([0, 30, 45]);

// an offset as its hours and the minutes after them, both counted away from UTC: -03:30 is -3 and 30
export function toolZoneOffsetParts(minutes) {
	const sign = minutes < 0 ? -1 : 1;
	const magnitude = Math.abs(minutes);
	return { hours: sign * Math.floor(magnitude / 60), minutes: magnitude % 60, sign };
}

// an offset made of its hours and minutes (the minutes away from UTC, on the side of the hours; at 0
// hours, ahead), kept between -12:00 and +14:00
export function toolZoneOffsetOfParts(hours, minutes, signAtZero = 1) {
	const sign = hours < 0 || (hours === 0 && signAtZero < 0) ? -1 : 1;
	const total = sign * (Math.abs(hours) * 60 + minutes);
	return Math.min(TOOL_ZONE_OFFSET_MAX, Math.max(TOOL_ZONE_OFFSET_MIN, total));
}

// ---------- the setting kept in the block ----------

// The setting of a block of the tool, from its yaml: { zoneKey, problem }. `zone:` is local (this
// browser's, also when absent), an offset (+09, +05:30, -03:30; a number is hours: 9, 5.5), or a name of
// the database (Asia/Tokyo). A block of before, a line of text, sets nothing. A zone not known is read as
// this browser's, and said (problem).
export function toolTimestampSettingRead(data = {}) {
	let parsed = null;
	try {
		parsed = typeof data.raw === 'string' && data.raw.trim() ? yamlParse(data.raw) : null;
	} catch {
		return { zoneKey: 'local', problem: 'The yaml of the block cannot be read: the zone of this browser.' };
	}
	const written = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed.zone : undefined;
	if (written === undefined || written === null || written === '') return { zoneKey: 'local', problem: '' };
	const zone = typeof written === 'number' ? { kind: 'offset', minutes: Math.round(written * 60) } : toolZoneOfKey(String(written));
	if (!zone || (zone.kind === 'offset' && (zone.minutes < TOOL_ZONE_OFFSET_MIN || zone.minutes > TOOL_ZONE_OFFSET_MAX))) {
		return { zoneKey: 'local', problem: `The zone “${written}” is not one the tool knows: the zone of this browser.` };
	}
	return { zoneKey: toolZoneKeyOf(zone), problem: '' };
}

// the yaml of a block set to a zone
export function toolTimestampSettingRawBuild({ zoneKey = 'local' } = {}) {
	return yamlStringify({ zone: zoneKey || 'local' });
}

// ---------- a moment in a zone ----------

// The moment of a day and time in a zone: { year, month, day, hour, minute, second, fractionNs }. In a
// zone with summer time a time that happens twice (the hour going back) is its first; one that does
// not happen (the hour going forward) is read with the offset before the change.
export function toolMomentOfFields({ year, month, day, hour = 0, minute = 0, second = 0, fractionNs = 0 }, zone) {
	const localMs = toolUtcMsOf(year, month, day, hour, minute, second);
	let ms;
	if (zone?.kind === 'offset') ms = localMs - zone.minutes * 60000;
	else {
		const first = localMs - toolZoneOffsetAt(zone, localMs) * 60000;
		ms = localMs - toolZoneOffsetAt(zone, first) * 60000;
	}
	return BigInt(ms) * NS_PER_MS + BigInt(fractionNs);
}

// a moment as a day and time in a zone: { year, month, day, hour, minute, second, fractionNs (the
// nanoseconds of its second), weekday (0: Sunday), offset (minutes) }
export function toolMomentFields(ns, zone) {
	const ms = toolMomentMs(ns);
	const offset = toolZoneOffsetAt(zone, ms);
	const local = new Date(ms + offset * 60000);
	return {
		year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate(),
		hour: local.getUTCHours(), minute: local.getUTCMinutes(), second: local.getUTCSeconds(),
		fractionNs: Number(bigMod(ns, NS_PER_SECOND)), weekday: local.getUTCDay(), offset,
	};
}

// ---------- the forms of a moment ----------

function yearText(year) {
	return year >= 0 && year <= 9999 ? pad(year, 4) : `${year < 0 ? '-' : '+'}${pad(Math.abs(year), 6)}`;
}

// the decimals of a second, in threes (.789, .789123, .789123456); '' for none
function fractionText(fractionNs) {
	if (!fractionNs) return '';
	const digits = pad(fractionNs, 9);
	if (digits.endsWith('000000')) return `.${digits.slice(0, 3)}`;
	if (digits.endsWith('000')) return `.${digits.slice(0, 6)}`;
	return `.${digits}`;
}

function offsetText(minutes, separator = ':') {
	const sign = minutes < 0 ? '-' : '+';
	return `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}${separator}${pad(Math.abs(minutes) % 60)}`;
}

// as a person reads it, with its zone: 2026-12-10 12:34:56.789 +09
export function toolMomentText(fields) {
	return `${yearText(fields.year)}-${pad(fields.month)}-${pad(fields.day)} ${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)}${fractionText(fields.fractionNs)} ${oaZoneText(fields.offset)}`;
}

// ISO 8601: 2026-12-10T12:34:56.789+09:00, in UTC 2026-12-10T03:34:56.789Z
export function toolMomentIso(fields) {
	return `${yearText(fields.year)}-${pad(fields.month)}-${pad(fields.day)}T${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)}${fractionText(fields.fractionNs)}${fields.offset === 0 ? 'Z' : offsetText(fields.offset)}`;
}

// RFC 2822, as mail and HTTP write a time: Thu, 10 Dec 2026 12:34:56 +0900
export function toolMomentRfc2822(fields) {
	return `${WEEKDAY_SHORT_LIST[fields.weekday]}, ${pad(fields.day)} ${MONTH_SHORT_LIST[fields.month - 1]} ${yearText(fields.year)} ${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)} ${offsetText(fields.offset, '')}`;
}

// the form react-doc names moments in (time-format.md: 20261210_12345678+09, to the hundredth of a
// second, the zone in whole hours); '' in a zone of half hours, which it cannot write
export function toolMomentPageText(fields) {
	if (fields.offset % 60 !== 0 || fields.year < 0 || fields.year > 9999) return '';
	return `${pad(fields.year, 4)}${pad(fields.month)}${pad(fields.day)}_${pad(fields.hour)}${pad(fields.minute)}${pad(fields.second)}${pad(Math.floor(fields.fractionNs / 10_000_000))}${oaZoneText(fields.offset)}`;
}

function dayOfYear(year, month, day) {
	return Math.round((toolUtcMsOf(year, month, day) - toolUtcMsOf(year, 1, 1)) / 86400000) + 1;
}

// the week of ISO 8601 a day is in: { year, week } (weeks start on Monday; the first holds a Thursday)
export function toolIsoWeekOf(year, month, day) {
	const ms = toolUtcMsOf(year, month, day);
	const weekday = mod(new Date(ms).getUTCDay() + 6, 7); // Monday 0
	const thursday = new Date(ms + (3 - weekday) * 86400000);
	const thursdayYear = thursday.getUTCFullYear();
	return { year: thursdayYear, week: Math.floor((dayOfYear(thursdayYear, thursday.getUTCMonth() + 1, thursday.getUTCDate()) - 1) / 7) + 1 };
}

// the day as a calendar sees it: Thursday · day 344 · week 2026-W50
export function toolMomentDayText(fields) {
	const week = toolIsoWeekOf(fields.year, fields.month, fields.day);
	return `${WEEKDAY_LONG_LIST[fields.weekday]} · day ${dayOfYear(fields.year, fields.month, fields.day)} · week ${week.year}-W${pad(week.week)}`;
}

const RELATIVE_UNIT_LIST = [
	{ ms: 365.2425 * 86400000, one: 'year', many: 'years' },
	{ ms: 86400000, one: 'day', many: 'days' },
	{ ms: 3600000, one: 'h', many: 'h' },
	{ ms: 60000, one: 'min', many: 'min' },
	{ ms: 1000, one: 's', many: 's' },
];

// how far from now, in its two largest units: in 3 days 4 h, 5 min 12 s ago, now
export function toolMomentRelativeText(ns, nowMs) {
	const diff = toolMomentMs(ns) - nowMs;
	let rest = Math.abs(diff);
	if (rest < 1000) return 'now';
	const partList = [];
	for (const unit of RELATIVE_UNIT_LIST) {
		const count = Math.floor(rest / unit.ms);
		if (count > 0 || partList.length) {
			if (count > 0) partList.push(`${count} ${count === 1 ? unit.one : unit.many}`);
			rest -= count * unit.ms;
		}
		if (partList.length === 2 || (partList.length && count === 0)) break;
	}
	const text = partList.join(' ');
	return diff > 0 ? `in ${text}` : `${text} ago`;
}
