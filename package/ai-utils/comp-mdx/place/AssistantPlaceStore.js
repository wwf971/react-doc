import { makeAutoObservable } from 'mobx';

// Where an assistant panel stands in the app it works in (../../doc/README.md#where-the-panel-stands):
// whether it is shown, beside the app or floating over it, and how wide it is beside it. The
// person's choices, kept in the browser, so the panel is where they left it.
//
//   placement        side     a column at the right of what the assistant works on: both are seen whole
//                    popup    a panel floating over the app (moved, resized), the app in use under it
//   placementShown   the placement as it is drawn: popup where the row of the host has no room for a
//                    side (isSideFit false, measured by the dock), whatever was chosen
//
//   new AssistantPlaceStore({ storageKey, storage?, placementDefault?, sideWidthDefault?, sideWidthMin?, sideWidthMax? })
//     storageKey   what the choices are kept under in the browser; '' : kept for the visit only
//     storage      a storage (getItem, setItem); the local storage of the browser when absent

export const ASSISTANT_PLACEMENT_SIDE = 'side';
export const ASSISTANT_PLACEMENT_POPUP = 'popup';
export const ASSISTANT_PLACEMENT_LIST = [ASSISTANT_PLACEMENT_SIDE, ASSISTANT_PLACEMENT_POPUP];

export const ASSISTANT_SIDE_WIDTH_DEFAULT = 400;
export const ASSISTANT_SIDE_WIDTH_MIN = 320;
export const ASSISTANT_SIDE_WIDTH_MAX = 760;

function storageDefaultGet() {
	try {
		return typeof globalThis.localStorage?.getItem === 'function' ? globalThis.localStorage : undefined;
	} catch {
		return undefined;
	}
}

// what was kept, read forgivingly: anything that is not what it should be is its default
export function assistantPlaceRead(text, fallback) {
	let kept = {};
	try {
		kept = JSON.parse(text || '{}') ?? {};
	} catch {
		kept = {};
	}
	const width = Number(kept.sideWidth);
	return {
		isOpen: typeof kept.isOpen === 'boolean' ? kept.isOpen : fallback.isOpen,
		placement: ASSISTANT_PLACEMENT_LIST.includes(kept.placement) ? kept.placement : fallback.placement,
		sideWidth: Number.isFinite(width) && width > 0 ? width : fallback.sideWidth,
	};
}

export class AssistantPlaceStore {
	isOpen = false;
	placement = ASSISTANT_PLACEMENT_SIDE;
	sideWidth = ASSISTANT_SIDE_WIDTH_DEFAULT;
	// the row of the host has room for a side beside what it shows (the dock measures it)
	isSideFit = true;

	constructor({ storageKey = '', storage, placementDefault = ASSISTANT_PLACEMENT_SIDE, sideWidthDefault = ASSISTANT_SIDE_WIDTH_DEFAULT, sideWidthMin = ASSISTANT_SIDE_WIDTH_MIN, sideWidthMax = ASSISTANT_SIDE_WIDTH_MAX, isOpenDefault = false } = {}) {
		this.storageKey = storageKey;
		this.storage = storage ?? storageDefaultGet();
		this.sideWidthMin = sideWidthMin;
		this.sideWidthMax = sideWidthMax;
		let text = '';
		try {
			text = storageKey ? this.storage?.getItem(storageKey) ?? '' : '';
		} catch {
			text = '';
		}
		const kept = assistantPlaceRead(text, { isOpen: isOpenDefault, placement: ASSISTANT_PLACEMENT_LIST.includes(placementDefault) ? placementDefault : ASSISTANT_PLACEMENT_SIDE, sideWidth: sideWidthDefault });
		this.isOpen = kept.isOpen;
		this.placement = kept.placement;
		this.sideWidth = this.sideWidthClamp(kept.sideWidth);
		makeAutoObservable(this, { storageKey: false, storage: false, sideWidthMin: false, sideWidthMax: false }, { autoBind: true });
	}

	get placementShown() {
		return this.placement === ASSISTANT_PLACEMENT_SIDE && !this.isSideFit ? ASSISTANT_PLACEMENT_POPUP : this.placement;
	}

	sideWidthClamp(width) {
		return Math.round(Math.max(this.sideWidthMin, Math.min(this.sideWidthMax, Number(width) || this.sideWidthMin)));
	}

	keep() {
		if (!this.storageKey) return;
		try {
			this.storage?.setItem(this.storageKey, JSON.stringify({ isOpen: this.isOpen, placement: this.placement, sideWidth: this.sideWidth }));
		} catch {
			// a browser that keeps nothing: the choices last for the visit
		}
	}

	open() {
		this.isOpen = true;
		this.keep();
	}

	close() {
		this.isOpen = false;
		this.keep();
	}

	toggle() {
		this.isOpen = !this.isOpen;
		this.keep();
	}

	placementSet(placement) {
		if (!ASSISTANT_PLACEMENT_LIST.includes(placement)) return;
		this.placement = placement;
		this.keep();
	}

	// isKept false: while it is dragged; the width a drag ends with is kept
	sideWidthSet(width, isKept = true) {
		this.sideWidth = this.sideWidthClamp(width);
		if (isKept) this.keep();
	}

	sideFitSet(isSideFit) {
		this.isSideFit = isSideFit === true;
	}
}
