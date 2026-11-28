import { yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';
import { OA_TIME_CLOCK_LIST, OA_TIME_LAYOUT_LIST, oaTimeFormat, oaTimeLengthText, oaTimeParse, oaTimeRangeText, oaTimeSpanIsSet, oaTimeTextOf } from '../time/oa-time.js';
import { oaTimeParseOptionsOf, oaTimePeriodsOf } from '../time/oa-config.js';
import { OA_EVENT_STATUS_LIST, oaStatusChangeAdd, oaStatusHistoryRead, oaStatusItemOf, oaStatusLatest } from '../status/oa-status.js';

// The data of every card of the package (doc/README.md#how-a-card-is-made): one mapping of yaml, the
// fields of a card given by its **kind**. What a card draws, what its edit mode types and what it
// exposes to the page are read and written here, so both directions stay in one place.
//
// **A card is its entries** (doc/README.md#entries): every key of its mapping but a few of its head
// (title, description, status, how its time is written) is an entry, in the order written, which is
// the order the card draws them and the author changes. A key the kind knows is a **standard entry**:
// it has a meaning other cards use (a time, which a timetable reads; a link, which Join opens; a number
// and a passcode, copied), recognized by the field's id, its label or another of its names, whatever
// the case and the spaces ("Meeting ID", "meetingId"). **Any other key is an entry of its own**: a label
// and its text, kept as written. A kind:
//   name, label     what it is ('reservation', 'Zoom meeting reservation')
//   typeList        what it is a special type of: ['event'] (oaEventKindCreate, doc/event.md)
//   fieldList       [{ id, label, placeholder, kind?, nameList? }] in the order of a new card, kind:
//                     text       (default) typed plain, no token, no slash (a link is full of "/")
//                     cellText   a text of the cell editing kit: its tokens (a link, a view of an object)
//                     time       a time span of oa-time.js: typed loosely, kept in one form, shown in a format
//                     list       names (people): typed as one text, "Sato, Tanaka"; kept as a list
//                     status     the history of its status (oa-status.js: statusList), never the status
//                                alone: a list of changes, each at a moment
//                     choice     a property, not a value: how the card is drawn (its time format), one of
//                                valueList, '' the package's preference; never drawn as a value
//                   nameList: other names a key may give it ("ID", "Zoom ID")
//   sourceRaw       the yaml of a new block
//   readMore(parsed, card)   optional: what an older form of its data says (a Zoom duration)
//   formerKeyList   the keys of an older form readMore reads: never kept as entries (duration)
// In the card read, every field is a text but a status, which is its history (an array); its entries in
// order are card.entryList: [{ key, fieldId }] for a standard entry (its value is card[fieldId]),
// [{ key, fieldId: null, value }] for one of its own.
//
// The time of a card is written in the stored form ("2026-11-25 10:00~10:45 +09", oa-time.js) and
// shown in its format: its own (timeFormat, timeClock) or the package's preferences (oa-config.js).

export const OA_CARD_TIME_FORMAT_FIELD_LIST = Object.freeze([
	{
		id: 'timeFormat', label: 'Time format', kind: 'choice',
		valueList: OA_TIME_LAYOUT_LIST.map((one) => one.id), valueLabelById: Object.fromEntries(OA_TIME_LAYOUT_LIST.map((one) => [one.id, `${one.label}: ${one.example}`])),
		defaultLabel: 'The package\'s (TimeFormat)',
	},
	{
		id: 'timeClock', label: 'Clock', kind: 'choice',
		valueList: OA_TIME_CLOCK_LIST.map((one) => one.id), valueLabelById: Object.fromEntries(OA_TIME_CLOCK_LIST.map((one) => [one.id, `${one.label}: ${one.example}`])),
		defaultLabel: 'The package\'s (TimeClock)',
	},
]);

export const OA_CARD_DESCRIPTION_FIELD = Object.freeze({ id: 'description', label: 'Description', placeholder: 'what it is about', kind: 'cellText', nameList: ['Notes', 'About'] });

// the link of a card (Join opens it): a standard entry of every meeting and class
export const OA_CARD_URL_FIELD = Object.freeze({ id: 'url', label: 'Link', placeholder: 'e.g. https://…', row: 'pair', display: 'link', isCopied: true, nameList: ['URL', 'Meeting URL', 'Meeting link', 'Join URL', 'Join link'] });

// the fields of a kind that are values: drawn on the card, added and removed there
export function oaCardValueFieldList(kind) {
	return kind.fieldList.filter((field) => field.kind !== 'choice');
}

// a field of the head: drawn in its own place (the title, the status beside it, the description under
// the entries, how the time is written), never among the entries
export function oaCardFieldIsHead(field) {
	return field.id === 'title' || field.id === 'description' || field.kind === 'status' || field.kind === 'choice';
}

// the standard entries of a kind, in the order of a new card
export function oaCardEntryFieldList(kind) {
	return kind.fieldList.filter((field) => !oaCardFieldIsHead(field));
}

// a key as compared: no case, no spaces or marks between words ("Meeting ID" = "meetingId")
export const oaCardKeyNorm = (key) => String(key ?? '').toLowerCase().replace(/[\s_\-.:：・]/g, '');

// the field of a kind a key names (its id, its label, another of its names), null for a key of its own
export function oaCardFieldOfKey(kind, key) {
	const norm = oaCardKeyNorm(key);
	if (!norm) return null;
	return kind.fieldList.find((field) => [field.id, field.label, ...(field.nameList ?? [])].some((name) => oaCardKeyNorm(name) === norm)) ?? null;
}

// a value of a field as the card keeps it: a status its history, any other a text (a list "Sato, Tanaka")
function oaCardFieldValueRead(field, one) {
	if (field.kind === 'status') return oaStatusHistoryRead(one);
	if (field.kind === 'list') return Array.isArray(one) ? one.map(String).filter(Boolean).join(', ') : one === undefined || one === null ? '' : String(one);
	return one === undefined || one === null ? '' : String(one);
}

// the text of an entry of its own, whatever its value is written as (a list: its items joined)
function oaCardEntryTextOf(one) {
	if (one === undefined || one === null) return '';
	if (Array.isArray(one)) return one.map(oaCardEntryTextOf).filter(Boolean).join(', ');
	if (typeof one === 'object') return JSON.stringify(one);
	return String(one);
}

// a value parsed with its mappings as Maps (the order of their keys kept), back to plain data
function oaCardPlainOf(one) {
	if (one instanceof Map) return Object.fromEntries([...one].map(([key, value]) => [String(key), oaCardPlainOf(value)]));
	if (Array.isArray(one)) return one.map(oaCardPlainOf);
	return one;
}

// the card a block holds: its yaml (data.raw), or fields given as props; every field a text, the entries
// in the order written (card.entryList)
export function oaCardRead(kind, data = {}) {
	// the keys in the order written: a mapping read as a Map (a key of digits keeps its place)
	let pairList = [];
	if (typeof data.raw === 'string' && data.raw.trim()) {
		const parsed = yamlParse(data.raw, { mapAsMap: true });
		if (parsed instanceof Map) pairList = [...parsed].map(([key, one]) => [String(key), oaCardPlainOf(one)]);
	}
	const card = {};
	const entryList = [];
	const fieldIdSeen = new Set();
	const formerNormSet = new Set((kind.formerKeyList ?? []).map(oaCardKeyNorm));
	for (const [key, one] of pairList) {
		if (formerNormSet.has(oaCardKeyNorm(key))) continue;
		const field = oaCardFieldOfKey(kind, key);
		// a second key naming a field already read is an entry of its own
		if (field && !fieldIdSeen.has(field.id)) {
			fieldIdSeen.add(field.id);
			card[field.id] = oaCardFieldValueRead(field, one);
			if (!oaCardFieldIsHead(field)) entryList.push({ key, fieldId: field.id });
		} else entryList.push({ key, fieldId: null, value: oaCardEntryTextOf(one) });
	}
	// a field not written: as given in the props, else empty
	for (const field of kind.fieldList) if (!fieldIdSeen.has(field.id)) card[field.id] = oaCardFieldValueRead(field, data[field.id]);
	card.entryList = entryList;
	kind.readMore?.(Object.fromEntries(pairList), card);
	return card;
}

// the entries a card holds, in order: every one written (with a text or none yet: an entry is taken away,
// never emptied away), then a standard one with no place yet that has a value or is shown (just added,
// its control open: isShown), in the order of the kind. A card read shows those with a text only
export function oaCardEntryListOf(kind, card, isShown = (id) => oaCardValueIsSet(card[id])) {
	const listed = card.entryList ?? [];
	const placedIdSet = new Set(listed.map((entry) => entry.fieldId).filter(Boolean));
	const added = oaCardEntryFieldList(kind).filter((field) => !placedIdSet.has(field.id) && isShown(field.id)).map((field) => ({ key: field.id, fieldId: field.id }));
	return [...listed, ...added];
}

// ---------- the entries changed: each answers the card changed, or null when nothing changes ----------

// an entry moved to another place among the entries (indexes of oaCardEntryListOf)
export function oaCardEntryMove(kind, card, indexFrom, indexTo) {
	const list = oaCardEntryListOf(kind, card);
	if (indexFrom === indexTo || indexFrom < 0 || indexFrom >= list.length || indexTo < 0 || indexTo >= list.length) return null;
	const moved = list.slice();
	const [entry] = moved.splice(indexFrom, 1);
	moved.splice(indexTo, 0, entry);
	return { ...card, entryList: moved };
}

// the name an entry of its own gets when none is typed: Entry, Entry 2, ...
export function oaCardEntryKeyNew(kind, card) {
	const taken = new Set(oaCardEntryListOf(kind, card).map((entry) => oaCardKeyNorm(entry.key)));
	for (let count = 1; ; count += 1) {
		const key = count === 1 ? 'Entry' : `Entry ${count}`;
		if (!taken.has(oaCardKeyNorm(key)) && !oaCardFieldOfKey(kind, key)) return key;
	}
}

// an entry of its own added at the end (or at index), its key the one given or a new one, no text yet
export function oaCardEntryAdd(kind, card, { key = oaCardEntryKeyNew(kind, card), value = '', index } = {}) {
	if (oaCardEntryKeyReason(kind, card, key)) return null;
	const list = oaCardEntryListOf(kind, card);
	const at = Number.isInteger(index) ? Math.max(0, Math.min(list.length, index)) : list.length;
	return { ...card, entryList: [...list.slice(0, at), { key, fieldId: null, value: String(value) }, ...list.slice(at)] };
}

// why a key cannot name an entry of a card: empty, of the head, or naming another entry (the one being
// renamed, keyBefore, aside); '' when it can
export function oaCardEntryKeyReason(kind, card, key, keyBefore = null) {
	const norm = oaCardKeyNorm(key);
	if (!norm) return 'An entry has a name.';
	const field = oaCardFieldOfKey(kind, key);
	if (field && oaCardFieldIsHead(field)) return `${field.label} is not an entry: it has its own place on the card.`;
	const other = oaCardEntryListOf(kind, card).find((entry) => entry.key !== keyBefore && (oaCardKeyNorm(entry.key) === norm || (field && entry.fieldId === field.id)));
	return other ? `The card has ${other.key} already.` : '';
}

// an entry taken away (a standard one: its value emptied)
export function oaCardEntryRemove(kind, card, key) {
	const list = oaCardEntryListOf(kind, card);
	const entry = list.find((one) => one.key === key);
	if (!entry) return null;
	return { ...card, ...(entry.fieldId ? { [entry.fieldId]: '' } : {}), entryList: list.filter((one) => one !== entry) };
}

// an entry renamed, in its place: a name the kind knows makes it that standard entry (its text its
// value), a name of its own makes a standard entry one of its own
export function oaCardEntryRename(kind, card, key, keyNew) {
	const keyTrimmed = String(keyNew ?? '').trim();
	if (keyTrimmed === key || oaCardEntryKeyReason(kind, card, keyTrimmed, key)) return null;
	const list = oaCardEntryListOf(kind, card);
	const index = list.findIndex((one) => one.key === key);
	if (index < 0) return null;
	const entry = list[index];
	const text = entry.fieldId ? String(card[entry.fieldId] ?? '') : String(entry.value ?? '');
	const field = oaCardFieldOfKey(kind, keyTrimmed);
	const cardNext = { ...card, ...(entry.fieldId ? { [entry.fieldId]: '' } : {}) };
	const entryNext = field ? { key: keyTrimmed, fieldId: field.id } : { key: keyTrimmed, fieldId: null, value: text };
	if (field) cardNext[field.id] = oaCardFieldNormalize(kind, field.id, text, { card });
	cardNext.entryList = list.map((one, at) => (at === index ? entryNext : one));
	return cardNext;
}

// the text of an entry of its own set
export function oaCardEntryValueSet(kind, card, key, text) {
	const list = oaCardEntryListOf(kind, card);
	if (!list.some((one) => one.key === key && one.fieldId === null)) return null;
	return { ...card, entryList: list.map((one) => (one.key === key && one.fieldId === null ? { ...one, value: String(text ?? '') } : one)) };
}

// the yaml of a card: its title, its entries in their order (a standard one under the key it was
// written with; every entry kept with no text too, so a name just given, a value to fill, stays),
// then the rest of its head. isTrimmed false: a value written as it is (a field being typed elsewhere
// keeps the space typed last). A Map, so its keys keep their order (a key of digits too)
export function oaCardRawBuild(kind, card, { isTrimmed = true } = {}) {
	const value = new Map();
	// isKept: written with no text too (an entry); a value of the head is left out while empty
	const put = (key, field, isKept = false) => {
		const id = field.id;
		if (field.kind === 'status') {
			const history = Array.isArray(card[id]) ? card[id] : [];
			if (history.length) value.set(key, history.map((entry) => ({ status: entry.status, time: entry.time, ...(entry.by ? { by: entry.by } : {}) })));
			return;
		}
		const written = String(card[id] ?? '');
		const text = written.trim();
		if (!text) {
			if (isKept) value.set(key, '');
			return;
		}
		value.set(key, field.kind === 'list' ? oaCardListOf(written) : isTrimmed ? text : written);
	};
	const fieldById = Object.fromEntries(kind.fieldList.map((field) => [field.id, field]));
	if (fieldById.title) put('title', fieldById.title);
	for (const entry of oaCardEntryListOf(kind, card)) {
		if (entry.fieldId) put(entry.key, fieldById[entry.fieldId], true);
		else value.set(entry.key, isTrimmed ? String(entry.value ?? '').trim() : String(entry.value ?? ''));
	}
	for (const field of kind.fieldList) if (field.id !== 'title' && oaCardFieldIsHead(field)) put(field.id, field);
	return value.size ? yamlStringify(value) : '';
}

// the names of a list typed as one text: "Sato, Tanaka" (a Japanese comma too)
export function oaCardListOf(text) {
	return String(text ?? '').split(/[,、，]/).map((one) => one.trim()).filter(Boolean);
}

// whether a value is written: a text not empty, a history with a change
export function oaCardValueIsSet(value) {
	return Array.isArray(value) ? value.length > 0 : Boolean(String(value ?? '').trim());
}

// the time of a card as a span, null when it has none or what is written is no time
export function oaCardSpanOf(card) {
	if (!card?.time) return null;
	const { span } = oaTimeParse(card.time);
	return oaTimeSpanIsSet(span) ? span : null;
}

// what the card shows for its time: { text, lengthText, rangeText, message }. text in the card's format
// (its own, else the package's preference); rangeText: the range a time not exact refers to (evening:
// 17:00–22:00, the page's parts); a time that cannot be read is shown as written, with why
export function oaCardTimeShownOf(card, preference = {}) {
	const written = String(card?.time ?? '').trim();
	if (!written) return { text: '', lengthText: '', rangeText: '', message: '' };
	const { span, message } = oaTimeParse(written);
	if (!span) return { text: written, lengthText: '', rangeText: '', message: message ?? '' };
	const format = oaCardFormatOf(card, preference);
	return { text: oaTimeFormat(span, format), lengthText: oaTimeLengthText(span), rangeText: oaTimeRangeText(span, oaTimePeriodsOf(preference), { clock: format.clock }), message: '' };
}

// the format a card writes its time in: { layout, clock }
export function oaCardFormatOf(card, preference = {}) {
	const layout = OA_TIME_LAYOUT_LIST.some((one) => one.id === card?.timeFormat) ? card.timeFormat : preference.TimeFormat ?? 'full';
	const clock = OA_TIME_CLOCK_LIST.some((one) => one.id === card?.timeClock) ? card.timeClock : preference.TimeClock ?? '24h';
	return { layout, clock };
}

// a value as the card keeps it, so what is typed is what is read: a time read loosely and kept in the
// stored form (what is not typed kept from the time it had); a description keeps its lines; anything
// else as typed, trimmed. preference: the package's (the first day of the week). A value that is not
// read is kept as typed
export function oaCardFieldNormalize(kind, id, text, { card = {}, preference = {} } = {}) {
	const field = kind.fieldList.find((one) => one.id === id);
	const value = String(text ?? '').trim();
	if (field?.kind === 'time') {
		const { span, message } = oaTimeParse(value, oaTimeParseOptionsOf(preference, oaCardSpanOf(card)));
		return message ? value : span ? oaTimeTextOf(span) : '';
	}
	if (field?.kind === 'cellText') return String(text ?? '').replace(/\s+$/, '');
	if (field?.kind === 'status') return Array.isArray(text) ? oaStatusHistoryRead(text) : [];
	if (field?.kind === 'list') return oaCardListOf(value).join(', ');
	if (field?.kind === 'choice') return field.valueList.includes(value) ? value : '';
	return kind.normalizeMore?.(id, value) ?? value;
}

// the fields of a kind as a component offers them to whoever edits its data value by value without
// drawing it (expose.dataFields, main/doc_page_impl_mdx_comp.md#what-a-component-exposes: the edit card
// of a card of a card diagram holding it)
//   fieldList                  [{ id, label, placeholder, isMultiline?, kind?: 'enum', valueList?,
//                              valueLabels?, isProperty? }]: the values of its head (title, status,
//                              description), then the properties (a choice)
//   valueListGet(data)         { id: text }: what each holds, as the card reads it
//   rawWithValue(data, id, text)   the yaml with one value changed, written as typed (a time read)
//   entries                    its entries, in their order (main/doc_page_impl_mdx_comp.md: dataFields):
//     listGet(data)            [{ key, label, value, isStandard, placeholder }]
//     rawWithValue(data, key, text), rawWithMove(data, indexFrom, indexTo), rawWithRemove(data, key),
//     rawWithAdd(data) (an entry of its own, a name given it), rawWithRename(data, key, keyNew),
//     keyReason(data, key, keyNew): why a name cannot be given ('' when it can)
//     every rawWith… answers the yaml changed, null when nothing changes
//   a status is offered as a choice of the status it is at: one chosen is a change made now, never the
//   history written over
export function oaCardDataFieldsOf(kind) {
	const fieldById = Object.fromEntries(kind.fieldList.map((field) => [field.id, field]));
	const rawOf = (card) => oaCardRawBuild(kind, card, { isTrimmed: false });
	const rawOrNull = (card) => (card ? rawOf(card) : null);
	const valueFieldList = oaCardValueFieldList(kind).filter((field) => oaCardFieldIsHead(field)).map(({ id, label, placeholder, kind: fieldKind, statusList }) => (fieldKind === 'status'
		? { id, label, kind: 'enum', valueList: ['', ...statusList.map((one) => one.id)], valueLabels: { '': 'None yet', ...Object.fromEntries(statusList.map((one) => [one.id, one.label])) } }
		: { id, label, placeholder, ...(fieldKind === 'cellText' ? { isMultiline: true } : {}) }));
	const propertyFieldList = kind.fieldList.filter((field) => field.kind === 'choice').map((field) => ({
		id: field.id, label: field.label, kind: 'enum', isProperty: true,
		valueList: ['', ...field.valueList], valueLabels: { '': field.defaultLabel, ...field.valueLabelById },
	}));
	return {
		fieldList: [...valueFieldList, ...propertyFieldList],
		valueListGet: (data) => {
			const card = oaCardRead(kind, data);
			for (const field of kind.fieldList) if (field.kind === 'status') card[field.id] = oaStatusLatest(card[field.id])?.status ?? '';
			return card;
		},
		rawWithValue: (data, id, text) => {
			const card = oaCardRead(kind, data);
			const field = kind.fieldList.find((one) => one.id === id);
			if (field?.kind === 'status') {
				const status = String(text ?? '');
				if (!status || status === oaStatusLatest(card[id])?.status) return oaCardRawBuild(kind, card);
				return oaCardRawBuild(kind, { ...card, [id]: oaStatusChangeAdd(card[id], status) });
			}
			// a time is read as it is typed in the card; anything else is written as typed
			const value = field?.kind === 'time' || field?.kind === 'choice' ? oaCardFieldNormalize(kind, id, text, { card }) : String(text ?? '');
			return oaCardRawBuild(kind, { ...card, [id]: value }, { isTrimmed: false });
		},
		entries: {
			label: 'Entries',
			listGet: (data) => {
				const card = oaCardRead(kind, data);
				return oaCardEntryListOf(kind, card).map((entry) => {
					const field = entry.fieldId ? fieldById[entry.fieldId] : null;
					return { key: entry.key, label: field ? field.label : entry.key, value: field ? String(card[field.id] ?? '') : String(entry.value ?? ''), isStandard: Boolean(field), placeholder: field?.placeholder ?? '' };
				});
			},
			rawWithValue: (data, key, text) => {
				const card = oaCardRead(kind, data);
				const entry = oaCardEntryListOf(kind, card).find((one) => one.key === key);
				if (!entry) return null;
				if (!entry.fieldId) return rawOrNull(oaCardEntryValueSet(kind, card, key, text));
				const field = fieldById[entry.fieldId];
				const value = field.kind === 'time' ? oaCardFieldNormalize(kind, field.id, text, { card }) : String(text ?? '');
				return rawOf({ ...card, [field.id]: value });
			},
			rawWithMove: (data, indexFrom, indexTo) => rawOrNull(oaCardEntryMove(kind, oaCardRead(kind, data), indexFrom, indexTo)),
			rawWithRemove: (data, key) => rawOrNull(oaCardEntryRemove(kind, oaCardRead(kind, data), key)),
			rawWithAdd: (data) => rawOrNull(oaCardEntryAdd(kind, oaCardRead(kind, data))),
			rawWithRename: (data, key, keyNew) => rawOrNull(oaCardEntryRename(kind, oaCardRead(kind, data), key, keyNew)),
			keyReason: (data, key, keyNew) => oaCardEntryKeyReason(kind, oaCardRead(kind, data), String(keyNew ?? '').trim(), key),
		},
	};
}

// what a card at a time tells whoever collects times (expose.timeItem, doc/time.md#a-card-at-a-time):
//   spanGet(data)          its span (oa-time.js), null when it says no time
//   spanSet(data, span)    its yaml with the span changed (a timetable moving it), the format kept
//   titleGet(data)         what it is called in a list of times
export function oaTimeItemOf(kind) {
	return Object.freeze({
		spanGet: (data) => oaCardSpanOf(oaCardRead(kind, data)),
		spanSet: (data, span) => oaCardRawBuild(kind, { ...oaCardRead(kind, data), time: span ? oaTimeTextOf(span) : '' }),
		titleGet: (data) => oaCardRead(kind, data).title || kind.label,
	});
}

// what a card at a status tells whoever reads it (expose.statusItem: oa-status.js), null for a kind without
export function oaCardStatusItemOf(kind) {
	const field = kind.fieldList.find((one) => one.kind === 'status');
	return field ? oaStatusItemOf({ read: (data) => oaCardRead(kind, data), fieldId: field.id, statusList: field.statusList }) : null;
}

// ---------- events (doc/event.md) ----------

// the fields every event has, in their order: what it is, when, who, where, a description, its status;
// how its time is written. A special type of event (a Zoom reservation, a class of a course) is made
// from them (oaEventKindCreate), so whatever reads an event reads it in any of them
// How an entry is drawn (OaCard.jsx: OaCardEntryList), said by its field (an entry of its own is a pair):
//   row        time   the time, its length beside it (the line under the title of every card at a time)
//              line   its mark and its value across the card (iconName: people, place, teacher)
//              pair   its label at the left, its value at the right of the row (the default: an ID, a link)
//   isCopied   a button copying it follows the value (a number, a passcode, a link)
//   display    link: drawn as a link, its address shortened
export const OA_EVENT_FIELD = Object.freeze({
	title: { id: 'title', label: 'Event', placeholder: 'what it is', nameList: ['Name', 'Subject'] },
	time: { id: 'time', label: 'Time', placeholder: 'e.g. 1128 1900 2100', kind: 'time', row: 'time', nameList: ['When', 'Date'] },
	people: { id: 'people', label: 'People', placeholder: 'who: Sato, Tanaka', kind: 'list', row: 'line', iconName: 'people', nameList: ['Who', 'Attendees', 'Participants'] },
	place: { id: 'place', label: 'Place', placeholder: 'where', row: 'line', iconName: 'place', nameList: ['Where', 'Location'] },
	description: OA_CARD_DESCRIPTION_FIELD,
	statusHistory: { id: 'statusHistory', label: 'Status', kind: 'status', statusList: OA_EVENT_STATUS_LIST },
});

// a kind of event: the fields of an event, some of them changed or left out, others added where they go
//   fieldById     { id: field | null }: a field of the event changed (its label: Course), or left out (null)
//   fieldAfterById   { id: [field] }: fields of its own after a field of the event (a link after the people)
export function oaEventKindCreate({ name, label, fieldById = {}, fieldAfterById = {}, sourceRaw, readMore, normalizeMore, formerKeyList, ...more }) {
	const fieldList = [];
	for (const [id, field] of Object.entries(OA_EVENT_FIELD)) {
		const own = id in fieldById ? fieldById[id] : field;
		if (own) fieldList.push(own === field ? field : { ...field, ...own });
		fieldList.push(...(fieldAfterById[id] ?? []));
	}
	fieldList.push(...OA_CARD_TIME_FORMAT_FIELD_LIST);
	return Object.freeze({ name, label, typeList: ['event'], fieldList, sourceRaw, ...(readMore ? { readMore } : {}), ...(normalizeMore ? { normalizeMore } : {}), ...(formerKeyList ? { formerKeyList } : {}), ...more });
}

// the source of a new block (expose.sourceDefaultCreate): the fields to fill, the title written
export function oaCardSourceDefaultCreate(kind) {
	return () => ({ lang: 'yaml', raw: kind.sourceRaw });
}
