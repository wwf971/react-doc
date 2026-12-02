import { makeAutoObservable, observable, runInAction } from 'mobx';
import { oaSealCreate, oaSealKeyIdOf, oaSealOpen, oaSealPassphraseChange, oaSealTextOf, oaSealWrite } from './oa-seal.js';

// The sealed cards opened in this page (doc/sealed.md#open-and-locked): one store for the page, in its
// memory alone. Nothing of it is written anywhere (no storage of the browser, no document, no server):
// a reload, or a lock, and every card is locked again.
//
//   keyById        the keys derived (oaSealKeyIdOf: by the parameters of a seal), not extractable: a card
//                  opened once opens each version written of it, and a version an undo brings back
//   textByData     the sealed text of each seal read or written (by its data): what a card draws
//   passphraseList the passphrases given since the page was last locked, the latest first (at most 3):
//                  tried on another card before one is asked for, so one passphrase opens the cards it seals
//   lockMinutes    the page locks every card when nothing sealed was used for this long (the preference
//                  SealLockMinutes of the package, given by the cards drawn)
//
// The text of a seal whose key is known and whose text is not (a version brought back by an undo) is read
// on demand (textOf): the card draws locked for the moment it takes.

const PASSPHRASE_KEPT_MAX = 3;
const LOCK_CHECK_MS = 15000;

class OaSealSession {
	keyById = new Map();
	textByData = new Map();
	passphraseList = [];
	timeUsed = 0;
	lockMinutes = 5;

	constructor() {
		makeAutoObservable(this, { keyById: observable.shallow, textByData: observable.shallow, passphraseList: observable.ref, readingSet: false, timer: false }, { autoBind: true });
		this.readingSet = new Set();
		this.timer = 0;
	}

	get isAnyOpen() {
		return this.keyById.size > 0;
	}

	isOpen(seal) {
		return Boolean(seal) && this.keyById.has(oaSealKeyIdOf(seal));
	}

	// the sealed text of a seal while its card is open: undefined when it is locked, or still being read
	textOf(seal) {
		if (!this.isOpen(seal)) return undefined;
		const text = this.textByData.get(seal.data);
		if (text === undefined) this.read(seal);
		return text;
	}

	read(seal) {
		if (this.readingSet.has(seal.data)) return;
		this.readingSet.add(seal.data);
		const key = this.keyById.get(oaSealKeyIdOf(seal));
		void oaSealTextOf(key, seal).then((result) => {
			this.readingSet.delete(seal.data);
			if (result.code === 0 && this.keyById.get(oaSealKeyIdOf(seal)) === key) runInAction(() => this.textByData.set(seal.data, result.data));
		});
	}

	used() {
		this.timeUsed = Date.now();
		if (!this.timer && typeof setInterval === 'function') {
			this.timer = setInterval(() => {
				if (Date.now() - this.timeUsed > this.lockMinutes * 60000) this.lockAll();
			}, LOCK_CHECK_MS);
		}
	}

	lockMinutesSet(minutes) {
		if (Number.isFinite(minutes) && minutes > 0) this.lockMinutes = minutes;
	}

	opened(seal, key, text, passphrase = '') {
		this.keyById.set(oaSealKeyIdOf(seal), key);
		this.textByData.set(seal.data, text);
		if (passphrase) this.passphraseList = [passphrase, ...this.passphraseList.filter((one) => one !== passphrase)].slice(0, PASSPHRASE_KEPT_MAX);
		this.used();
	}

	// a card opened with a passphrase given: { code, message }
	async open(seal, passphrase) {
		const result = await oaSealOpen(seal, passphrase);
		if (result.code !== 0) return result;
		this.opened(seal, result.data.key, result.data.text, passphrase);
		return { code: 0, message: '' };
	}

	// a card opened with a passphrase given before in this page, if one opens it: whether one did
	async openKnown(seal) {
		for (const passphrase of this.passphraseList) {
			const result = await oaSealOpen(seal, passphrase);
			if (result.code === 0) {
				this.opened(seal, result.data.key, result.data.text, passphrase);
				return true;
			}
		}
		return false;
	}

	// a passphrase set on a card with none: its text sealed -> the seal
	async create(passphrase, text) {
		const made = await oaSealCreate(passphrase, text);
		this.opened(made.seal, made.key, text, passphrase);
		return made.seal;
	}

	// the text of an open card written: sealed with its key (a new iv) -> the seal
	async write(seal, text) {
		const key = this.keyById.get(oaSealKeyIdOf(seal));
		if (!key) throw new Error('the card was locked before its change was sealed');
		const next = await oaSealWrite(key, seal, text);
		runInAction(() => this.textByData.set(next.data, text));
		this.used();
		return next;
	}

	// the passphrase of a card changed: { code, message, data: seal }
	async passphraseChange(seal, passphraseNow, passphraseNew) {
		const result = await oaSealPassphraseChange(seal, passphraseNow, passphraseNew);
		if (result.code !== 0) return result;
		this.opened(result.data.seal, result.data.key, result.data.text, passphraseNew);
		runInAction(() => { this.passphraseList = this.passphraseList.filter((one) => one !== passphraseNow); });
		return { code: 0, message: '', data: result.data.seal };
	}

	// every card of the page locked: the keys, the texts and the passphrases forgotten
	lockAll() {
		this.keyById.clear();
		this.textByData.clear();
		this.passphraseList = [];
		if (this.timer) clearInterval(this.timer);
		this.timer = 0;
	}
}

export const oaSealSession = new OaSealSession();
