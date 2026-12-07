import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Ellipsis } from 'lucide-react';
import { DocMenu, PanelPopup, timeTextDisplay } from '@wwf971/react-doc';
import { durationText } from './remote-format.js';
import { Fact, FactGrid, StatusBadge } from './RemoteTable.jsx';

// What opens over a console, as far as every console has it: the menu of a thing (its ⋯ and a right
// click), the frame of a dialog, the one field a thing is added or renamed with, the question before
// something is removed or replaced, the log of an action. A form is never part of a place: it opens
// here, from the thing it is about. The fields and buttons are the page's (DocAuth.css, button.css).

// ------------------------------------------------------------------------------- menus

// the menu the store says is open (store.menu: { kind, id, point, … }); build(store, menu, go)
// answers what it offers: { itemList: entries of DocMenu, act: { id: () => … } }
export const RemoteMenu = observer(function RemoteMenu({ store, go, build }) {
	const { menu } = store;
	if (!menu) return null;
	const { itemList, act } = build(store, menu, go);
	return (
		<DocMenu
			point={menu.point} itemList={itemList} onClose={store.menuClose}
			onChoose={(id) => { store.menuClose(); act[id]?.(); }}
		/>
	);
});

// where the menu of a button opens: under it
export function menuPointOf(element) {
	const box = element.getBoundingClientRect();
	return { x: box.left, y: box.bottom + 2 };
}

// the ⋯ of a thing, at the end of its head or its row: onOpen(point) opens its menu under it
// (store.menuOpen). a click on it is not a click on the row it stands in
export function RowMenuButton({ title, onOpen }) {
	return (
		<button type="button" className="doc-console-row-menu" title={title} aria-label={title} onClick={(event) => { event.stopPropagation(); onOpen(menuPointOf(event.currentTarget)); }}>
			<Ellipsis size={15} aria-hidden="true" />
		</button>
	);
}

// ----------------------------------------------------------------------------- dialogs

// a dialog of a console: the panel of the page, in the size of a form or (isWide) of a log; its
// content is mounted while it is open
export function RemotePopup({ panelId, title, isOpen, onClose, isWide = false, children }) {
	return (
		<PanelPopup panelId={panelId} title={title} isOpen={isOpen} onClose={onClose} className={`doc-console-popup${isWide ? ' is-wide' : ''}`} bodyClassName="doc-console-popup-body">
			{isOpen ? children : null}
		</PanelPopup>
	);
}

// one field with its buttons: Enter sends it, the message keeps its line. onSubmit(value) answers
// { code, message }: a refusal is said beside the field; done, the caller closes the dialog
export function FieldForm({ label, note, placeholder, valueStart = '', actionLabel, onSubmit, onCancel, isEmptyOk = false, children }) {
	const [value, valueSet] = useState(valueStart);
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const inputRef = useRef(null);
	useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);
	const isSendable = (isEmptyOk || value.trim() !== '') && !state.isBusy;
	const submit = async (event) => {
		event.preventDefault();
		if (!isSendable) return;
		stateSet({ isBusy: true, message: '' });
		const result = await onSubmit(value.trim());
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
	};
	return (
		<form className="doc-auth-form" onSubmit={submit}>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">{label}</span>
				<input ref={inputRef} className="doc-auth-input" value={value} placeholder={placeholder} spellCheck={false} autoComplete="off" onChange={(event) => valueSet(event.target.value)} />
			</label>
			{children}
			{note ? <div className="doc-auth-note">{note}</div> : null}
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={onCancel}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={!isSendable}>{state.isBusy ? 'Working' : actionLabel}</button>
			</div>
		</form>
	);
}

// the question before something is removed or replaced: what, what goes with it, and the one button
// that does it. onConfirm() answers { code, message }: a refusal is said in the dialog
export function ConfirmForm({ what, says, actionLabel = 'Remove', busyLabel = 'Removing', isDanger = true, onConfirm, onCancel, children }) {
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const confirm = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await onConfirm();
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
	};
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">{what}</div>
			{says ? <div className="doc-auth-note">{says}</div> : null}
			{children}
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={onCancel}>Cancel</button>
				<button type="button" className={`doc-button${isDanger ? ' doc-console-danger' : ''}`} data-primary={isDanger ? undefined : ''} disabled={state.isBusy} onClick={() => void confirm()}>{state.isBusy ? busyLabel : actionLabel}</button>
			</div>
		</div>
	);
}

// the log of an action, read from the overview while it runs (the console asks again by itself)
export const ActionLog = observer(function ActionLog({ store, actionId, go }) {
	const [actionKept, actionKeptSet] = useState(null);
	const action = store.actionGet(actionId) ?? actionKept;
	useEffect(() => {
		// an action older than the overview lists is asked for once
		if (store.actionGet(actionId)) return;
		void store.api.actionGet({ actionId }).then((result) => { if (result.code === 0) actionKeptSet(result.data.action); });
	}, [store, actionId]);
	if (!action) return <div className="doc-status">Reading the action</div>;
	const resultPlace = action.status === 'done' ? store.actionResultPlaceGet(action) : '';
	return (
		<div className="doc-console-detail">
			<div className="doc-console-detail-head">
				<span className="doc-console-name">{store.actionLabelGet(action.kind)}</span>
				<StatusBadge status={action.status} />
				{resultPlace ? <button type="button" className="doc-console-link" onClick={() => { store.dialogClose(); go(resultPlace); }}>Open what it made</button> : null}
			</div>
			{action.message ? <div className="doc-note" data-error={action.status === 'failed' ? '' : undefined}>{action.message}</div> : null}
			<FactGrid>
				<Fact label="On">{action.label || '—'}</Fact>
				<Fact label="Asked">{timeTextDisplay(action.timeCreated, { part: 'second' })}</Fact>
				<Fact label="Started">{action.timeStarted ? timeTextDisplay(action.timeStarted, { part: 'second' }) : '—'}</Fact>
				<Fact label="Took">{action.timeEnded ? durationText(action.durationMs) : '—'}</Fact>
			</FactGrid>
			<div className="doc-console-log">
				{action.logList.length === 0 ? <div className="doc-console-log-line"><span /> <span className="doc-console-cell-sub">{action.status === 'queued' ? 'Waiting for the worker.' : 'Nothing was logged.'}</span></div> : null}
				{action.logList.map((line, index) => (
					<div key={index} className="doc-console-log-line">
						<span className="doc-console-log-time">{timeTextDisplay(line.time, { part: 'second', isYearShown: false })}</span>
						<span>{line.text}</span>
					</div>
				))}
			</div>
		</div>
	);
});

// the dialog every console has: the log of an action (store.dialog: { kind: "actionLog", actionId })
export const ActionLogPopup = observer(function ActionLogPopup({ store, go, panelId }) {
	const isOpen = store.dialog?.kind === 'actionLog';
	return (
		<RemotePopup panelId={panelId} title="Action" isOpen={isOpen} onClose={store.dialogClose} isWide>
			{isOpen ? <ActionLog store={store} actionId={store.dialog.actionId} go={go} /> : null}
		</RemotePopup>
	);
});
