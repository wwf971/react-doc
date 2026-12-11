import { observer } from 'mobx-react-lite';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { Check, Copy, Lock, Square, SquareCheck } from '../../../../main/frontend/UICommon.js';
import { timeTextDisplay } from '../../../../main/frontend/src/lib/time-text.js';
import {
	PUBLIC_LINK_NOTE_LENGTH_MAX, PUBLIC_LINK_VALIDITY_KEEP_ID, publicLinkDraftChangeOf, publicLinkDraftCreateOf, publicLinkDraftOf, publicLinkDraftPermissionToggle,
	publicLinkDraftProblemGet, publicLinkPermissionFixedMapOf, publicLinkPermissionListOf, publicLinkTimeEndOf,
} from './public-link.js';
import { PublicLinkPopup } from './PublicLinkPopup.jsx';
import { publicLinkWord as w } from '../word/public-link-word.js';
import './PublicLink.css';

// The dialog issuing a public link, or changing one (../../doc/README.md#the-dialog): what it
// gives (a tile a permission, with what it says; one the host says every link gives is fixed, and
// says why), how long it is valid (a state among the validities the service offers and no end;
// when it will end is said, with its zone), and a note. What is filled is a draft: nothing is asked
// of the service before Save, and Cancel leaves the link as it is. A link just issued is shown
// with its address and the button copying it, in the same dialog.
//
// It opens by the view of the store (the panel draws one): store.view.issueOpen(),
// store.view.changeOpen(linkId).
//
//   store                 the links of the target (PublicLinkStore.js)
//   targetLabel           what a link opens, as it stands in a sentence: "this document"
//   permissionFixedList   what the host says every link gives: [{ id, why }]
//   durationSecDefault    the validity a new link starts with (0: no end)

export const PublicLinkDialog = observer(function PublicLinkDialog({ store, targetLabel = w('this'), permissionFixedList = [], durationSecDefault = 0 }) {
	const { view } = store;
	const kind = view.dialog?.kind;
	const isOpen = kind === 'issue' || kind === 'change';
	return (
		<PublicLinkPopup panelId="publicLinkEdit" title={kind === 'change' ? w('Change a public link') : w('Issue a public link')} isOpen={isOpen} onClose={view.dialogClose} className="public-link-popup-edit">
			{isOpen ? <DialogBody store={store} kind={kind} linkId={view.dialog.linkId} targetLabel={targetLabel} permissionFixedList={permissionFixedList} durationSecDefault={durationSecDefault} /> : null}
		</PublicLinkPopup>
	);
});

const DialogBody = observer(function DialogBody({ store, kind, linkId, targetLabel, permissionFixedList, durationSecDefault }) {
	const { view, describe } = store;
	const issued = view.issuedLinkId ? store.linkGet(view.issuedLinkId) : null;
	if (issued) return <LinkIssued store={store} link={issued} targetLabel={targetLabel} />;
	const isChange = kind === 'change';
	const link = isChange ? store.linkGet(linkId) : null;
	if ((isChange && !link) || !describe) {
		return (
			<div className="doc-auth-form public-link-form">
				<div className="doc-auth-note doc-console-grow">{isChange && !link ? w('This link is not there any more.') : store.status === 'error' ? w('What a link may give could not be read: {message}', { message: store.message }) : w('Reading what a link may give.')}</div>
				<div className="doc-auth-button-row"><button type="button" className="doc-button" onClick={view.dialogClose}>{w('Close')}</button></div>
			</div>
		);
	}

	// the draft: what the dialog started with, until the person changes something of it
	const draft = view.draft ?? publicLinkDraftOf({ link, describe, permissionFixedList, durationSecDefault });
	const fixedMap = publicLinkPermissionFixedMapOf(permissionFixedList);
	const state = link ? store.stateOf(link) : '';
	const change = isChange ? publicLinkDraftChangeOf(link, draft) : null;
	const isBusy = store.isBusy;
	const saveWhy = publicLinkDraftProblemGet(draft)
		|| (isBusy ? w('a change of the links is on its way') : '')
		|| (isChange && state === 'revoked' ? w('a revoked link is final: issue a new one') : '')
		|| (isChange && Object.keys(change).length === 0 ? w('nothing is changed yet') : '')
		|| (!isChange ? store.issueReason : '');
	const validitySegList = [
		...(isChange ? [{ value: PUBLIC_LINK_VALIDITY_KEEP_ID, label: w('As it is') }] : []),
		...store.validityList.map((one) => ({ value: one.id, label: one.label })),
	];

	const save = async () => {
		if (saveWhy) return;
		const result = isChange ? await store.set({ linkId: link.linkId, ...change }) : await store.create(publicLinkDraftCreateOf(draft));
		if (result.code !== 0) {
			view.draftMessageSet(store.refusalTextOf(result));
			return;
		}
		if (!isChange) {
			view.noticeSet(w('Issued: the link works now.'));
			view.issuedSet(result.data.linkId);
			return;
		}
		view.noticeSet(changeTextGet({ change, state, link: result.data }));
		view.dialogClose();
	};

	return (
		<form className="doc-auth-form public-link-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
			<div className="doc-auth-note">
				{isChange
					? w('What is changed here counts from the moment it is saved; the address of the link stays the same.')
					: w('Anyone who has the address of the link opens {target} without signing in, for as long as the link is valid.', { target: targetLabel })}
			</div>

			<div className="public-link-field">
				<span className="doc-auth-field-label">{w('What it gives')}</span>
				<div className="public-link-tile-row" role="group" aria-label={w('What the link gives')}>
					{describe.permissionList.map((one) => {
						const isFixed = fixedMap.has(one.id);
						const isChecked = isFixed || draft.permissionList.includes(one.id);
						const Mark = isFixed ? Lock : isChecked ? SquareCheck : Square;
						return (
							<button key={one.id} type="button" className="public-link-tile" role="checkbox" aria-checked={isChecked} aria-disabled={isFixed || undefined}
								{...(isChecked ? { 'data-checked': true } : {})} {...(isFixed ? { 'data-fixed': true } : {})}
								title={isFixed ? w('every link gives it: {why}', { why: fixedMap.get(one.id) }) : isChecked ? w('given by this link: a click takes it out') : w('not given by this link: a click adds it')}
								onClick={() => view.draftSet(publicLinkDraftPermissionToggle(draft, one.id, { describe, permissionFixedList }))}>
								<span className="public-link-tile-mark"><Mark size={14} aria-hidden="true" /></span>
								<span className="public-link-tile-text">
									<span className="public-link-tile-title">{one.label || one.id}</span>
									{one.says ? <span className="public-link-tile-says">{one.says}</span> : null}
									{isFixed ? <span className="public-link-tile-says">{w('Always given: {why}', { why: fixedMap.get(one.id) })}</span> : null}
								</span>
							</button>
						);
					})}
				</div>
			</div>

			<div className="public-link-row">
				<span className="doc-auth-field-label">{isChange ? w('Validity') : w('Valid for')}</span>
				<SegmentedControl
					data={{ valueSelected: draft.validityId, segList: validitySegList }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') view.draftSet({ ...draft, validityId: eventData.valueSelected }); }}
				/>
			</div>
			<div className="doc-auth-note public-link-end" {...(isChange && state === 'expired' && draft.validityId === PUBLIC_LINK_VALIDITY_KEEP_ID ? { 'data-ended': true } : {})}>
				{endTextGet({ validityId: draft.validityId, link, state, timeNowMs: store.timeNowGet() })}
			</div>

			<label className="doc-auth-field">
				<span className="doc-auth-field-label">{w('Note')}</span>
				<input className="doc-auth-input" value={draft.note} maxLength={PUBLIC_LINK_NOTE_LENGTH_MAX} placeholder={w('for whom, or what for (yours alone: a visitor never sees it)')} spellCheck={false} autoComplete="off"
					onChange={(event) => view.draftSet({ ...draft, note: event.target.value })} />
			</label>

			<div className="doc-auth-message doc-console-grow" role="status" {...(view.draftMessage ? { 'data-error': '' } : {})}>{view.draftMessage}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={view.dialogClose}>{w('Cancel')}</button>
				<span title={saveWhy || (isChange ? w('written once, now') : w('the link works the moment it is issued'))}>
					<button type="submit" className="doc-button" data-primary disabled={Boolean(saveWhy)}>{isBusy ? w('Saving') : isChange ? w('Save') : w('Issue the link')}</button>
				</span>
			</div>
		</form>
	);
});

// the link just issued: its address, the button copying it, what it gives and when it ends
const LinkIssued = observer(function LinkIssued({ store, link, targetLabel }) {
	const { view } = store;
	const url = store.urlOf(link);
	const isCopied = view.copiedKey === 'issued';
	const permissionList = publicLinkPermissionListOf(link, store.describe);
	return (
		<div className="doc-auth-form public-link-form">
			<span className="doc-status" data-tone="ok"><span className="doc-status-dot" aria-hidden="true" />{w('The link works now')}</span>
			<div className="doc-auth-note">{w('Whoever has this address opens {target} without signing in. Hand it only to whom it is for; revoking it stops it at once.', { target: targetLabel })}</div>
			<div className="public-link-address">
				<span className="doc-auth-secret">{url || w('This link has no address here: the page was given no way to build one.')}</span>
				<span title={url ? w('copy the address') : w('there is no address to copy')}>
					<button type="button" className="doc-button public-link-copy" disabled={!url} {...(isCopied ? { 'data-copied': true } : {})} onClick={() => void view.copy('issued', url)}>
						{isCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}{isCopied ? w('Copied') : w('Copy')}
					</button>
				</span>
			</div>
			<div className="doc-fact-grid is-single">
				<div className="doc-fact"><span className="doc-fact-label">{w('Gives')}</span><span className="doc-fact-value">{permissionList.map((one) => one.label).join(w(', '))}</span></div>
				<div className="doc-fact"><span className="doc-fact-label">{w('Ends')}</span><span className="doc-fact-value">{link.timeExpire ? timeTextDisplay(link.timeExpire) : w('no end')}</span></div>
				<div className="doc-fact"><span className="doc-fact-label">{w('Note')}</span><span className="doc-fact-value" title={link.note}>{link.note || '—'}</span></div>
			</div>
			<div className="doc-auth-message doc-console-grow" role="status" {...(view.isNoticeError && view.notice ? { 'data-error': '' } : {})}>{view.isNoticeError ? view.notice : ''}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" data-primary onClick={view.dialogClose}>{w('Done')}</button>
				<span title={store.issueReason || w('another link, of the same thing')}>
					<button type="button" className="doc-button" disabled={Boolean(store.issueReason)} onClick={view.issueOpen}>{w('Issue another')}</button>
				</span>
			</div>
		</div>
	);
});

// when the link will end as the draft says, in words, with the zone of the time
function endTextGet({ validityId, link, state, timeNowMs }) {
	if (validityId === PUBLIC_LINK_VALIDITY_KEEP_ID) {
		if (state === 'expired') return w('It ended {time}: choose a validity to make it active again.', { time: timeTextDisplay(link.timeExpire) });
		return link?.timeExpire ? w('It ends {time}, as now.', { time: timeTextDisplay(link.timeExpire) }) : w('It has no end, as now: valid until it is revoked.');
	}
	const timeEnd = publicLinkTimeEndOf(validityId, timeNowMs);
	if (!timeEnd) return w('It will have no end: valid until it is revoked.');
	return w(link ? 'It will end about {time}, counted from the moment it is saved.' : 'It will end about {time}, counted from the moment it is issued.', { time: timeTextDisplay(new Date(timeEnd)) });
}

// what a change that was saved did, in a sentence
function changeTextGet({ change, state, link }) {
	const time = link.timeExpire ? timeTextDisplay(link.timeExpire) : '';
	if (change.expire && state === 'expired') return w(link.timeExpire ? 'Made valid again: the link works until {time}.' : 'Made valid again: the link works without end.', { time });
	if (change.expire) return w(link.timeExpire ? 'Saved: the link is valid until {time}.' : 'Saved: the link is valid without end.', { time });
	if (change.permissionList) return w('Saved: what the link gives changed at once.');
	return w('Saved.');
}
