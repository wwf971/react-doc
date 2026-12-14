import { makeAutoObservable } from 'mobx';

// What the page holds of the assets a person sent from it, and how the assets of a message are
// shown (../../doc/README.md#the-message-list). For the browser.
//
// THE PAGE SHOWS WHAT IT HAS. A picture sent from this page is the same picture its keeper keeps (a
// conversation service puts its bytes in a bucket): until the page is opened again, a message shows
// it from the page (its data address, the file put in), never waiting for an address from the keeper.
//
//   assetLocalKeep(asset)     an asset of a message sent here: { id, url? (a data address), blob? }
//   assetLocalUrlGet(id)      where the page shows it from, undefined when it holds nothing of it
//
// HOW THE ASSETS OF A MESSAGE ARE SHOWN is one choice of the person for every message, kept in the
// browser (chatAssetViewStore):
//   square   small squares in a grid, of one size (the default): a picture as its thumbnail, a file
//            as its kind
//   large    a picture as large as the message is wide, a file as a chip
//   list     a chip each, its name and its size

export const ASSET_VIEW_SQUARE = 'square';
export const ASSET_VIEW_LARGE = 'large';
export const ASSET_VIEW_LIST = 'list';
export const ASSET_VIEW_LIST_ALL = [ASSET_VIEW_SQUARE, ASSET_VIEW_LARGE, ASSET_VIEW_LIST];

const VIEW_STORAGE_KEY = 'ai-utils.chat.assetView';

// id -> { url?, blob?, urlOfBlob? }: one page, its life
const localById = new Map();

export function assetLocalKeep(asset) {
	const id = String(asset?.id ?? '');
	if (!id) return;
	const url = typeof asset.url === 'string' && /^(data|blob):/.test(asset.url) ? asset.url : '';
	const blob = asset.blob && typeof asset.blob === 'object' ? asset.blob : null;
	if (url || blob) localById.set(id, { url, blob, urlOfBlob: '' });
}

export function assetLocalUrlGet(id) {
	const held = id ? localById.get(String(id)) : undefined;
	if (!held) return undefined;
	if (held.url) return held.url;
	if (!held.urlOfBlob && held.blob && typeof URL?.createObjectURL === 'function') held.urlOfBlob = URL.createObjectURL(held.blob);
	return held.urlOfBlob || undefined;
}

function viewRead() {
	try {
		const kept = globalThis.localStorage?.getItem(VIEW_STORAGE_KEY);
		return ASSET_VIEW_LIST_ALL.includes(kept) ? kept : ASSET_VIEW_SQUARE;
	} catch {
		return ASSET_VIEW_SQUARE;
	}
}

class ChatAssetViewStore {
	view = viewRead();

	constructor() {
		makeAutoObservable(this, {}, { autoBind: true });
	}

	viewSet(view) {
		if (!ASSET_VIEW_LIST_ALL.includes(view)) return;
		this.view = view;
		try {
			globalThis.localStorage?.setItem(VIEW_STORAGE_KEY, view);
		} catch {
			// a browser keeping nothing: the choice holds while the page is open
		}
	}
}

// one for the page (of this copy of the package: a store is followed only by the MobX it was made
// with); the choice itself is the browser's, so every copy reads the same
export const chatAssetViewStore = new ChatAssetViewStore();
