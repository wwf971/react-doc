import { yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';
import { oaCardDataFieldsOf, oaCardRawBuild, oaCardRead } from '../oa-card/oa-card-data.js';
import { oaSealProblemOf, oaSealRead } from './oa-seal.js';

// A sealed card (doc/sealed.md): a card of the package whose kind keeps most of what it holds secret.
// Its yaml, as the document holds it, is what is kept in the clear, then the seal of everything else:
//
//   title: Main card              kept in the clear: the fields of its kind with isClear (the title,
//   brand: visa                   the type of a bank card, the site of an account), and what the kind
//   numberEnd: '4242'             derives in the clear (kind.sealDerive: the last four digits, where the
//   seal:                         card says so)
//     cipher: passphrase-aes-gcm  the seal (oa-seal.js): the yaml of every other field and entry, in
//     ...                         their order (entries of its own are always sealed)
//
// While a card is open (its passphrase given in this page), the card layer (OaCardKindRender, OaCardEdit)
// draws and edits the whole card, its **plain yaml**: the fields kept in the clear first, then the sealed
// ones, as one card of its kind. Every change is split again into the clear part and the sealed text,
// which is sealed with the key of the card (OaSealedCard.jsx). Nothing sealed is ever written in the clear.
//
// a sealed kind adds to a kind of the card layer (oa-card-data.js):
//   field.isClear          kept in the clear (anything else is sealed)
//   sealDerive(card)       [[key, value]]: what it writes in the clear from the open card (the last four
//                          digits of a number, where the card says so); read back while it is locked
//   sealDerivedKeyList     those keys: never entries, dropped when the card is opened
//   sealPrepare(card)      the open card before it is split (a type read from a number)
//   sealDeriveLocked(card, derived)   what stays derived while it is locked and its clear part changes
//                          (the last digits dropped when the card no longer keeps them in the clear)

export const OA_SEAL_KEY = 'seal';

const yamlMapOf = (raw) => {
	if (typeof raw !== 'string' || !raw.trim()) return new Map();
	try {
		const parsed = yamlParse(raw, { mapAsMap: true });
		return parsed instanceof Map ? parsed : new Map();
	} catch {
		return new Map();
	}
};

// a value parsed with its mappings as Maps, back to plain data (the seal is a mapping)
const plainOf = (one) => (one instanceof Map ? Object.fromEntries([...one].map(([key, value]) => [String(key), plainOf(value)])) : Array.isArray(one) ? one.map(plainOf) : one);

// the kind of the fields kept in the clear: what is edited while the card is locked (its title, its type)
export function oaSealedKindClearOf(kind) {
	return Object.freeze({ ...kind, fieldList: kind.fieldList.filter((field) => field.isClear) });
}

// the yaml of a sealed card as the document holds it, read:
//   { clearRaw (its keys in the clear, without the seal and what is derived), seal (oa-seal.js, or null),
//     sealValue (the seal as written: kept as it is by a write while the card is locked),
//     sealProblem (a seal written that this page cannot read: why), isSealed (a seal is written),
//     derived: { key: value } (kind.sealDerivedKeyList) }
export function oaSealedStoredRead(kind, raw) {
	const map = yamlMapOf(raw);
	const derivedKeySet = new Set(kind.sealDerivedKeyList ?? []);
	const clear = new Map();
	const derived = {};
	let sealValue;
	for (const [keyGiven, value] of map) {
		const key = String(keyGiven);
		if (key === OA_SEAL_KEY) sealValue = plainOf(value);
		else if (derivedKeySet.has(key)) derived[key] = value === null || value === undefined ? '' : String(value);
		else clear.set(key, value);
	}
	const isSealed = sealValue !== undefined;
	return {
		clearRaw: clear.size ? yamlStringify(clear) : '',
		seal: isSealed ? oaSealRead(sealValue) : null,
		sealValue: isSealed ? sealValue : null,
		sealProblem: isSealed ? oaSealProblemOf(sealValue) : '',
		isSealed,
		derived,
	};
}

// the whole card, open: its fields in the clear, then its sealed text, as one yaml of its kind
export function oaSealedPlainRawBuild(kind, clearRaw, sealedText) {
	const clearCard = oaCardRead(kind, { raw: clearRaw });
	const sealedCard = oaCardRead(kind, { raw: sealedText });
	const card = {};
	for (const field of kind.fieldList) card[field.id] = field.isClear ? clearCard[field.id] : sealedCard[field.id];
	const isClearEntry = (entry) => Boolean(entry.fieldId) && Boolean(kind.fieldList.find((field) => field.id === entry.fieldId)?.isClear);
	// a key written in the clear by hand that is no field kept in the clear stands with the sealed ones:
	// it is sealed at the next write
	card.entryList = [...clearCard.entryList.filter(isClearEntry), ...clearCard.entryList.filter((entry) => !isClearEntry(entry)), ...sealedCard.entryList];
	return oaCardRawBuild(kind, card, { isTrimmed: false });
}

// the whole card split: { clearRaw, sealedText, derivedList: [[key, value]] }. kind: the kind it is edited
// as (the clear kind while it is locked: then sealedText is '' and nothing is derived)
export function oaSealedSplit(kind, plainRaw) {
	const read = oaCardRead(kind, { raw: plainRaw });
	const card = kind.sealPrepare ? kind.sealPrepare(read) : read;
	const fieldById = Object.fromEntries(kind.fieldList.map((field) => [field.id, field]));
	const isClearId = (id) => Boolean(fieldById[id]?.isClear);
	const emptyOf = (field) => (field.kind === 'status' ? [] : '');
	const clearCard = { ...card, entryList: card.entryList.filter((entry) => entry.fieldId && isClearId(entry.fieldId)) };
	const sealedCard = { ...card, entryList: card.entryList.filter((entry) => !entry.fieldId || !isClearId(entry.fieldId)) };
	for (const field of kind.fieldList) {
		if (field.isClear) sealedCard[field.id] = emptyOf(field);
		else clearCard[field.id] = emptyOf(field);
	}
	return {
		clearRaw: oaCardRawBuild(kind, clearCard),
		sealedText: oaCardRawBuild(kind, sealedCard),
		derivedList: kind.sealDerive ? kind.sealDerive(card) : [],
	};
}

// the yaml the document holds: the clear part, what is derived in the clear, then the seal (none: a card
// with no passphrase yet, nothing sealed). seal: a seal (oa-seal.js), or one as written that this page
// does not read (kept as it is)
const SEAL_KEY_ORDER = ['cipher', 'kdf', 'iteration', 'salt', 'iv', 'data'];
export function oaSealedStoredBuild(clearRaw, derivedList, seal) {
	const map = yamlMapOf(clearRaw);
	for (const key of [...map.keys()]) if (String(key) === OA_SEAL_KEY) map.delete(key);
	for (const [key, value] of derivedList ?? []) {
		if (value === undefined || value === null || value === '') map.delete(key);
		else map.set(key, String(value));
	}
	if (seal && typeof seal === 'object') {
		const keyList = [...SEAL_KEY_ORDER.filter((key) => key in seal), ...Object.keys(seal).filter((key) => !SEAL_KEY_ORDER.includes(key))];
		map.set(OA_SEAL_KEY, new Map(keyList.map((key) => [key, seal[key]])));
	}
	return map.size ? yamlStringify(map) : '';
}

// what stays derived in the clear when the clear part of a locked card changes
export function oaSealedDerivedLockedOf(kind, clearRaw, derived) {
	if (!kind.sealDeriveLocked) return Object.entries(derived ?? {});
	return kind.sealDeriveLocked(oaCardRead(oaSealedKindClearOf(kind), { raw: clearRaw }), derived ?? {});
}

// the yaml of a locked card with its clear part changed: what is derived and the seal kept
export function oaSealedStoredWithClear(kind, stored, clearRaw) {
	return oaSealedStoredBuild(clearRaw, oaSealedDerivedLockedOf(kind, clearRaw, stored.derived), stored.sealValue);
}

// what a sealed card offers whoever edits its data value by value without drawing it (expose.dataFields:
// the edit card of a card of a card diagram): its fields in the clear alone (its title, its type, its
// site). What is sealed is edited on the card, open; the seal is kept as it is
export function oaSealedDataFieldsOf(kind) {
	const kindClear = oaSealedKindClearOf(kind);
	const inner = oaCardDataFieldsOf(kindClear);
	const clearOf = (data) => ({ raw: oaSealedStoredRead(kind, data?.raw).clearRaw });
	// a change of the clear part, written back around the seal
	const wrap = (rawWith) => (data, ...argList) => {
		const stored = oaSealedStoredRead(kind, data?.raw);
		const clearRaw = rawWith({ raw: stored.clearRaw }, ...argList);
		return clearRaw === null || clearRaw === undefined ? null : oaSealedStoredWithClear(kind, stored, clearRaw);
	};
	return {
		fieldList: inner.fieldList,
		valueListGet: (data) => inner.valueListGet(clearOf(data)),
		rawWithValue: wrap(inner.rawWithValue),
		entries: {
			...inner.entries,
			label: 'Entries in the clear',
			listGet: (data) => inner.entries.listGet(clearOf(data)),
			rawWithValue: wrap(inner.entries.rawWithValue),
			rawWithMove: wrap(inner.entries.rawWithMove),
			rawWithRemove: wrap(inner.entries.rawWithRemove),
			rawWithAdd: () => null,
			rawWithRename: () => null,
			keyReason: () => 'An entry of its own is sealed: add it on the card, open.',
		},
	};
}
