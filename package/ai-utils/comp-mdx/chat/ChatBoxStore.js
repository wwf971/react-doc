import { makeAutoObservable, observable, runInAction } from 'mobx';
import { ATTACH_KIND_FILE, assetRead, attachCheck } from './chat-asset.js';
import { ASSET_PLACE_LINE, THING_TYPE_ASSET, THING_TYPE_REFERENCE, assetIsInText, assetShownListGet, handBuild, tokenBodyBuild } from './chat-box-part.js';
import { aiWord as w } from '../word/ai-word.js';

// The state of one chat box (MobX): the message being written, before it is sent.
//
//   text            what is typed: a cell text (words and tokens {{body}})
//   textVersion     raised when the text is set by code (the box emptied, textPut): the typing surface is
//                   written again then, and only then
//   thingByBody     the things referred to, by the body of their token (chat-box-part.js). kept until the
//                   box is emptied: a token deleted and typed again names the same thing
//   assetList       EVERY asset of the message, in the order it was put in: with the message (no body), or
//                   in its text (body: its token). one whose token was deleted is kept, and is no part of
//                   the message while its token stands nowhere (Undo brings the token back)
//   assetShownList  the assets of the message now: the row over the text draws them
//   notice          why something was last refused (an asset, a command), '' when nothing was
//   isReading       an asset of the message is still being read: the message is not sent yet
//
//   assetTake(file, place, { note? })   an asset put in: place 'line' (in the text: the box writes its
//                              token where the caret is) or 'over' (with the message). note: what the host
//                              says of it to the model (see the method). answers at once, and reads the
//                              file after: { code, message, data: { place, body?, id } }
//   assetRemove(id)            out of the message: its tokens go from the text (onTokenRemove)
//   assetOutOfText(id)         kept with the message, its tokens gone from the text
//   assetIntoText(id)          the body its token is written with: the box writes it where the caret is
//   referenceAdd(reference)    a thing chosen in the completion: the body its token is written with
//   referenceItemListGet(text) the items the completion lists for a text typed
//   handGet(cell)              what the box hands when its message is sent (handBuild)
//   clear()                    the box emptied
//
// what the host gave the box (the sources, the commands, the limits of an asset) is set at every
// render of the box (optionSet), so a completion and a paste read what holds now. The tokens of
// the text are taken out by the box that draws it: onTokenRemove(body) (the typing surface is its).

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
	assetList = [];
	notice = '';
	// what a source answered for a text typed, by source and text: kept while the message is written
	searchResultByKey = observable.map({}, { deep: false });

	constructor() {
		this.option = {};
		this.sourceList = [];
		this.commandList = [];
		this.searchAskedSet = new Set();
		// told when the tokens of an asset are to go from the text (it was refused, removed, put out of
		// the text): the box takes them out of its typing surface
		this.onTokenRemove = null;
		makeAutoObservable(this, {
			thingByBody: false, searchResultByKey: false, assetList: observable.ref,
			option: false, sourceList: false, commandList: false, searchAskedSet: false, onTokenRemove: false,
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

	// what a token of the box names: a thing referred to, or an asset in the text
	thingGet(body) {
		const reference = this.thingByBody.get(body);
		if (reference) return reference;
		const asset = body ? this.assetList.find((one) => one.body === body) : undefined;
		return asset ? { type: THING_TYPE_ASSET, asset } : undefined;
	}

	// a body no thing of the box has, and no token typed by hand either
	bodyMake(name) {
		return tokenBodyBuild(name, (body) => this.thingByBody.has(body) || this.assetList.some((asset) => asset.body === body) || this.text.includes(`{{${body}}}`));
	}

	get assetShownList() {
		return assetShownListGet(this.assetList, this.text);
	}

	assetGet(id) {
		return this.assetList.find((asset) => asset.id === id);
	}

	// the asset is in the text now (its token stands there)
	assetInTextIs(id) {
		return assetIsInText(this.assetGet(id), this.text);
	}

	get isReading() {
		return this.assetShownList.some((asset) => asset.state === 'reading');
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

	// option.note: what the host says of the asset to the model, with it (a picture it made of what
	// the person looks at: of what, which part). said in front of the asset, never drawn in the box
	assetTake(file, placeInput, option = {}) {
		const note = typeof option?.note === 'string' ? option.note.trim() : '';
		const info = { name: String(file?.name ?? '') || 'file', mime: String(file?.type ?? ''), size: Number(file?.size) || 0, ...(note ? { note } : {}) };
		const check = attachCheck(info, this.option);
		if (check.code !== 0) {
			this.notice = check.message;
			return check;
		}
		// what no part of a message carries (a file that is neither a picture nor a text) has no
		// place in the text
		const place = placeInput === ASSET_PLACE_LINE && check.data.kind !== ATTACH_KIND_FILE ? ASSET_PLACE_LINE : 'over';
		const body = place === ASSET_PLACE_LINE ? this.bodyMake(info.name) : '';
		const asset = { id: idMake(), kind: check.data.kind, ...info, state: 'reading', body };
		this.assetList = [...this.assetList, asset];
		this.notice = '';
		void assetRead(file, this.option).then((result) => runInAction(() => this.assetReadApply(asset.id, result)));
		return { code: 0, message: '', data: { place, body, id: asset.id } };
	}

	assetReadApply(id, result) {
		const asset = this.assetGet(id);
		if (!asset) return;
		if (result.code === 0) {
			this.assetList = this.assetList.map((one) => (one.id === id ? { ...one, ...result.data, state: 'ready' } : one));
			return;
		}
		this.assetList = this.assetList.filter((one) => one.id !== id);
		this.notice = result.message;
		if (asset.body) this.onTokenRemove?.(asset.body);
	}

	// out of the message: from the row, and its tokens from the text
	assetRemove(id) {
		const asset = this.assetGet(id);
		if (!asset) return;
		this.assetList = this.assetList.filter((one) => one.id !== id);
		if (asset.body) this.onTokenRemove?.(asset.body);
	}

	// kept with the message, no longer in its text
	assetOutOfText(id) {
		const asset = this.assetGet(id);
		if (!asset?.body) return;
		const body = asset.body;
		this.assetList = this.assetList.map((one) => (one.id === id ? { ...one, body: '' } : one));
		this.onTokenRemove?.(body);
	}

	// into the text: the body its token is written with ('' for an asset no text carries: a file that
	// is neither a picture nor a text). the box writes the token where the caret is
	assetIntoText(id) {
		const asset = this.assetGet(id);
		if (!asset || asset.kind === ATTACH_KIND_FILE) return '';
		if (asset.body) return asset.body;
		const body = this.bodyMake(asset.name);
		this.assetList = this.assetList.map((one) => (one.id === id ? { ...one, body } : one));
		return body;
	}

	// ---------- the message ----------

	// what the box hands: cell is the cell of its typing surface, which reads the tokens of the text
	handGet(cell) {
		return handBuild({
			partList: cell.tokenParse(this.text),
			thingGet: (body) => this.thingGet(body),
			tokenTextGet: (part) => part.kind.textGet?.(part, cell),
			assetList: this.assetList,
		});
	}

	clear() {
		this.text = '';
		this.textVersion += 1;
		this.thingByBody.clear();
		this.assetList = [];
		this.notice = '';
		this.searchResultByKey.clear();
		this.searchAskedSet.clear();
	}
}
