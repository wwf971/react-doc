import { makeAutoObservable } from 'mobx';
import { aiWord as w } from '../word/ai-word.js';

// Which things an assistant asks the person about before it does them (../../doc/README.md#asking-first):
// a policy of the page, as modes the person switches and rules the host enforces, never a rule
// written into a tool.
//
// A host sorts what its tools do into KINDS (a map deleted, a map made, a map changed), and says of
// each whether it is asked about by default, and whether that is ENFORCED: asked about always, the
// person cannot switch it off (what cannot be taken back). A tool then asks the store when a call
// arrives (isAsked(kind)) and answers the loop what the person is asked (confirmGet of a tool,
// ../agent/agent-loop.js): the loop does the asking and the waiting.
//
//   new AgentConfirmStore({ kindList, storageKey?, storage? })
//     kindList     [{ id, label, title?, isAsked?, isEnforced? }]
//                    label        what is asked about, as the menu lists it ('Deleting a map')
//                    isAsked      asked about unless the person switched it off (false when absent)
//                    isEnforced   asked about always: the person cannot switch it off
//     storageKey   what the person's choices are kept under in the browser ('' : for the visit)
//
//   isAsked(kindId)          whether a thing of that kind is asked about now (an unknown kind: yes)
//   askSet(kindId, isAsked)  the person's choice; refused for a kind that is enforced
//   kindViewList             [{ id, label, title, isAsked, isEnforced }]: what a control draws
//   askedCount               how many kinds are asked about now

function storageDefaultGet() {
	try {
		return typeof globalThis.localStorage?.getItem === 'function' ? globalThis.localStorage : undefined;
	} catch {
		return undefined;
	}
}

export class AgentConfirmStore {
	// the person's choices, by kind: only what differs from nothing chosen
	chosenById = {};

	constructor({ kindList = [], storageKey = '', storage } = {}) {
		this.kindList = kindList.filter((kind) => kind && kind.id).map((kind) => ({
			id: String(kind.id), label: String(kind.label ?? kind.id), title: String(kind.title ?? ''), isAsked: kind.isAsked === true || kind.isEnforced === true, isEnforced: kind.isEnforced === true,
		}));
		this.storageKey = storageKey;
		this.storage = storage ?? storageDefaultGet();
		try {
			const kept = JSON.parse((storageKey ? this.storage?.getItem(storageKey) : '') || '{}');
			if (kept && typeof kept === 'object') {
				for (const kind of this.kindList) {
					if (typeof kept[kind.id] === 'boolean') this.chosenById[kind.id] = kept[kind.id];
				}
			}
		} catch {
			// what does not read is nothing chosen
		}
		makeAutoObservable(this, { kindList: false, storageKey: false, storage: false }, { autoBind: true });
	}

	kindGet(kindId) {
		return this.kindList.find((kind) => kind.id === kindId) ?? null;
	}

	isAsked(kindId) {
		const kind = this.kindGet(kindId);
		// a kind nobody declared is asked about: the safe side
		if (!kind || kind.isEnforced) return true;
		return typeof this.chosenById[kindId] === 'boolean' ? this.chosenById[kindId] : kind.isAsked;
	}

	askSet(kindId, isAsked) {
		const kind = this.kindGet(kindId);
		if (!kind) return { code: -3, message: `there is no kind ${kindId}` };
		if (kind.isEnforced) return { code: -4, message: w('{kind} is always asked about here', { kind: kind.label }) };
		this.chosenById[kindId] = isAsked === true;
		if (this.storageKey) {
			try {
				this.storage?.setItem(this.storageKey, JSON.stringify(this.chosenById));
			} catch {
				// a browser that keeps nothing: the choice lasts for the visit
			}
		}
		return { code: 0 };
	}

	get kindViewList() {
		return this.kindList.map((kind) => ({ ...kind, isAsked: this.isAsked(kind.id) }));
	}

	get askedCount() {
		return this.kindViewList.filter((kind) => kind.isAsked).length;
	}
}
