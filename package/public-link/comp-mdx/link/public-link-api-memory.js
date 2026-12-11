import {
	PUBLIC_LINK_DURATION_OFFER_LIST, PUBLIC_LINK_LIMIT_COUNT, PUBLIC_LINK_NOTE_LENGTH_MAX, publicLinkTargetKeyOf, publicLinkTimeTextOf, publicLinkTimeZoneLocalGet,
} from './public-link.js';

// A link api that keeps its links in memory, answering the contract of the package exactly
// (../../doc/README.md#the-contract): the states by the clock, the history, the limits, the
// refusals. For a demonstration, for tests, and for an app that keeps its links itself (rowList,
// onChange: the rows as they are kept, handed back when the app starts again).
//
//   const api = publicLinkApiMemoryCreate({ permissionList: [{ id: 'read', label: 'Read', says: 'it is shown' }] });
//   await api.create({ target: { documentId: 'd1' }, permissionList: ['read'], expire: { durationSec: 3600 }, note: '' });
//   await api.list({ documentId: 'd1' });        -> { code: 0, message: '', data: { linkList, describe } }
//
//   permissionList   what a link of this api may give: [{ id, label, says }]
//   timeNowGet       () -> ms: the clock (Date.now)
//   timeZone         the zone of the times answered ("+09"; the zone of the machine)
//   durationSec      { min, max, offerList }: what a validity may be, what a page offers
//   linkCountMax     how many links are not revoked at most
//   urlBuild         (token) -> the address a visitor opens; without it url is '' (the host builds it)
//   idMake, tokenMake    () -> the id, the token of a new link (random)
//   rowList          the rows this api starts with; onChange(rowList) is told after every write
//   delayMs          how long an answer takes (0)
//
// A row is a link as it is kept (what link(row) answers is the link of the contract):
//   { linkId, token, target, permissionList, note, timeExpireMs (0: no end),
//     stateHistory: [{ state, time: ms, why }], timeCreatedMs, timeChangedMs }

export const PUBLIC_LINK_MEMORY_DURATION_SEC_MIN = 60;
export const PUBLIC_LINK_MEMORY_DURATION_SEC_MAX = 366 * 86400;
export const PUBLIC_LINK_MEMORY_COUNT_MAX = 50;
export const PUBLIC_LINK_MEMORY_TOKEN_LENGTH = 24;
// how many changes of state a link keeps
const STATE_KEEP_MAX = 30;
const CHAR_LIST = '0123456789abcdefghijklmnopqrstuvwxyz';

export function publicLinkApiMemoryCreate({
	permissionList = [], timeNowGet = () => Date.now(), timeZone = publicLinkTimeZoneLocalGet(), durationSec = {}, linkCountMax = PUBLIC_LINK_MEMORY_COUNT_MAX,
	urlBuild = null, idMake = () => textRandom(12), tokenMake = () => textRandom(PUBLIC_LINK_MEMORY_TOKEN_LENGTH), rowList: rowListStart = [], onChange = null, delayMs = 0,
} = {}) {
	const defineList = permissionList.map((one) => ({ id: one.id, label: one.label ?? one.id, says: one.says ?? '' }));
	const defineIdList = defineList.map((one) => one.id);
	const durationMin = Number(durationSec.min) || PUBLIC_LINK_MEMORY_DURATION_SEC_MIN;
	const durationMax = Number(durationSec.max) || PUBLIC_LINK_MEMORY_DURATION_SEC_MAX;
	const offerList = Array.isArray(durationSec.offerList) ? [...durationSec.offerList] : [...PUBLIC_LINK_DURATION_OFFER_LIST];
	const countMax = Math.floor(Number(linkCountMax)) || PUBLIC_LINK_MEMORY_COUNT_MAX;
	// the rows, the oldest first
	let rowList = rowListStart.map((row) => structuredClone(row));

	const timeText = (timeMs) => publicLinkTimeTextOf(timeMs, timeZone);
	const refuse = (code, message, data = null) => ({ code, message, data });
	const stateWrittenGet = (row) => row.stateHistory[row.stateHistory.length - 1]?.state ?? 'active';
	// the state of a link by the clock: one whose time has passed is expired, whatever was written
	const stateGet = (row) => {
		const state = stateWrittenGet(row);
		return state === 'active' && row.timeExpireMs > 0 && row.timeExpireMs <= timeNowGet() ? 'expired' : state;
	};
	const stateAdd = (row, state, why, timeMs = timeNowGet()) => {
		row.stateHistory = [...row.stateHistory, { state, time: timeMs, why }].slice(-STATE_KEEP_MAX);
	};
	// what the clock says of a link written into its history: expired, at the time it ended
	const stateSettle = (row) => {
		if (stateWrittenGet(row) === 'active' && stateGet(row) === 'expired') stateAdd(row, 'expired', 'timePassed', row.timeExpireMs);
	};
	const linkOf = (row) => ({
		linkId: row.linkId, token: row.token, url: urlBuild ? String(urlBuild(row.token)) : '', target: structuredClone(row.target),
		permissionList: [...row.permissionList], note: row.note,
		state: stateGet(row),
		stateHistory: row.stateHistory.map((one) => ({ state: one.state, time: timeText(one.time), why: one.why })),
		timeExpire: row.timeExpireMs > 0 ? timeText(row.timeExpireMs) : null,
		timeCreated: timeText(row.timeCreatedMs), timeChanged: timeText(row.timeChangedMs),
	});
	const describe = () => ({
		permissionList: defineList.map((one) => ({ ...one })),
		durationSec: { min: durationMin, max: durationMax, offerList: [...offerList] },
		linkCountMax: countMax,
	});
	const written = () => { if (onChange) onChange(rowList.map((row) => structuredClone(row))); };
	const rowPut = (row) => {
		row.timeChangedMs = timeNowGet();
		written();
	};
	const rowGet = (linkId) => (typeof linkId === 'string' && linkId ? rowList.find((row) => row.linkId === linkId) : undefined);

	// the arguments of a request, read: { value } or { refusal }
	const permissionListRead = (value) => {
		if (!Array.isArray(value) || value.length === 0 || value.some((one) => !defineIdList.includes(one))) {
			return { refusal: refuse(-1, `permissionList is a list of what the link gives, of one at least: ${defineIdList.join(', ')}`) };
		}
		// in the order the api declares them
		return { value: defineIdList.filter((id) => value.includes(id)) };
	};
	// a validity as a request says it -> when the link ends (ms), 0 for no end
	const expireRead = (value) => {
		if (value === 'none' || (value && typeof value === 'object' && 'durationSec' in value && (value.durationSec === 0 || value.durationSec === null))) return { value: 0 };
		const duration = value && typeof value === 'object' ? value.durationSec : undefined;
		if (!Number.isInteger(duration) || duration < durationMin || duration > durationMax) {
			return { refusal: refuse(-1, `expire is "none" for a link without end, or { durationSec } from now, between ${durationMin} and ${durationMax}`) };
		}
		return { value: timeNowGet() + duration * 1000 };
	};
	const noteRead = (value) => (typeof value === 'string' && value.length <= PUBLIC_LINK_NOTE_LENGTH_MAX
		? { value }
		: { refusal: refuse(-1, `note is a text of at most ${PUBLIC_LINK_NOTE_LENGTH_MAX} characters`) });
	const targetRead = (value) => (value && typeof value === 'object' && !Array.isArray(value)
		? { value: structuredClone(value) }
		: { refusal: refuse(-1, 'target is what the link opens: an object') });

	const handle = {
		list(target) {
			const targetArg = targetRead(target);
			if (targetArg.refusal) return targetArg.refusal;
			const targetKey = publicLinkTargetKeyOf(targetArg.value);
			// the newest first
			const linkList = rowList.filter((row) => publicLinkTargetKeyOf(row.target) === targetKey).map(linkOf).reverse();
			return { code: 0, message: '', data: { linkList, describe: describe() } };
		},
		create({ target, permissionList: permissionListAsked, expire, note = '' } = {}) {
			const targetArg = targetRead(target);
			const permissionArg = permissionListRead(permissionListAsked);
			const expireArg = expireRead(expire);
			const noteArg = noteRead(note);
			const refusal = targetArg.refusal ?? permissionArg.refusal ?? expireArg.refusal ?? noteArg.refusal;
			if (refusal) return refusal;
			if (rowList.filter((row) => stateGet(row) !== 'revoked').length >= countMax) {
				return refuse(-10, `as many links as may be are issued here (${countMax}): revoke or remove one`, { limit: PUBLIC_LINK_LIMIT_COUNT });
			}
			const timeMs = timeNowGet();
			const row = {
				linkId: idMake(), token: tokenMake(), target: targetArg.value, permissionList: permissionArg.value, note: noteArg.value, timeExpireMs: expireArg.value,
				stateHistory: [{ state: 'active', time: timeMs, why: 'issued' }], timeCreatedMs: timeMs, timeChangedMs: timeMs,
			};
			rowList = [...rowList, row];
			written();
			return { code: 0, message: '', data: linkOf(row) };
		},
		// what is not given is kept; a validity set on an ended link makes it active again; a change
		// that changes nothing writes nothing
		set({ linkId, permissionList: permissionListAsked, expire, note } = {}) {
			const row = rowGet(linkId);
			if (!row) return refuse(-3, `no link ${linkId}`);
			if (stateWrittenGet(row) === 'revoked') return refuse(-1, 'a revoked link is not changed: issue another');
			const permissionArg = permissionListAsked === undefined || permissionListAsked === null ? null : permissionListRead(permissionListAsked);
			const noteArg = note === undefined || note === null ? null : noteRead(note);
			const expireArg = expire === undefined || expire === null ? null : expireRead(expire);
			const refusal = permissionArg?.refusal ?? noteArg?.refusal ?? expireArg?.refusal;
			if (refusal) return refusal;
			const before = JSON.stringify([row.permissionList, row.timeExpireMs, row.note, row.stateHistory.length]);
			// an expiry the clock says is written first, so the history says it
			stateSettle(row);
			const state = stateWrittenGet(row);
			if (permissionArg) row.permissionList = permissionArg.value;
			if (noteArg) row.note = noteArg.value;
			if (expireArg) {
				row.timeExpireMs = expireArg.value;
				if (state === 'expired') stateAdd(row, 'active', 'restored');
			}
			if (JSON.stringify([row.permissionList, row.timeExpireMs, row.note, row.stateHistory.length]) !== before) rowPut(row);
			return { code: 0, message: '', data: linkOf(row) };
		},
		// at once; a second revoke answers the link as it is
		revoke({ linkId } = {}) {
			const row = rowGet(linkId);
			if (!row) return refuse(-3, `no link ${linkId}`);
			stateSettle(row);
			if (stateWrittenGet(row) !== 'revoked') {
				stateAdd(row, 'revoked', 'revoked');
				rowPut(row);
			}
			return { code: 0, message: '', data: linkOf(row) };
		},
		// a link forgotten, in any state
		remove({ linkId } = {}) {
			const row = rowGet(linkId);
			if (!row) return refuse(-3, `no link ${linkId}`);
			rowList = rowList.filter((one) => one !== row);
			written();
			return { code: 0, message: '', data: { linkId: row.linkId } };
		},
	};

	// every answer is a promise, as a service answers; one that could not be made is an answer too
	const answer = (name) => async (arg) => {
		if (delayMs > 0) await new Promise((resolve) => { setTimeout(resolve, delayMs); });
		try {
			return handle[name](arg);
		} catch (error) {
			return refuse(-1, `the link api failed: ${error?.message ?? error}`);
		}
	};
	return {
		list: answer('list'), create: answer('create'), set: answer('set'), revoke: answer('revoke'), remove: answer('remove'),
		// the rows as they are kept now (for whoever keeps them elsewhere)
		rowListGet: () => rowList.map((row) => structuredClone(row)),
	};
}

// characters of 0-9 a-z, by the random source of the platform when it has one
function textRandom(length) {
	const valueList = new Uint32Array(length);
	if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(valueList);
	else for (let index = 0; index < length; index += 1) valueList[index] = Math.floor(Math.random() * 0x100000000);
	let text = '';
	for (const value of valueList) text += CHAR_LIST[value % CHAR_LIST.length];
	return text;
}
