import { ROLE_ASSISTANT, ROLE_TOOL, contentTextGet, toolArgumentsRead } from '../agent/agent-message.js';

// What a model registered in a conversation, to use again by its name later in it
// (../../doc/README.md#things-registered-in-a-conversation). Pure: read from the log of the
// conversation, never kept apart from it.
//
// A REGISTRATION IS A CALL OF A TOOL IN THE LOG THAT ITS ANSWER TOOK. A kind of thing (a component
// is the first) has a tool that registers one; the tool checks what it is given and, taking it,
// answers with a mark (registryAnswerBuild: { registered: { kind, name } }). What is registered is
// what the call was asked with. So the registry is wherever the log is: kept by whoever keeps the
// conversation, gone with it, a branch having what was registered before the place it goes on from,
// a reader of a shared conversation reading the same. A call the tool refused (it answered an
// error), one the person declined, one never answered, registers nothing.
//
// ORDER. A name registered again stands for the new thing from that place on. What uses the
// registry (a drawing) reads it as it was at its own place in the log (registryAtCall): what is
// registered later changes nothing drawn before.
//
//   a kind        { kind, registerToolName, entryRead(args) -> { name, … } | null, lineGet?(item) }
//                 entryRead: what a call registers, from its arguments (null: nothing that reads);
//                 lineGet: the thing in one line, as the model is reminded of it (registryContextTextBuild)
//   registryRead(entryList, { kindList, endIndex? })   the registry at the end of the log, or before
//                 the entry at endIndex -> { registrationList, itemList }
//                   registrationList   every registration taken, in the order of the log:
//                                      { kind, name, value, args, callId, entryId, index }
//                   itemList           what each name stands for now (its last registration), in the
//                                      order the names were first registered
//   registryItemGet(registry, kind, name)      the item, or null
//   registryPlaceOf(entryList, callId)         the place of a call: the index of its answer (else
//                                              the end of the log)
//   registryAtCall(entryList, callId, option)  the registry a call reads: before its answer
//   registryContextTextBuild(registry, { kindList })   one line for the model: what is registered
//   registryAnswerBuild({ kind, name }, more)  what a register tool answers when it takes a thing

export const REGISTRY_MARK = 'registered';

export function registryAnswerBuild({ kind, name }, more = {}) {
	return { [REGISTRY_MARK]: { kind: String(kind), name: String(name) }, ...more };
}

// the mark of a tool answer, or null
export function registryMarkRead(content) {
	const text = contentTextGet(content);
	if (!text || text[0] !== '{') return null;
	try {
		const value = JSON.parse(text);
		const mark = value && typeof value === 'object' ? value[REGISTRY_MARK] : null;
		if (!mark || typeof mark.kind !== 'string' || typeof mark.name !== 'string' || !mark.kind || !mark.name) return null;
		return { kind: mark.kind, name: mark.name };
	} catch {
		return null;
	}
}

function kindMapBuild(kindList) {
	return new Map((kindList ?? []).filter((one) => one?.kind).map((one) => [one.kind, one]));
}

const keyOf = (kind, name) => `${kind}\u0000${name}`;

export function registryRead(entryList, { kindList = [], endIndex } = {}) {
	const list = Array.isArray(entryList) ? entryList : [];
	const end = Number.isInteger(endIndex) ? Math.max(0, Math.min(endIndex, list.length)) : list.length;
	const kindByName = kindMapBuild(kindList);
	const callById = new Map();
	const registrationList = [];
	for (let index = 0; index < end; index += 1) {
		const entry = list[index];
		const message = entry?.message;
		if (message?.role === ROLE_ASSISTANT) {
			for (const call of message.tool_calls ?? []) if (call?.id) callById.set(call.id, call);
			continue;
		}
		if (message?.role !== ROLE_TOOL) continue;
		// an answer that failed, or a call the person declined, took nothing
		if (entry.meta?.isError || entry.meta?.isDeclined) continue;
		const mark = registryMarkRead(message.content);
		if (!mark) continue;
		const call = callById.get(message.tool_call_id);
		const kind = kindByName.get(mark.kind);
		// only the tool of the kind registers it: another tool answering the same words registers nothing
		if (!call || !kind || call.function?.name !== kind.registerToolName) continue;
		const read = toolArgumentsRead(call.function?.arguments);
		if (read.code !== 0) continue;
		let value = null;
		try {
			value = kind.entryRead(read.data);
		} catch {
			value = null;
		}
		if (!value || value.name !== mark.name) continue;
		registrationList.push({ kind: mark.kind, name: mark.name, value, args: read.data, callId: call.id, entryId: entry.id ?? '', index });
	}
	const itemByKey = new Map();
	for (const registration of registrationList) itemByKey.set(keyOf(registration.kind, registration.name), registration);
	// in the order the names were first registered; each the last thing registered under it
	const orderList = [];
	const seen = new Set();
	for (const registration of registrationList) {
		const key = keyOf(registration.kind, registration.name);
		if (seen.has(key)) continue;
		seen.add(key);
		orderList.push(itemByKey.get(key));
	}
	return { registrationList, itemList: orderList };
}

export function registryItemGet(registry, kind, name) {
	return (registry?.itemList ?? []).find((item) => item.kind === kind && item.name === name) ?? null;
}

export function registryPlaceOf(entryList, callId) {
	const list = Array.isArray(entryList) ? entryList : [];
	const index = list.findIndex((entry) => entry?.message?.role === ROLE_TOOL && entry.message.tool_call_id === callId);
	return index >= 0 ? index : list.length;
}

export function registryAtCall(entryList, callId, option = {}) {
	return registryRead(entryList, { ...option, endIndex: registryPlaceOf(entryList, callId) });
}

// the most things named in the line; the rest are counted
const CONTEXT_ITEM_MAX = 40;
const CONTEXT_LINE_LENGTH_MAX = 200;

export function registryContextTextBuild(registry, { kindList = [] } = {}) {
	const itemList = registry?.itemList ?? [];
	if (itemList.length === 0) return '';
	const kindByName = kindMapBuild(kindList);
	const lineList = itemList.slice(0, CONTEXT_ITEM_MAX).map((item) => {
		const kind = kindByName.get(item.kind);
		let line = '';
		try {
			line = typeof kind?.lineGet === 'function' ? String(kind.lineGet(item) ?? '') : '';
		} catch {
			line = '';
		}
		const text = line || `${item.kind} ${item.name}`;
		return `- ${text.length > CONTEXT_LINE_LENGTH_MAX ? `${text.slice(0, CONTEXT_LINE_LENGTH_MAX - 1)}…` : text}`;
	});
	const restCount = itemList.length - lineList.length;
	return [
		'Registered in this conversation (use them by name; registryList gives the code of one):',
		...lineList,
		...(restCount > 0 ? [`- and ${restCount} more (registryList lists them)`] : []),
	].join('\n');
}
