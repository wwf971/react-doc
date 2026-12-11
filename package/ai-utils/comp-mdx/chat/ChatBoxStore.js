import { makeAutoObservable, observable, runInAction } from 'mobx';
import { ATTACH_KIND_FILE, assetRead, attachCheck } from './chat-asset.js';
import { THING_TYPE_ASSET, THING_TYPE_REFERENCE, handBuild, tokenBodyBuild } from './chat-box-part.js';
import { aiWord as w } from '../word/ai-word.js';

// The state of one chat box (MobX): the message being written, before it is sent.
//
//   text            what is typed: a cell text (words and tokens {{body}})
//   textVersion     raised when the text is set by code (the box emptied, textPut): the typing surface is
//                   written again then, and only then
//   thingByBody     what the tokens of the box's own kind name, by their body (chat-box-part.js):
//                   the things referred to, and the assets standing in the line. kept until the
//                   box is emptied: a token deleted and typed again names the same thing
//   attachList      the assets standing over the box
//   notice          why something was last refused (an asset, a command), '' when nothing was
//   isReading       an asset is still being read: the message is not sent yet
//
//   assetTake(file, place)     an asset put in: place 'line' (pasted: a token names it) or 'over'
//                              (dropped, chosen: a chip over the text). answers at once, and reads
//                              the file after: { code, message, data: { place, body?, id } }
//   referenceAdd(reference)    a thing chosen in the completion: the body its token is written with
//   referenceItemListGet(text) the items the completion lists for a text typed
//   handGet(cell)              what the box hands when its message is sent (handBuild)
//   clear()                    the box emptied
//
// what the host gave the box (the sources, the commands, the limits of an asset) is set at every
// render of the box (optionSet), so a completion and a paste read what holds now.

let idCount = 0;
function idMake() {
	idCount += 1;
	return `a${Date.now().toString(36)}${idCount.toString(36)}`;
}

// the items of a source as the completion lists them: what has an id, each once
function itemListRead(listInput) {
	const itemList = [];
	const idSet = new Set();
	for (const item of Array.isArray(listInput) ? listInput : []) {
		const id = String(item?.id ?? '');
		if (id === '' || idSet.has(id)) continue;
		idSet.add(id);
		itemList.push({ id, label: String(item.label ?? id), detail: String(item.detail ?? '') });
	}
	return itemList;
}

export class ChatBoxStore {
	text = '';
	textVersion = 0;
	thingByBody = observable.map({}, { deep: false });
	attachList = [];
	notice = '';
	// what a source answered for a text typed, by source and text: kept while the message is written
	searchResultByKey = observable.map({}, { deep: false });

	constructor() {
		this.option = {};
		this.sourceList = [];
		this.commandList = [];
		this.searchAskedSet = new Set();
		// told when an asset of the line was refused after its token was written: the box takes the token out
		this.onAssetRefuse = null;
		makeAutoObservable(this, {
			thingByBody: false, searchResultByKey: false, attachList: observable.ref,
			option: false, sourceList: false, commandList: false, searchAskedSet: false, onAssetRefuse: false,
		}, { autoBind: true });
	}

	optionSet({ sourceList, commandList, option }) {
		this.sourceList = sourceList;
		this.commandList = commandList;
		this.option = option;
	}

	textSet(text) {
		this.text = String(text ?? '');
	}

	// the text set by code, in place of what was typed (a branch that says a message again otherwise):
	// the typing surface takes it
	textPut(text) {
		this.text = String(text ?? '');
		this.textVersion += 1;
	}

	noticeSet(notice) {
		this.notice = String(notice ?? '');
	}

	thingGet(body) {
		return this.thingByBody.get(body);
	}

	// a body no thing of the box has, and no token typed by hand either
	bodyMake(name) {
		return tokenBodyBuild(name, (body) => this.thingByBody.has(body) || this.text.includes(`{{${body}}}`));
	}

	get isReading() {
		if (this.attachList.some((asset) => asset.state === 'reading')) return true;
		for (const thing of this.thingByBody.values()) {
			if (thing.type === THING_TYPE_ASSET && thing.asset.state === 'reading') return true;
		}
		return false;
	}

	// ---------- things referred to ----------

	// the body a thing referred to is written with: the one it has when it is referred to again
	referenceAdd({ kind, id, label, detail = '' }) {
		for (const [body, thing] of this.thingByBody) {
			if (thing.type === THING_TYPE_REFERENCE && thing.kind === kind && thing.id === id) return body;
		}
		const body = this.bodyMake(label || id);
		this.thingByBody.set(body, { type: THING_TYPE_REFERENCE, kind: String(kind ?? ''), id: String(id ?? ''), label: String(label || id), detail: String(detail ?? '') });
		return body;
	}

	// what one source answers for a text: { itemList, isPending, message }. asked once for each text,
	// the answer kept; read inside the menu of the completion (observed), so the list follows an
	// answer that arrives later
	referenceSearch(source, queryText) {
		const key = `${source.kind}\n${queryText}`;
		const kept = this.searchResultByKey.get(key);
		if (kept) return kept;
		if (this.searchAskedSet.has(key)) return { itemList: [], isPending: true, message: '' };
		this.searchAskedSet.add(key);
		const keep = (result) => runInAction(() => this.searchResultByKey.set(key, result));
		let answer;
		try {
			answer = source.search(queryText);
		} catch (error) {
			answer = Promise.reject(error);
		}
		if (Array.isArray(answer)) {
			// answered at once: listed now, and kept once this reading is over (nothing observed is
			// written while it is read)
			const result = { itemList: itemListRead(answer), isPending: false, message: '' };
			queueMicrotask(() => keep(result));
			return result;
		}
		Promise.resolve(answer).then(
			(list) => keep({ itemList: itemListRead(list), isPending: false, message: '' }),
			(error) => keep({ itemList: [], isPending: false, message: String(error?.message ?? error) }),
		);
		return { itemList: [], isPending: true, message: '' };
	}

	// the items of the completion for a text typed: what every source answers, in the order of the
	// sources. an item saying something of a source (it is still asked, it failed) is a note:
	// chosen to no effect
	referenceItemListGet(queryInput) {
		const queryText = String(queryInput ?? '').trim();
		const isSourceNamed = this.sourceList.length > 1;
		const itemList = [];
		for (const source of this.sourceList) {
			const result = this.referenceSearch(source, queryText);
			const sourceLabel = source.label || source.kind;
			if (result.isPending) itemList.push({ id: `note:${source.kind}`, label: w('{source}: searching…', { source: sourceLabel }), isNote: true });
			else if (result.message) itemList.push({ id: `note:${source.kind}`, label: `${sourceLabel}: ${result.message}`, isNote: true });
			for (const item of result.itemList) {
				itemList.push({
					id: `${source.kind}:${item.id}`,
					label: item.label,
					detail: [isSourceNamed ? sourceLabel : '', item.detail].filter(Boolean).join(' · '),
					reference: { kind: source.kind, id: item.id, label: item.label, detail: item.detail },
				});
			}
		}
		return itemList;
	}

	// ---------- commands ----------

	// a command of the host run by its name, after the slash text that named it is gone. what it
	// refuses, or throws, is said in the box
	commandRun(name) {
		const command = this.commandList.find((one) => one.name === name);
		if (!command) return;
		const said = (result) => {
			if (result && typeof result === 'object' && typeof result.code === 'number' && result.code !== 0) this.noticeSet(result.message || w('/{name} was refused', { name }));
		};
		queueMicrotask(() => {
			try {
				Promise.resolve(command.run?.()).then(said, (error) => this.noticeSet(String(error?.message ?? error)));
			} catch (error) {
				this.noticeSet(String(error?.message ?? error));
			}
		});
	}

	// ---------- assets ----------

	assetTake(file, placeInput) {
		const info = { name: String(file?.name ?? '') || 'file', mime: String(file?.type ?? ''), size: Number(file?.size) || 0 };
		const check = attachCheck(info, this.option);
		if (check.code !== 0) {
			this.notice = check.message;
			return check;
		}
		// what no part of a message carries (a file that is neither a picture nor a text) has no
		// place in the line
		const place = placeInput === 'line' && check.data.kind !== ATTACH_KIND_FILE ? 'line' : 'over';
		const asset = { id: idMake(), kind: check.data.kind, ...info, state: 'reading' };
		const body = place === 'line' ? this.bodyMake(info.name) : '';
		if (place === 'line') this.thingByBody.set(body, { type: THING_TYPE_ASSET, asset });
		else this.attachList = [...this.attachList, asset];
		this.notice = '';
		void assetRead(file, this.option).then((result) => runInAction(() => this.assetReadApply(place, body, asset.id, result)));
		return { code: 0, message: '', data: { place, body, id: asset.id } };
	}

	assetReadApply(place, body, id, result) {
		if (place === 'line') {
			const thing = this.thingByBody.get(body);
			if (thing?.type !== THING_TYPE_ASSET || thing.asset.id !== id) return;
			if (result.code === 0) {
				this.thingByBody.set(body, { type: THING_TYPE_ASSET, asset: { ...thing.asset, ...result.data, state: 'ready' } });
				return;
			}
			this.thingByBody.delete(body);
			this.notice = result.message;
			this.onAssetRefuse?.(body);
			return;
		}
		if (!this.attachList.some((asset) => asset.id === id)) return;
		if (result.code === 0) this.attachList = this.attachList.map((asset) => (asset.id === id ? { ...asset, ...result.data, state: 'ready' } : asset));
		else {
			this.attachList = this.attachList.filter((asset) => asset.id !== id);
			this.notice = result.message;
		}
	}

	attachRemove(id) {
		this.attachList = this.attachList.filter((asset) => asset.id !== id);
	}

	// ---------- the message ----------

	// what the box hands: cell is the cell of its typing surface, which reads the tokens of the text
	handGet(cell) {
		return handBuild({
			partList: cell.tokenParse(this.text),
			thingGet: (body) => this.thingByBody.get(body),
			tokenTextGet: (part) => part.kind.textGet?.(part, cell),
			attachList: this.attachList,
		});
	}

	clear() {
		this.text = '';
		this.textVersion += 1;
		this.thingByBody.clear();
		this.attachList = [];
		this.notice = '';
		this.searchResultByKey.clear();
		this.searchAskedSet.clear();
	}
}
