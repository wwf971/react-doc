import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { docMenuEntryBuild, docMenuSeparatorBuild, timeTextDisplay } from '@wwf971/react-doc';
import { ConfirmForm, RemotePopup } from './RemoteDialog.jsx';
import { PlaceHead, timeShort } from './RemotePlace.jsx';
import { CellText, CellTwoLine, RemoteTable } from './RemoteTable.jsx';
import { KEY_EXPIRE_DAY_DEFAULT, KEY_EXPIRE_DAY_LIST, keyDoorNoteGet, keyEndText, keyGrantText } from './remote-format.js';
import './RemoteKey.css';

// The keys of a service, as every console of the remote backend shows them (../../../key/doc/README.md):
// the list of the keys of the account (what each opens, in words of the service, when it ends,
// when it was last used, whether the session that made it had passed MFA), its menu (Revoke), and
// the three dialogs: a key made (its name, what it opens, how long it lasts), its token shown once
// right after (with what a program is told to use it), and the question before a revoke.
//
// What a key opens is said by the console of the service (grantTextGet: "push versions of Guide"),
// what it may open by the place it is made from (choiceList), and what a program does with the
// token by the service too (useGet: the lines of a command line).
//
//   store.dialog  { kind: 'keyNew', title?, nameStart, choiceList: [{ id, main, sub, grantList }], choiceId? }
//                 { kind: 'keyToken', key, token, use: { title, lineList, note } | null }
//                 { kind: 'keyRevoke', key }
//   store.menu    { kind: 'key', id: keyId, point }

// ------------------------------------------------------------------------------- pieces

// the button copying a value pasted elsewhere (a token, the lines of a command): a check for a moment once copied
export function CopyButton({ text, label = 'Copy', title }) {
	const [isCopied, isCopiedSet] = useState(false);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			isCopiedSet(true);
			setTimeout(() => isCopiedSet(false), 1400);
		} catch {
			// a page without the clipboard: the value is there to select
		}
	};
	return (
		<button type="button" className="doc-button" title={title ?? label} onClick={() => void copy()}>
			{isCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}<span>{isCopied ? 'Copied' : label}</span>
		</button>
	);
}

// what a key opens, every grant in words
function keyOpensText(key, grantTextGet) {
	return (key.grantList ?? []).map(grantTextGet).join('; ');
}

// ------------------------------------------------------------------------------- the list

// the keys of the account: a row says what the key opens, when it ends and was last used; its ⋯ revokes it
export const KeyTable = observer(function KeyTable({ store, tableId = 'key', rowList, grantTextGet, emptyText }) {
	const read = store.keyListGet();
	const grantText = grantTextGet ?? ((grant) => keyGrantText(grant, read.permissionList));
	const columnList = [
		{ id: 'name', label: 'Key', width: 230, render: (key) => <CellTwoLine main={key.name} sub={key.tokenHint} title={`its token ends with ${key.tokenHint}`} /> },
		{ id: 'opens', label: 'It opens', width: 330, render: (key) => <CellText text={keyOpensText(key, grantText)} /> },
		{ id: 'end', label: 'Ends', width: 120, render: (key) => <CellText text={keyEndText(key)} isMuted={keyEndText(key) === 'ended'} title={timeTextDisplay(key.timeExpire)} /> },
		{ id: 'used', label: 'Last used', width: 130, render: (key) => <CellText text={key.timeUsed ? timeShort(key.timeUsed) : 'never'} isMuted={!key.timeUsed} title="said within a minute of a use" /> },
		{ id: 'mfa', label: 'MFA', width: 100, render: (key) => <CellText text={key.isMfaPassed ? 'passed' : 'not passed'} isMuted={!key.isMfaPassed} title="whether the session that made it had passed MFA" /> },
		{ id: 'made', label: 'Made', width: 130, render: (key) => <CellText text={timeShort(key.timeCreated)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList ?? read.keyList ?? []} rowIdGet={(key) => key.keyId}
			emptyText={read.state === 'loading' && !read.keyList ? 'Reading the keys' : read.state === 'error' ? `The keys could not be read: ${read.message}` : emptyText}
			onRowMenu={(key, point) => store.menuOpen({ kind: 'key', id: key.keyId, point })}
		/>
	);
});

// the place of the keys: what a key is for at this service, the list, and what makes one (children)
export const PlaceKeyList = observer(function PlaceKeyList({ store, says, grantTextGet, emptyText, children }) {
	const doorNote = keyDoorNoteGet(store.service.data?.key);
	return (
		<div className="doc-console-place">
			<PlaceHead title="Keys" says={says}>{children}</PlaceHead>
			{doorNote ? <div className="doc-note">{doorNote}</div> : null}
			<KeyTable store={store} grantTextGet={grantTextGet} emptyText={emptyText ?? 'No key yet.'} />
		</div>
	);
});

// the menu of a key: what the service puts first (openList: [{ id, Icon, label, act }]), then Revoke
export function keyMenuBuild(store, menu, openList = []) {
	const key = (store.keyRead?.keyList ?? []).find((one) => one.keyId === menu.id);
	return {
		itemList: [
			...openList.map((one) => docMenuEntryBuild(one.id, one.Icon, one.label)),
			...(openList.length ? [docMenuSeparatorBuild('rule')] : []),
			docMenuEntryBuild('revoke', Trash2, 'Revoke…', { reason: key ? '' : 'The key is gone meanwhile', isDanger: true, title: 'A program that sends its token is refused from now on' }),
		],
		act: {
			...Object.fromEntries(openList.map((one) => [one.id, one.act])),
			revoke: () => store.dialogOpen({ kind: 'keyRevoke', key }),
		},
	};
}

// ------------------------------------------------------------------------------ dialogs

// the dialogs of the keys, under the panel ids of a console (panelPrefix: "remoteVault"). useGet(dialog,
// key, choice) answers what the token dialog tells a program to do with it: { title, lineList, note }
export const KeyDialog = observer(function KeyDialog({ store, panelPrefix, useGet }) {
	const { dialog } = store;
	const kind = dialog?.kind ?? '';
	return (
		<>
			<RemotePopup panelId={`${panelPrefix}KeyNew`} title={dialog?.title ?? 'New key'} isOpen={kind === 'keyNew'} onClose={store.dialogClose}>
				<KeyNewForm store={store} dialog={dialog} useGet={useGet} />
			</RemotePopup>
			<RemotePopup panelId={`${panelPrefix}KeyToken`} title="The token of the key" isOpen={kind === 'keyToken'} onClose={store.dialogClose} isWide>
				<KeyTokenView store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId={`${panelPrefix}KeyRevoke`} title="Revoke a key" isOpen={kind === 'keyRevoke'} onClose={store.dialogClose}>
				<ConfirmForm
					what={<>Revoke <b>{dialog?.key?.name}</b>?</>} actionLabel="Revoke" busyLabel="Revoking" onCancel={store.dialogClose}
					says="A program that sends its token is refused from now on. A key is not given back: make a new one instead."
					onConfirm={async () => {
						const result = await store.keyRevoke(dialog.key);
						if (result.code === 0) store.dialogClose();
						return result;
					}}
				/>
			</RemotePopup>
		</>
	);
});

const DAY_MS = 24 * 3600 * 1000;

// a key made: its name (one is given), what it opens (picked among what the place offers), how long
// it lasts. Made, the dialog turns to its token
const KeyNewForm = observer(function KeyNewForm({ store, dialog, useGet }) {
	const choiceList = dialog.choiceList ?? [];
	const [name, nameSet] = useState(dialog.nameStart ?? '');
	const [expireDay, expireDaySet] = useState(KEY_EXPIRE_DAY_DEFAULT);
	const [choiceId, choiceIdSet] = useState(dialog.choiceId ?? choiceList[0]?.id ?? '');
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const choice = choiceList.find((one) => one.id === choiceId);
	const doorNote = keyDoorNoteGet(store.service.data?.key);
	const reason = store.keyReasonGet() || (name.trim() ? '' : 'Type the name of the key') || (choice ? '' : 'Choose what it opens');
	const make = async (event) => {
		event.preventDefault();
		if (reason || state.isBusy) return;
		stateSet({ isBusy: true, message: '' });
		const result = await store.keyCreate({ name: name.trim(), grantList: choice.grantList, expireDay });
		if (result.code !== 0) return stateSet({ isBusy: false, message: result.message });
		const { key, token } = result.data;
		return store.dialogOpen({ kind: 'keyToken', key, token, use: useGet?.(dialog, key, choice) ?? null });
	};
	return (
		<form className="doc-auth-form" onSubmit={make}>
			<div className="doc-console-wrap">A key lets a program (the command line of react-doc, a job of a ci) ask this service as your account, for what it opens and nothing else. Its token is shown once, right after it is made.</div>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Name</span>
				<input className="doc-auth-input" autoFocus value={name} spellCheck={false} autoComplete="off" onChange={(event) => { nameSet(event.target.value); stateSet({ isBusy: false, message: '' }); }} />
			</label>
			<div className="doc-auth-field-label">It opens</div>
			<div className="doc-console-list is-tight">
				{choiceList.map((one) => (
					<label key={one.id} className="doc-console-list-row remote-key-pick" title={one.title}>
						<input type="radio" name="remote-key-choice" value={one.id} checked={choiceId === one.id} onChange={() => choiceIdSet(one.id)} />
						<CellTwoLine main={one.main} sub={one.sub} />
					</label>
				))}
			</div>
			<div className="doc-auth-field-label">It ends</div>
			<div className="remote-key-end">
				<SegmentedControl
					data={{ valueSelected: String(expireDay), segList: KEY_EXPIRE_DAY_LIST.map((day) => ({ value: String(day), label: `${day} days` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') expireDaySet(Number(eventData.valueSelected)); }}
				/>
				<span className="doc-console-cell-sub">on {timeTextDisplay(Date.now() + expireDay * DAY_MS, { part: 'date' })}</span>
			</div>
			<div className="doc-auth-note">A key says whether this session had passed MFA when it was made. It is revoked at any time, at Keys.{doorNote ? ` ${doorNote}` : ''}</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Make the key: its token is shown next'}>
					<KeyRound size={12} aria-hidden="true" /><span>{state.isBusy ? 'Making' : 'Make the key'}</span>
				</button>
			</div>
		</form>
	);
});

// the token of a key just made, shown this once, with what a program is told to use it
function KeyTokenView({ store, dialog }) {
	const { key, token, use } = dialog;
	const lineText = (use?.lineList ?? []).join('\n');
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap"><b>{key.name}</b> is made. Its token is shown only now: the service keeps a hash of it and nothing else. Copy it before this closes; a token lost is not shown again (revoke the key and make another).</div>
			<div className="doc-auth-field-label">The token</div>
			<div className="remote-key-token">
				<input className="doc-auth-input" readOnly value={token} aria-label="The token of the key" onFocus={(event) => event.target.select()} />
				<CopyButton text={token} label="Copy the token" />
			</div>
			{lineText ? (
				<>
					<div className="remote-key-use-head">
						<span className="doc-auth-field-label">{use.title ?? 'Then'}</span>
						<CopyButton text={lineText} label="Copy the lines" />
					</div>
					<pre className="doc-console-code remote-key-line">{lineText}</pre>
					{use.note ? <div className="doc-auth-note">{use.note}</div> : null}
				</>
			) : null}
			<div className="doc-auth-note">It ends on {timeTextDisplay(key.timeExpire, { part: 'date' })}.</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" data-primary onClick={store.dialogClose} title="The token is not shown again">Done</button>
			</div>
		</div>
	);
}
