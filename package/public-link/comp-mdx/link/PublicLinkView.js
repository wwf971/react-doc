import { makeAutoObservable, observable, runInAction } from 'mobx';
import { publicLinkWord as w } from '../word/public-link-word.js';

// What the components showing the links of a store keep while they are shown (PublicLinkPanel.jsx,
// PublicLinkDialog.jsx, PublicLinkButton.jsx): which dialog is open, the menu of a row, the draft
// being filled, the question asked in a row, what was just copied, what the last change was told.
// One per store (store.view), so a host opens a dialog of the links from anywhere:
//
//   store.view.panelOpen()         the links, in the dialog of the Share button
//   store.view.issueOpen()         the dialog issuing a link
//   store.view.changeOpen(linkId)  the dialog changing one
//   store.view.detailOpen(linkId)  its details

// how long a thing copied says so, and how long what a change did stays in the line of the panel
const COPIED_SHOW_MS = 1600;
const NOTICE_SHOW_MS = 8000;

export class PublicLinkView {
	// the dialog of the Share button holding the panel
	isPanelOpen = false;
	// the menu of a row: { linkId, point: { x, y } }
	menu = null;
	// the dialog of one link: { kind: issue | change | detail, linkId }
	dialog = null;
	// what the person made of the draft of the dialog ({ permissionList, validityId, note }); null
	// while nothing was changed: the dialog shows what it started with
	draft = null;
	// what the service refused of the draft
	draftMessage = '';
	// the link just issued: the dialog shows its address
	issuedLinkId = '';
	// the question asked in the row of a link: `revoke:{linkId}` | `remove:{linkId}`
	confirm = '';
	// what was just copied: `row:{linkId}`, `issued`, `detail:url`, `detail:token`, `detail:key`
	copiedKey = '';
	// what the last change was told, in the line of the panel: what it did for a while, what went
	// wrong until something else is done
	notice = '';
	isNoticeError = false;
	copiedTimer = null;
	noticeTimer = null;

	constructor() {
		makeAutoObservable(this, { copiedTimer: false, noticeTimer: false, menu: observable.ref, dialog: observable.ref, draft: observable.ref }, { autoBind: true });
	}

	panelOpen() {
		this.isPanelOpen = true;
	}

	// the dialog of the links closed: what was open over it goes with it
	panelClose() {
		this.isPanelOpen = false;
		this.dialogSet(null);
	}

	menuOpen(linkId, point) {
		this.menu = { linkId, point };
		this.confirm = '';
	}

	menuClose() {
		this.menu = null;
	}

	issueOpen() {
		this.dialogSet({ kind: 'issue', linkId: '' });
	}

	changeOpen(linkId) {
		this.dialogSet({ kind: 'change', linkId });
	}

	detailOpen(linkId) {
		this.dialogSet({ kind: 'detail', linkId });
	}

	dialogSet(dialog) {
		this.dialog = dialog;
		this.draft = null;
		this.draftMessage = '';
		this.issuedLinkId = '';
		this.menu = null;
		this.confirm = '';
	}

	dialogClose() {
		this.dialogSet(null);
	}

	draftSet(draft) {
		this.draft = draft;
		this.draftMessage = '';
	}

	draftMessageSet(message) {
		this.draftMessage = message;
	}

	issuedSet(linkId) {
		this.issuedLinkId = linkId;
		this.draft = null;
		this.draftMessage = '';
	}

	confirmSet(confirm) {
		this.confirm = confirm;
	}

	noticeSet(notice, isNoticeError = false) {
		this.notice = notice;
		this.isNoticeError = isNoticeError;
		if (this.noticeTimer) clearTimeout(this.noticeTimer);
		this.noticeTimer = notice && !isNoticeError ? setTimeout(() => runInAction(() => { this.notice = ''; }), NOTICE_SHOW_MS) : null;
		this.noticeTimer?.unref?.();
	}

	// a text put on the clipboard; said where it was copied from (key) for a moment -> whether it was
	async copy(key, text) {
		const isCopied = text ? await textCopy(text) : false;
		runInAction(() => {
			if (isCopied) this.copiedSet(key);
			else this.noticeSet(text ? w('this page may not write to the clipboard: open the details of the link and select its address') : w('there is nothing to copy'), true);
		});
		return isCopied;
	}

	copiedSet(key) {
		this.copiedKey = key;
		if (this.copiedTimer) clearTimeout(this.copiedTimer);
		this.copiedTimer = key ? setTimeout(() => runInAction(() => { this.copiedKey = ''; }), COPIED_SHOW_MS) : null;
		this.copiedTimer?.unref?.();
	}

	// everything shown of a target that is not the target any more
	reset() {
		this.dialogSet(null);
		this.noticeSet('');
		this.copiedSet('');
	}

	dispose() {
		if (this.copiedTimer) clearTimeout(this.copiedTimer);
		if (this.noticeTimer) clearTimeout(this.noticeTimer);
		this.copiedTimer = null;
		this.noticeTimer = null;
	}
}

// a text on the clipboard: by the clipboard of the page, else (a page that is not served securely,
// a frame without the permission) by a selection copied
async function textCopy(text) {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		// the older way below
	}
	if (typeof document === 'undefined') return false;
	const field = document.createElement('textarea');
	field.value = text;
	field.setAttribute('readonly', '');
	field.style.position = 'fixed';
	field.style.opacity = '0';
	document.body.appendChild(field);
	field.select();
	let isCopied = false;
	try {
		isCopied = document.execCommand('copy');
	} catch {
		isCopied = false;
	}
	field.remove();
	return isCopied;
}
