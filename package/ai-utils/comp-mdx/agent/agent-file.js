import { makeAutoObservable, observable, runInAction } from 'mobx';
import { aiWord as w } from '../word/ai-word.js';

// The files of a log: a picture or a file a person put into a message, kept as a FILE by whoever
// keeps the log and named by the message, never carried in it as its bytes
// (../../doc/README.md#files-of-a-log). No React.
//
//   the store of the log may keep files:
//     logStore.fileKeep(file)        file { name, mime, size, url? (a data address), blob?, bytes? }
//                                    -> { code, message, data: { url } }: the name the message gives it
//     logStore.fileUrlGet(urlList)   -> { code, message, data: { byUrl: { [url]: { url, validMs? } } } }:
//                                    where a page shows (or saves) each from; one the keeper holds no
//                                    more is left out. validMs: how long that address is valid (0: always)
//   a store that keeps none leaves a picture in its message as a data address, as it came
//
//   fileUrlIsShown(url)           a url a page shows as it is (data:, blob:, http(s):): a name of a
//                                 file is any other
//   fileOfAttach(attach)          what is handed to fileKeep of an asset of the chat box
//   messageFileKeep(input, fileKeep)
//                                 what a person sends, with each picture and file kept, and named by
//                                 what fileKeep answered -> { input, failList: [{ name, message }] }
//   contentFileKeep(content, fileKeep)
//                                 the content of a message (what a tool answered), each picture it
//                                 carries as its bytes kept and named by what fileKeep answered
//   fileBytesGet(file)            the bytes of a file handed as bytes, a Blob or a data address
//   bytesSha256HexGet(bytes)      the SHA-256 of bytes, in hex: what a keeper may name a file by
//   new FileUrlStore(urlListResolve)
//                                 where the files a list draws are shown from, asked for once and
//                                 kept while valid: get(url) -> the address ('' while it is asked for,
//                                 null when the keeper holds it no more)

const SHOWN_PATTERN = /^(data|blob|https?):/i;
// an address answered valid for a while is asked for again this long before it ends
const VALID_MARGIN_MS = 60 * 1000;
// an asking that failed is asked again when the file is read after this
const FAIL_WAIT_MS = 10 * 1000;

export function fileUrlIsShown(url) {
	return SHOWN_PATTERN.test(String(url ?? ''));
}

export async function fileBytesGet({ bytes, blob, url } = {}) {
	if (bytes instanceof Uint8Array) return bytes;
	if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
	if (blob && typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
	if (typeof url === 'string' && url.startsWith('data:')) return new Uint8Array(await (await fetch(url)).arrayBuffer());
	return null;
}

export async function bytesSha256HexGet(bytes) {
	const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// an image part as the model reads it: its kind and its address, nothing the box kept beside them
function imagePartClean(part, url) {
	return { type: 'image_url', image_url: { ...part.image_url, url } };
}

// an asset of the chat box (chat-asset.js), as fileKeep is handed it
export function fileOfAttach(attach = {}) {
	return {
		name: String(attach.name ?? '') || 'file', mime: String(attach.mime ?? ''), size: Number(attach.size) || 0,
		...(typeof attach.url === 'string' && attach.url.startsWith('data:') ? { url: attach.url } : {}),
		...(attach.blob ? { blob: attach.blob } : {}),
	};
}

async function keepOne(file, fileKeep) {
	try {
		const kept = await fileKeep(file);
		if (kept?.code === 0 && typeof kept.data?.url === 'string' && kept.data.url) return { url: kept.data.url };
		return { message: kept?.message || w('it was not kept') };
	} catch (error) {
		return { message: String(error?.message ?? error) };
	}
}

// what a person sends (AgentSession.send's input), its pictures and files kept: a picture of the
// text and one with the message named by what fileKeep answered; a file with the message (a text, any
// other) kept as well, so it is read again later. ONE ASSET IS KEPT ONCE: a picture of the text is
// named by its part and by the list of every asset (assetList), both by its id. One that was not kept
// stays as it came: a picture as its data address, a file as its name; failList says which, and why
export async function messageFileKeep(input, fileKeep) {
	if (typeof fileKeep !== 'function' || !input || typeof input !== 'object') return { input, failList: [] };
	const failList = [];
	const keptById = new Map();
	const keep = async (id, file, nameSaid) => {
		if (id && keptById.has(id)) return keptById.get(id);
		const kept = await keepOne(file, fileKeep);
		if (!kept.url) failList.push({ name: nameSaid, message: kept.message });
		if (id) keptById.set(id, kept);
		return kept;
	};
	const isKeepable = (attach) => (typeof attach?.url === 'string' && attach.url.startsWith('data:')) || Boolean(attach?.blob);
	const partList = [];
	for (const part of Array.isArray(input.partList) ? input.partList : []) {
		const url = part?.type === 'image_url' ? part.image_url?.url : '';
		if (typeof url !== 'string' || !url.startsWith('data:')) {
			partList.push(part?.type === 'image_url' ? imagePartClean(part, url) : part);
			continue;
		}
		// the box names a picture of the text beside its part (id, name); the model reads its part alone
		const mime = url.slice('data:'.length, url.indexOf(';'));
		const kept = await keep(part.id, { name: part.name || 'picture', mime, size: 0, url }, part.name || w('a picture'));
		partList.push(imagePartClean(part, kept.url || url));
	}
	// an asset as a list names it: kept, its file itself (blob) never carried further
	const listKeep = async (list) => {
		const result = [];
		for (const attach of list) {
			if (!isKeepable(attach)) {
				result.push(attach);
				continue;
			}
			const kept = await keep(attach.id, fileOfAttach(attach), attach.name || w('a file'));
			const { blob: _blob, ...rest } = attach;
			result.push(kept.url ? { ...rest, url: kept.url } : attach);
		}
		return result;
	};
	const attachList = await listKeep(Array.isArray(input.attachList) ? input.attachList : []);
	const assetList = await listKeep(Array.isArray(input.assetList) ? input.assetList : []);
	return {
		input: {
			...input,
			...(Array.isArray(input.partList) ? { partList } : {}),
			...(Array.isArray(input.attachList) ? { attachList } : {}),
			...(Array.isArray(input.assetList) ? { assetList } : {}),
		},
		failList,
	};
}

// The content of a message with its pictures kept: an image_url part carried as its bytes (a data
// address: a screenshot a tool answered) is handed to fileKeep and named by what it answered. One
// that was not kept stays as it came; words alone are handed back as they are
export async function contentFileKeep(content, fileKeep) {
	if (typeof fileKeep !== 'function' || !Array.isArray(content)) return content;
	const partList = [];
	for (const part of content) {
		const url = part?.type === 'image_url' ? part.image_url?.url : '';
		if (typeof url !== 'string' || !url.startsWith('data:')) {
			partList.push(part);
			continue;
		}
		const mime = url.slice('data:'.length, url.indexOf(';'));
		const kept = await keepOne({ name: part.name || 'picture', mime, size: 0, url }, fileKeep);
		partList.push(kept.url ? { ...part, image_url: { ...part.image_url, url: kept.url } } : part);
	}
	return partList;
}

// where the files a list draws are shown from. urlListResolve(urlList) -> { code, data: { byUrl } }
// (fileUrlGet of a store of a log, or the room of a link); absent: a name is shown as nothing
export class FileUrlStore {
	byUrl = observable.map({}, { deep: false });

	constructor(urlListResolve) {
		this.urlListResolve = urlListResolve;
		// the urls asked for and not answered yet; those waiting for the next asking
		this.askingSet = new Set();
		this.waitList = [];
		// get is handed on alone (as the fileUrl of what draws as a session: a room of a link): bound here,
		// since what is no action is not bound by MobX
		this.get = this.get.bind(this);
		// get is READ WHILE SOMETHING IS DRAWN, and what draws it is drawn again when the address
		// arrives: it must not be an action (what an action reads is followed by nobody)
		makeAutoObservable(this, { urlListResolve: false, askingSet: false, waitList: false, get: false }, { autoBind: true });
	}

	// the address a url is shown from: the url itself where a page shows it as it is; '' while it is
	// asked for; null when nobody holds it any more. read in a render: the asking starts after it
	get(url) {
		if (!url || fileUrlIsShown(url)) return url || null;
		const held = this.byUrl.get(url);
		const isStale = held && held.validUntil && held.validUntil - VALID_MARGIN_MS < Date.now();
		if (held && !isStale) return held.url;
		if (typeof this.urlListResolve !== 'function') return null;
		if (!this.askingSet.has(url)) {
			this.askingSet.add(url);
			this.waitList.push(url);
			// every url read in one render asked at once, after the render
			if (this.waitList.length === 1) setTimeout(() => void this.askRun(), 0);
		}
		return held?.url ?? '';
	}

	async askRun() {
		const urlList = this.waitList.splice(0);
		if (!urlList.length) return;
		let result;
		try {
			result = await this.urlListResolve(urlList);
		} catch (error) {
			result = { code: -9, message: String(error?.message ?? error) };
		}
		const now = Date.now();
		runInAction(() => {
			for (const url of urlList) {
				this.askingSet.delete(url);
				const one = result?.code === 0 ? result.data?.byUrl?.[url] : undefined;
				// an asking that failed is shown as nothing, and asked again when it is read a while later;
				// one the keeper holds no more is nothing for good
				if (result?.code !== 0) this.byUrl.set(url, { url: null, validUntil: now + VALID_MARGIN_MS + FAIL_WAIT_MS });
				else this.byUrl.set(url, one?.url ? { url: one.url, validUntil: Number(one.validMs) > 0 ? now + Number(one.validMs) : 0 } : { url: null, validUntil: 0 });
			}
		});
	}
}
