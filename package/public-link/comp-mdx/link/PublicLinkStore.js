import { makeAutoObservable, observable, runInAction } from 'mobx';
import {
	publicLinkCountActive, publicLinkCountKept, publicLinkHistoryOf, publicLinkIssueReasonGet, publicLinkListSort, publicLinkRefusalTextGet, publicLinkStateOf,
	publicLinkTargetKeyOf, publicLinkTimeNextGet, publicLinkValidityListOf,
} from './public-link.js';
import { PublicLinkView } from './PublicLinkView.js';
import { publicLinkWord as w } from '../word/public-link-word.js';

// The public links of one target, as their owner sees them (../../doc/README.md#the-store): what
// the link api of the host answered, kept while a page shows it. The service is the truth of the
// links; the store asks it, takes each answer of a write into its list, and says the state of
// every link by the clock: a link expires in the page the moment its time passes, without a request.
//
//   const store = new PublicLinkStore({ api, target, urlBuild });
//   await store.load();
//   store.linkList                the links, the newest first
//   store.stateOf(link)           active | expired | revoked, now
//   await store.create({ permissionList: ['read'], expire: { durationSec: 86400 }, note: '' });
//   store.dispose();              when the page lets go of it
//
//   api          the link api of the host: { list, create, set, revoke, remove }, each answering
//                { code, message, data }
//   target       what the links open: an object of the host, handed to the api as it is
//   urlBuild     (link) -> the address a visitor opens (of link.key or link.token); without it, or
//                when it answers nothing, the url the service said
//   timeNowGet   () -> ms: the clock (Date.now)
//   refusalTextGet   (result) -> what a refusal of the service means, in words of the host ('' for
//                one it does not know: the words of the package are said then)
//
// What the store itself says in words (why a link cannot be issued, a validity, an answer of its
// own) is said in the language shown when it is read (../word/public-link-word.js); a message it
// keeps (message) is in the language shown when the service answered.

// a timer waits at most this long: a link ending in thirty days is looked at again before
const TICK_MAX_MS = 60 * 60 * 1000;
// how long after the end of a link its state is read again
const TICK_PAD_MS = 30;

export class PublicLinkStore {
	api = null;
	target = null;
	urlBuild = null;
	timeNowGet = () => Date.now();
	refusalTextGet = null;
	// the links of the target, the newest first
	linkList = [];
	// what the service says a link may be: { permissionList, durationSec, linkCountMax }; null before its first answer
	describe = null;
	// idle (not asked yet) | loading | ready | error; message: why the last asking failed
	status = 'idle';
	message = '';
	// the code of the last answer of list (1 before any)
	statusCode = 1;
	// a list is being asked for (the first, or again while the links are shown)
	isLoading = false;
	// the write on its way: '' | create | set | revoke | remove, and the link it is about
	busy = '';
	busyLinkId = '';
	// the moment the states are read at (ms)
	timeNow = 0;
	// what the components showing the links keep while they are shown (PublicLinkView.js)
	view = null;
	timer = null;
	loadCount = 0;
	isDisposed = false;

	constructor({ api, target, urlBuild = null, timeNowGet = () => Date.now(), refusalTextGet = null } = {}) {
		this.api = api;
		this.target = target;
		this.urlBuild = urlBuild;
		this.timeNowGet = timeNowGet;
		this.refusalTextGet = refusalTextGet;
		this.timeNow = timeNowGet();
		this.view = new PublicLinkView();
		makeAutoObservable(this, {
			api: false, urlBuild: false, timeNowGet: false, refusalTextGet: false, view: false, timer: false, loadCount: false, isDisposed: false,
			target: observable.ref, linkList: observable.ref, describe: observable.ref,
		}, { autoBind: true });
	}

	// ------------------------------------------------------------------------- what is read

	get isBusy() {
		return this.busy !== '';
	}

	// how many links work now
	get countActive() {
		return publicLinkCountActive(this.linkList, this.timeNow);
	}

	// how many are not revoked: what the limit of the service counts
	get countKept() {
		return publicLinkCountKept(this.linkList);
	}

	// why a link cannot be issued now, in words ('' when it can)
	get issueReason() {
		return publicLinkIssueReasonGet({ linkList: this.linkList, describe: this.describe });
	}

	// the validities the service offers: [{ id, label, durationSec }], the one without end last
	get validityList() {
		return publicLinkValidityListOf(this.describe?.durationSec);
	}

	// the soonest moment a link shown as active ends (ms; 0 none)
	get timeNext() {
		return publicLinkTimeNextGet(this.linkList, this.timeNow);
	}

	linkGet(linkId) {
		return this.linkList.find((link) => link.linkId === linkId) ?? null;
	}

	// the state of a link now: active | expired | revoked
	stateOf(link) {
		return publicLinkStateOf(link, this.timeNow);
	}

	// the history of its states, the oldest first, with the expiry the clock says
	historyOf(link) {
		return publicLinkHistoryOf(link, this.timeNow);
	}

	// the address a visitor opens: what the host builds, else what the service said; '' none
	urlOf(link) {
		if (!link) return '';
		if (this.urlBuild) {
			try {
				const url = this.urlBuild(link);
				if (url) return String(url);
			} catch {
				// a builder that fails gives no address: what the service said stands
			}
		}
		return String(link.url ?? '');
	}

	// what a refusal says, in words: the host's when it knows the refusal, else the package's
	refusalTextOf(result) {
		return (this.refusalTextGet ? this.refusalTextGet(result) : '') || publicLinkRefusalTextGet(result, this.describe);
	}

	// ---------------------------------------------------------------------------- requests

	// the links of the target and what a link may be, as the service says them now -> its answer
	async load() {
		this.loadCount += 1;
		const { loadCount } = this;
		this.isDisposed = false;
		this.isLoading = true;
		if (this.status !== 'ready') this.status = 'loading';
		const result = await this.call((api) => api.list(this.target));
		runInAction(() => {
			// another asking began since (the target changed, a second refresh): its answer counts
			if (loadCount !== this.loadCount) return;
			this.isLoading = false;
			this.statusCode = result.code;
			this.timeNow = this.timeNowGet();
			if (result.code === 0) {
				this.linkList = publicLinkListSort(result.data?.linkList);
				if (result.data?.describe) this.describe = result.data.describe;
				this.status = 'ready';
				this.message = '';
			} else {
				this.status = 'error';
				this.message = this.refusalTextOf(result);
			}
			this.timerArm();
		});
		return result;
	}

	// a link of the target issued -> the answer ({ code, message, data: link })
	create({ permissionList, expire, note = '' } = {}) {
		return this.run('create', '', (api) => api.create({ target: this.target, permissionList, expire, note }));
	}

	// the permissions, the validity or the note of a link changed; what is not given is kept, and a
	// validity set on a link that ended makes it active again -> the answer ({ code, message, data: link })
	set({ linkId, permissionList, expire, note } = {}) {
		const request = { linkId };
		if (permissionList !== undefined) request.permissionList = permissionList;
		if (expire !== undefined && expire !== null) request.expire = expire;
		if (note !== undefined) request.note = note;
		return this.run('set', linkId, (api) => api.set(request));
	}

	// a link stops working at once, for good -> the answer ({ code, message, data: link })
	//   link   its id, or anything with a linkId
	revoke(link) {
		const linkId = linkIdOf(link);
		return this.run('revoke', linkId, (api) => api.revoke({ linkId }));
	}

	// a link forgotten, here and at the service -> the answer ({ code, message, data: { linkId } })
	remove(link) {
		const linkId = linkIdOf(link);
		return this.run('remove', linkId, (api) => api.remove({ linkId }));
	}

	// a write: one at a time, its answer taken into the list
	async run(busy, linkId, request) {
		if (this.busy) return { code: -1, message: w('another change of the links is on its way: wait for it'), data: null };
		this.busy = busy;
		this.busyLinkId = linkId;
		const result = await this.call(request);
		runInAction(() => {
			this.busy = '';
			this.busyLinkId = '';
			this.timeNow = this.timeNowGet();
			if (result.code === 0 && busy === 'remove') this.linkList = this.linkList.filter((link) => link.linkId !== linkId);
			else if (result.code === 0) this.linkAccept(result.data);
			// a link the service does not have any more is not shown any more
			else if (result.code === -3 && linkId) this.linkList = this.linkList.filter((link) => link.linkId !== linkId);
			this.timerArm();
		});
		return result;
	}

	// the api asked: what it answers, and an answer of the same shape when it cannot be asked
	async call(request) {
		if (!this.api) return { code: -1, message: w('the page was given no link api'), data: null };
		try {
			const result = await request(this.api);
			if (!result || typeof result.code !== 'number') return { code: -9, message: w('the link api answered nothing that reads'), data: null };
			return result;
		} catch (error) {
			return { code: -9, message: w('the link service could not be reached: {message}', { message: String(error?.message ?? error) }), data: null };
		}
	}

	// a link the service answered, in the place of the one it replaces (or among the others)
	linkAccept(link) {
		if (!link?.linkId) return;
		this.linkList = publicLinkListSort([link, ...this.linkList.filter((one) => one.linkId !== link.linkId)]);
	}

	// another target: what was read of the one before is forgotten, and the links are to be asked again
	targetSet(target) {
		if (publicLinkTargetKeyOf(target) === publicLinkTargetKeyOf(this.target)) return;
		this.target = target;
		this.loadCount += 1;
		this.linkList = [];
		this.status = 'idle';
		this.statusCode = 1;
		this.message = '';
		this.isLoading = false;
		this.view.reset();
		this.timerArm();
	}

	// --------------------------------------------------------------------------- the clock

	// the states read again now; the next look is at the next end of a link
	tick() {
		this.timeNow = this.timeNowGet();
		this.timerArm();
	}

	// the states are watched (again, after dispose): the components showing the store ask for it
	watch() {
		this.isDisposed = false;
		this.tick();
	}

	// the page lets go of the store: nothing is looked at any more
	dispose() {
		this.isDisposed = true;
		this.timerClear();
		this.view.dispose();
	}

	timerClear() {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
	}

	timerArm() {
		this.timerClear();
		const { timeNext } = this;
		if (this.isDisposed || !timeNext) return;
		const wait = Math.min(TICK_MAX_MS, Math.max(0, timeNext - this.timeNowGet()) + TICK_PAD_MS);
		this.timer = setTimeout(this.tick, wait);
		// under node a timer of a store nobody disposed keeps no process alive
		this.timer?.unref?.();
	}
}

function linkIdOf(link) {
	return typeof link === 'string' ? link : String(link?.linkId ?? '');
}
