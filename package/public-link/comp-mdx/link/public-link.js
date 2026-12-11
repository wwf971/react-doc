import { publicLinkWord as w } from '../word/public-link-word.js';

// Public links, pure: no React, no MobX, no page (../../doc/README.md). What a link is at a moment
// (its state by the clock, its history), the validities a page offers and what each asks of the
// service, the links of a list counted and ordered, why a link cannot be issued, what a refusal
// says in words, and the draft a person fills before a link is issued or changed.
//
//   link      { linkId, token, key?, url, target, permissionList: [id], note,
//               state: active | expired | revoked, stateHistory: [{ state, time, why }],
//               timeExpire: time | null, timeCreated: time, timeChanged: time }
//   describe  { permissionList: [{ id, label, says }], durationSec: { min, max, offerList }, linkCountMax }
//   expire    "none" (a link without end) | { durationSec } (from now)
//   time      a time text of the project: 20261204_10000000+09
//
// What is said in words is said in the language shown when it is asked for (../word/public-link-word.js).

export const PUBLIC_LINK_STATE_LIST = ['active', 'expired', 'revoked'];
// the word of a state, as it is written (English): drawn through the words of the package (w)
// where a state is drawn; so is why a state began, below
export const PUBLIC_LINK_STATE_WORD = { active: 'Active', expired: 'Expired', revoked: 'Revoked' };
// the tone of a state, for a state chip of the page (.doc-status[data-tone])
export const PUBLIC_LINK_STATE_TONE = { active: 'ok', expired: 'error', revoked: 'plain' };
// why a state began, as a history says it
export const PUBLIC_LINK_WHY_WORD = { issued: 'issued', timePassed: 'its time passed', restored: 'made valid again', revoked: 'revoked by its owner' };

// what a page offers when the service says nothing: 1 hour, 24 hours, 7 days, 30 days
export const PUBLIC_LINK_DURATION_OFFER_LIST = [3600, 86400, 604800, 2592000];
// the validity without end, and the one of a link being changed that keeps what it has
export const PUBLIC_LINK_VALIDITY_NONE_ID = 'none';
export const PUBLIC_LINK_VALIDITY_KEEP_ID = 'keep';
export const PUBLIC_LINK_NOTE_LENGTH_MAX = 200;
export const PUBLIC_LINK_LIMIT_COUNT = 'linkCountMax';

// ------------------------------------------------------------------------------- times

// a time text of the project (20261204_10000000+09) in milliseconds; 0 for none
export function publicLinkTimeMsOf(time) {
	const match = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(\d{2})?([+-]\d{2})?/.exec(typeof time === 'string' ? time : '');
	if (!match) return 0;
	const [, year, month, day, hour, minute, second, centi, zone] = match;
	return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour) - Number(zone ?? 0), Number(minute), Number(second), Number(centi ?? 0) * 10);
}

// the zone of this machine as a time text carries it: "+09"
export function publicLinkTimeZoneLocalGet(date = new Date()) {
	const zoneHour = -Math.round(date.getTimezoneOffset() / 60);
	return `${zoneHour < 0 ? '-' : '+'}${String(Math.abs(zoneHour)).padStart(2, '0')}`;
}

// a moment (ms) as a time text of the project, in a zone ("+09")
export function publicLinkTimeTextOf(timeMs, timeZone = publicLinkTimeZoneLocalGet()) {
	const zoneHour = Number(timeZone) || 0;
	const date = new Date(Number(timeMs) + zoneHour * 3600000);
	const pad = (value, length = 2) => String(value).padStart(length, '0');
	return `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
		+ `_${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}${pad(Math.floor(date.getUTCMilliseconds() / 10))}`
		+ `${zoneHour < 0 ? '-' : '+'}${pad(Math.abs(zoneHour))}`;
}

// ---------------------------------------------------------------------------- validities

// a length of time in words: 3600 -> "1 hour", 86400 -> "24 hours", 604800 -> "7 days"
export function publicLinkDurationLabelOf(durationSec) {
	const count = Math.floor(Number(durationSec) || 0);
	if (count <= 0) return w('No end');
	// a day is said in hours (24 hours): days from two on
	if (count % 86400 === 0 && count >= 172800) return w('{count} days', { count: count / 86400 });
	if (count % 3600 === 0) return w(count === 3600 ? '{count} hour' : '{count} hours', { count: count / 3600 });
	if (count % 60 === 0) return w(count === 60 ? '{count} minute' : '{count} minutes', { count: count / 60 });
	return w(count === 1 ? '{count} second' : '{count} seconds', { count });
}

// the validities a page offers: those the service offers inside its bounds (describe.durationSec:
// { min, max, offerList }), the shortest first, then the one without end
//   -> [{ id, label, durationSec }]   id: the seconds as a text, or "none"; durationSec 0: no end;
//      label: read when it is drawn, in the language shown then
export function publicLinkValidityListOf(durationSec) {
	const min = Number(durationSec?.min) || 0;
	const max = Number(durationSec?.max) || Infinity;
	const offerList = Array.isArray(durationSec?.offerList) && durationSec.offerList.length ? durationSec.offerList : PUBLIC_LINK_DURATION_OFFER_LIST;
	const countList = [...new Set(offerList.map((one) => Math.floor(Number(one))).filter((count) => count > 0 && count >= min && count <= max))].sort((a, b) => a - b);
	return [
		...countList.map((count) => ({ id: String(count), get label() { return publicLinkDurationLabelOf(count); }, durationSec: count })),
		{ id: PUBLIC_LINK_VALIDITY_NONE_ID, get label() { return publicLinkDurationLabelOf(0); }, durationSec: 0 },
	];
}

// a validity as the service takes it: "none", { durationSec } from now, or null (nothing said: what
// the link has is kept)
export function publicLinkExpireOf(validityId) {
	if (validityId === PUBLIC_LINK_VALIDITY_NONE_ID) return 'none';
	const count = Number(validityId);
	return Number.isInteger(count) && count > 0 ? { durationSec: count } : null;
}

// when a link given a validity now would end (ms); 0: it would not end, or the validity says nothing
export function publicLinkTimeEndOf(validityId, timeNowMs = Date.now()) {
	const expire = publicLinkExpireOf(validityId);
	return expire && expire !== 'none' ? timeNowMs + expire.durationSec * 1000 : 0;
}

// --------------------------------------------------------------------- a link at a moment

// the state of a link at a moment: what the service said, and expired once its time has passed
// (a state is a fact of time: the page says it the moment it is true, without asking again)
export function publicLinkStateOf(link, timeNowMs = Date.now()) {
	const state = link?.state === 'revoked' || link?.state === 'expired' ? link.state : 'active';
	if (state !== 'active') return state;
	const timeExpireMs = publicLinkTimeMsOf(link?.timeExpire);
	return timeExpireMs > 0 && timeExpireMs <= timeNowMs ? 'expired' : 'active';
}

// the history of the states of a link at a moment, the oldest first: what the service wrote, and
// the expiry the clock says when it is not written yet (the service writes it, at the time the
// link ended, when the link is next written)
export function publicLinkHistoryOf(link, timeNowMs = Date.now()) {
	const historyList = Array.isArray(link?.stateHistory) ? link.stateHistory : [];
	const stateWritten = historyList[historyList.length - 1]?.state ?? 'active';
	if (publicLinkStateOf(link, timeNowMs) !== 'expired' || stateWritten !== 'active' || !link?.timeExpire) return historyList;
	return [...historyList, { state: 'expired', time: link.timeExpire, why: 'timePassed' }];
}

// when the state a link is in began (a time text; '' when its history does not say)
export function publicLinkStateTimeOf(link, timeNowMs = Date.now()) {
	const historyList = publicLinkHistoryOf(link, timeNowMs);
	const state = publicLinkStateOf(link, timeNowMs);
	for (let index = historyList.length - 1; index >= 0; index -= 1) {
		if (historyList[index].state === state) return String(historyList[index].time ?? '');
	}
	return '';
}

// what a link gives, as the service declares it, in the order it declares: [{ id, label, says }]
// (an id the service does not declare any more: its id as its label)
export function publicLinkPermissionListOf(link, describe) {
	const idList = Array.isArray(link?.permissionList) ? link.permissionList : [];
	const defineList = Array.isArray(describe?.permissionList) ? describe.permissionList : [];
	const defineIdList = defineList.map((one) => one.id);
	return [
		...defineList.filter((one) => idList.includes(one.id)).map((one) => ({ id: one.id, label: one.label || one.id, says: one.says ?? '' })),
		...idList.filter((id) => !defineIdList.includes(id)).map((id) => ({ id, label: String(id), says: '' })),
	];
}

// what names a target: the same text for the same keys and values, whatever their order
export function publicLinkTargetKeyOf(target) {
	const order = (value) => {
		if (Array.isArray(value)) return value.map(order);
		if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, order(value[key])]));
		return value;
	};
	return JSON.stringify(order(target ?? null));
}

// ------------------------------------------------------------------------ a list of links

// the newest first
export function publicLinkListSort(linkList) {
	return [...(linkList ?? [])].sort((a, b) => publicLinkTimeMsOf(b.timeCreated) - publicLinkTimeMsOf(a.timeCreated) || String(b.linkId).localeCompare(String(a.linkId)));
}

// how many links of a list work now
export function publicLinkCountActive(linkList, timeNowMs = Date.now()) {
	return (linkList ?? []).filter((link) => publicLinkStateOf(link, timeNowMs) === 'active').length;
}

// how many links of a list are not revoked: what the limit of the service counts
export function publicLinkCountKept(linkList) {
	return (linkList ?? []).filter((link) => link.state !== 'revoked').length;
}

// the soonest moment an active link of a list ends (ms), 0 when none does: when to look again
export function publicLinkTimeNextGet(linkList, timeNowMs = Date.now()) {
	let timeNext = 0;
	for (const link of linkList ?? []) {
		if (publicLinkStateOf(link, timeNowMs) !== 'active') continue;
		const timeExpireMs = publicLinkTimeMsOf(link.timeExpire);
		if (timeExpireMs > timeNowMs && (!timeNext || timeExpireMs < timeNext)) timeNext = timeExpireMs;
	}
	return timeNext;
}

// ----------------------------------------------------------------------------- refusals

const limitTextBuild = (countMax) => w(
	!countMax ? 'the limit of links is reached: revoke one, or forget one that has expired'
		: countMax === 1 ? 'the limit of {count} link is reached: revoke one, or forget one that has expired'
			: 'the limit of {count} links is reached: revoke one, or forget one that has expired',
	{ count: countMax },
);

// why a link cannot be issued now, in words; '' when it can. The limit of the service counts the
// links that are not revoked
export function publicLinkIssueReasonGet({ linkList, describe }) {
	const countMax = Number(describe?.linkCountMax) || 0;
	if (countMax > 0 && publicLinkCountKept(linkList) >= countMax) return limitTextBuild(countMax);
	return '';
}

// what the service said refusing a request, in words; '' when it did not refuse
export function publicLinkRefusalTextGet(result, describe) {
	if (!result) return w('the service did not answer');
	if (result.code === 0) return '';
	if (result.code === -10 && result.data?.limit === PUBLIC_LINK_LIMIT_COUNT) return limitTextBuild(Number(describe?.linkCountMax) || 0);
	if (result.message) return String(result.message);
	if (result.code === -8) return w('the service refused this account');
	if (result.code === -3) return w('this link is not there any more');
	return w('the service did not answer');
}

// --------------------------------------------------------------------------- the draft

// the permissions a host says every link gives, as a map id -> why
//   permissionFixedList   [{ id, why }], or ids alone (why: the words of the package then)
export function publicLinkPermissionFixedMapOf(permissionFixedList) {
	const map = new Map();
	for (const one of permissionFixedList ?? []) {
		const id = typeof one === 'string' ? one : one?.id;
		if (id) map.set(id, (typeof one === 'object' && one.why) || w('every link gives it'));
	}
	return map;
}

// ids in the order the service declares them (those it does not declare, after)
function permissionOrder(idList, describe) {
	const defineIdList = (describe?.permissionList ?? []).map((one) => one.id);
	const idSet = new Set(idList);
	return [...defineIdList.filter((id) => idSet.has(id)), ...[...idSet].filter((id) => !defineIdList.includes(id))];
}

// what a person fills before a link is issued, or changed: { permissionList, validityId, note }
//   link                  the link changed; none: a new link
//   permissionFixedList   what the host says every link gives: always in the draft
//   durationSecDefault    the validity a new link starts with (0: no end), when the service offers it
export function publicLinkDraftOf({ link = null, describe = null, permissionFixedList = [], durationSecDefault = 0 } = {}) {
	const fixedIdList = [...publicLinkPermissionFixedMapOf(permissionFixedList).keys()];
	const defineIdList = (describe?.permissionList ?? []).map((one) => one.id);
	const fixedDefinedList = fixedIdList.filter((id) => defineIdList.includes(id));
	if (link) {
		return { permissionList: permissionOrder([...(link.permissionList ?? []), ...fixedDefinedList], describe), validityId: PUBLIC_LINK_VALIDITY_KEEP_ID, note: String(link.note ?? '') };
	}
	const validityId = String(Math.floor(Number(durationSecDefault) || 0));
	const isOffered = publicLinkValidityListOf(describe?.durationSec).some((one) => one.id === validityId);
	return {
		// the first thing the service declares is what a link gives at least
		permissionList: fixedDefinedList.length ? permissionOrder(fixedDefinedList, describe) : defineIdList.slice(0, 1),
		validityId: isOffered ? validityId : PUBLIC_LINK_VALIDITY_NONE_ID,
		note: '',
	};
}

// a permission of a draft switched; one the host fixed stays -> the draft
export function publicLinkDraftPermissionToggle(draft, id, { describe = null, permissionFixedList = [] } = {}) {
	if (publicLinkPermissionFixedMapOf(permissionFixedList).has(id)) return draft;
	const idList = draft.permissionList.includes(id) ? draft.permissionList.filter((one) => one !== id) : [...draft.permissionList, id];
	return { ...draft, permissionList: permissionOrder(idList, describe) };
}

// why a draft cannot be saved, in words; '' when it can
export function publicLinkDraftProblemGet(draft) {
	if (!draft?.permissionList?.length) return w('a link gives one thing at least: choose what it gives');
	if (String(draft.note ?? '').length > PUBLIC_LINK_NOTE_LENGTH_MAX) return w('the note is longer than {count} characters', { count: PUBLIC_LINK_NOTE_LENGTH_MAX });
	return '';
}

// a draft as a new link is asked for: { permissionList, expire, note }
export function publicLinkDraftCreateOf(draft) {
	return { permissionList: [...draft.permissionList], expire: publicLinkExpireOf(draft.validityId) ?? 'none', note: String(draft.note ?? '').trim() };
}

// what a draft changes of a link: { permissionList?, expire?, note? }, only what differs (what is
// not given is kept by the service); nothing in it: nothing to save
export function publicLinkDraftChangeOf(link, draft) {
	const change = {};
	const before = [...(link?.permissionList ?? [])].sort().join('\n');
	if ([...draft.permissionList].sort().join('\n') !== before) change.permissionList = [...draft.permissionList];
	const expire = publicLinkExpireOf(draft.validityId);
	// no end asked of a link that has none and still works: nothing changes
	const isSameEnd = expire === 'none' && !link?.timeExpire;
	if (expire && !isSameEnd) change.expire = expire;
	const note = String(draft.note ?? '').trim();
	if (note !== String(link?.note ?? '')) change.note = note;
	return change;
}
