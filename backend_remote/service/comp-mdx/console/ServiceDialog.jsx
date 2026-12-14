import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { CirclePause, CirclePlay, FolderOpen, Pencil, Plus, Power, PowerOff, Route, Trash2, Undo2, Users } from 'lucide-react';
import { NumValue, SegmentedControl } from '@wwf971/react-comp-misc';
import { docMenuEntryBuild, docMenuSeparatorBuild } from '@wwf971/react-doc';
import { ActionLogPopup, ConfirmForm, FieldForm, RemoteMenu, RemotePopup } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { RemoteNameList } from '../../../console/comp-mdx/kit/RemoteNameList.jsx';
import { Fact, FactGrid } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	AUDIENCE_BY_ID, AUDIENCE_LIST, TEMPLATE_STATE_ACTIVE, TEMPLATE_STATE_BY_ID, TEMPLATE_STATE_PAUSED, apiCallReasonGet, callerText, paramStartBuild, paramText,
	paramTextRead, placeBuild, templateIsPaused, templateNewReasonGet,
} from './service-format.js';
import { templateLabelGet } from './ServiceNav.js';

// What opens over the console: the menu of a thing (its ⋯ and a right click), and the dialogs: the
// one field an instance is renamed with, the question before it is removed, enabled or disabled,
// what an api declares, a call of an api with its answer, who may use a template, the question
// before a template is paused or made active again, the log of a job.
// A form is never part of a place: it opens here, from the thing it is about. The frame of a dialog,
// the form of one field, the question before a removal and the log of an action are those of every
// console (remote-console: RemoteDialog.jsx); here: what a backend service subsystem offers.

const LIST_LIMIT = 200;
const COUNT_MAX = 1000;
// how long the subsystem lets the note of a state be
const STATE_NOTE_LENGTH_MAX = 400;

// ------------------------------------------------------------------------------- menus

export function ServiceMenu({ store, go }) {
	return <RemoteMenu store={store} go={go} build={menuBuild} />;
}

function menuBuild(store, menu, go) {
	if (menu.kind === 'template') {
		const template = store.templateGet(menu.id);
		const newReason = templateNewReasonGet(template);
		const isPaused = templateIsPaused(template);
		return {
			itemList: [
				docMenuEntryBuild('open', FolderOpen, 'Open'),
				docMenuEntryBuild('new', Plus, 'New instance', { reason: newReason, title: 'Made at once, named by the subsystem, and opened' }),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('use', Users, 'Who may use it…', { reason: store.systemReason }),
				docMenuEntryBuild('state', isPaused ? CirclePlay : CirclePause, isPaused ? 'Make active…' : 'Pause…', { reason: store.systemReason, title: isPaused ? 'The calls of its instances are answered again' : 'The calls of its instances are refused, for every account' }),
			],
			act: {
				state: () => store.dialogOpen({ kind: 'templateState', templateId: menu.id, state: isPaused ? TEMPLATE_STATE_ACTIVE : TEMPLATE_STATE_PAUSED }),
				open: () => go(placeBuild('template', menu.id)),
				new: async () => {
					const result = await store.instanceCreate(template);
					if (result.code === 0 && result.data?.instance?.serviceId) go(placeBuild('instance', result.data.instance.serviceId));
				},
				use: () => store.dialogOpen({ kind: 'use', templateId: menu.id }),
			},
		};
	}
	if (menu.kind === 'instance') {
		const instance = store.instanceGet(menu.id);
		const isEnabled = instance?.isEnabled !== false;
		return {
			itemList: [
				...(menu.isOpenLeftOut ? [] : [docMenuEntryBuild('open', FolderOpen, 'Open')]),
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuEntryBuild('enable', isEnabled ? PowerOff : Power, isEnabled ? 'Disable…' : 'Enable…', { title: isEnabled ? 'Its provider stops what it runs, and its calls are refused' : 'Its calls are answered again' }),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { isDanger: true }),
			],
			act: {
				open: () => go(placeBuild('instance', menu.id)),
				rename: () => store.dialogOpen({ kind: 'rename', serviceId: menu.id, name: instance?.name ?? '' }),
				enable: () => store.dialogOpen({ kind: 'enable', serviceId: menu.id, isEnabled: !isEnabled, label: instance?.name ?? '' }),
				remove: () => store.dialogOpen({ kind: 'remove', serviceId: menu.id, label: instance?.name ?? '' }),
			},
		};
	}
	if (menu.kind === 'infra') {
		// an infra name is routed to one of the instances providing it, or back by the subsystem
		const infra = store.infraGet(menu.id);
		const providerList = infra?.providerList ?? [];
		return {
			itemList: [
				...providerList.map((one) => docMenuEntryBuild(`to:${one.serviceId}`, Route, `Route to ${one.name}`, {
					reason: infra.isRouteExplicit && infra.serviceId === one.serviceId ? 'It is routed there by you' : one.status && one.status !== 'ready' ? 'This instance is not ready' : '',
				})),
				...(providerList.length ? [docMenuSeparatorBuild('rule')] : []),
				docMenuEntryBuild('default', Undo2, 'Let the subsystem route it', { reason: infra?.isRouteExplicit ? '' : 'The subsystem routes it already', title: 'A ready instance, one you made before one the subsystem made, the oldest first' }),
			],
			act: {
				...Object.fromEntries(providerList.map((one) => [`to:${one.serviceId}`, () => void store.infraRouteSet(menu.id, one.serviceId)])),
				default: () => void store.infraRouteSet(menu.id, ''),
			},
		};
	}
	return { itemList: [], act: {} };
}

// ----------------------------------------------------------------------------- dialogs

export const ServiceDialog = observer(function ServiceDialog({ store, go }) {
	const { dialog } = store;
	const kind = dialog?.kind ?? '';
	return (
		<>
			<RemotePopup panelId="remoteServiceRename" title="Rename" isOpen={kind === 'rename'} onClose={store.dialogClose}>
				<RenameForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteServiceRemove" title="Remove" isOpen={kind === 'remove'} onClose={store.dialogClose}>
				<RemoveForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteServiceEnable" title={dialog?.isEnabled ? 'Enable' : 'Disable'} isOpen={kind === 'enable'} onClose={store.dialogClose}>
				<EnableForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteServiceUse" title="Who may use it" isOpen={kind === 'use'} onClose={store.dialogClose} isWide>
				<UseForm store={store} templateId={dialog?.templateId} />
			</RemotePopup>
			<RemotePopup panelId="remoteServiceTemplateState" title={dialog?.state === TEMPLATE_STATE_PAUSED ? 'Pause' : 'Make active'} isOpen={kind === 'templateState'} onClose={store.dialogClose}>
				<TemplateStateForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteServiceApi" title={kind === 'apiDetail' ? dialog.apiName : 'Api'} isOpen={kind === 'apiDetail'} onClose={store.dialogClose} isWide>
				<ApiDetail api={apiOf(store.templateGet(dialog?.templateId), dialog?.apiName)} />
			</RemotePopup>
			<RemotePopup panelId="remoteServiceApiTry" title={kind === 'apiTry' ? `Call ${dialog.apiName}` : 'Call an api'} isOpen={kind === 'apiTry'} onClose={store.dialogClose} isWide>
				<ApiTry store={store} dialog={dialog} />
			</RemotePopup>
			<ActionLogPopup store={store} go={go} panelId="remoteServiceAction" />
		</>
	);
});

const apiOf = (template, apiName) => (template?.expose?.apiList ?? []).find((one) => one.name === apiName);

const RenameForm = observer(function RenameForm({ store, dialog }) {
	return (
		<FieldForm
			label="Name" valueStart={dialog.name} actionLabel="Rename" onCancel={store.dialogClose}
			note="A name of its own among your instances. A page that names the instance names it by its id, which stays."
			onSubmit={async (name) => {
				const result = await store.instanceRename(dialog.serviceId, name);
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
});

function RemoveForm({ store, dialog, go }) {
	return (
		<ConfirmForm
			what={<>Remove <b>{dialog.label}</b>?</>} onCancel={store.dialogClose}
			says="Its provider is asked to let go of everything first: what the instance runs is stopped, and what it kept is removed. When the provider does not let go, the instance stays, and says why."
			onConfirm={async () => {
				const result = await store.instanceDelete(dialog.serviceId);
				if (result.code === 0) {
					store.dialogClose();
					go(placeBuild('instance'));
				}
				return result;
			}}
		/>
	);
}

function EnableForm({ store, dialog }) {
	const isEnabled = dialog.isEnabled === true;
	return (
		<ConfirmForm
			what={isEnabled ? <>Enable <b>{dialog.label}</b>?</> : <>Disable <b>{dialog.label}</b>?</>}
			says={isEnabled
				? 'Its calls are answered again. Its provider is told that it starts.'
				: 'Its provider stops what the instance runs: nothing that costs is left running. Its calls are refused until it is enabled again. What it keeps stays.'}
			actionLabel={isEnabled ? 'Enable' : 'Disable'} busyLabel={isEnabled ? 'Enabling' : 'Disabling'} isDanger={false} onCancel={store.dialogClose}
			onConfirm={async () => {
				const result = await store.instanceEnableSet(dialog.serviceId, isEnabled);
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

// the question before a template goes to its other state, with why, which is optional: pausing
// refuses the calls of every instance of it, of every account, so it is asked first; the note is
// said to whoever is refused meanwhile, and kept with the state
const TemplateStateForm = observer(function TemplateStateForm({ store, dialog }) {
	const [note, noteSet] = useState('');
	const isPausing = dialog.state === TEMPLATE_STATE_PAUSED;
	const label = templateLabelGet(store.templateGet(dialog.templateId)) || 'this template';
	return (
		<ConfirmForm
			what={isPausing ? <>Pause <b>{label}</b>?</> : <>Make <b>{label}</b> active again?</>}
			says={TEMPLATE_STATE_BY_ID[dialog.state]?.says}
			actionLabel={isPausing ? 'Pause' : 'Make active'} busyLabel={isPausing ? 'Pausing' : 'Making active'} isDanger={isPausing} onCancel={store.dialogClose}
			onConfirm={async () => {
				const result = await store.templateStateSet(dialog.templateId, dialog.state, note.trim());
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Why</span>
				<input
					className="doc-auth-input" value={note} maxLength={STATE_NOTE_LENGTH_MAX} spellCheck={false} autoComplete="off"
					placeholder={isPausing ? 'optional: said with every call refused meanwhile' : 'optional: kept with its state'} onChange={(event) => noteSet(event.target.value)}
				/>
			</label>
		</ConfirmForm>
	);
});

// who may make an instance of a template, and how many one account holds. who is listed is read
// first (the listing of the console does not hold it): the form opens on what is kept
const UseForm = observer(function UseForm({ store, templateId }) {
	const template = store.templateGet(templateId);
	const read = store.templateWholeGet(templateId);
	if (!template) return null;
	if (read?.state === 'error') return <div className="doc-note" data-error>{read.message}</div>;
	if (!read?.template) return <div className="doc-status">Reading who is listed</div>;
	return <UseFormDraft store={store} template={template} use={read.template.use ?? {}} />;
});

// the form itself: a draft, written once
const UseFormDraft = observer(function UseFormDraft({ store, template, use }) {
	const templateId = template.templateId;
	const [draft, draftSet] = useState(() => ({
		audience: use.audience ?? 'none', nameList: [...(use.nameList ?? [])], roleList: [...(use.roleList ?? [])],
		instanceCountMax: Number(use.instanceCountMax) || 1,
	}));
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const isSingle = template.expose?.instance?.mode === 'single';
	const isMember = draft.audience === 'member';
	const isChanged = JSON.stringify(draft) !== JSON.stringify({ audience: use.audience ?? 'none', nameList: use.nameList ?? [], roleList: use.roleList ?? [], instanceCountMax: Number(use.instanceCountMax) || 1 });
	const set = (patch) => { draftSet({ ...draft, ...patch }); stateSet({ isBusy: false, message: '' }); };
	const save = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await store.templateUseSet(templateId, draft);
		if (result.code === 0) store.dialogClose();
		else stateSet({ isBusy: false, message: result.message });
	};
	return (
		<div className="doc-auth-form remote-service-use">
			<div className="doc-console-wrap">Who may make an instance of <b>{templateLabelGet(template)}</b></div>
			<div>
				<SegmentedControl
					data={{ valueSelected: draft.audience, segList: AUDIENCE_LIST.map((one) => ({ value: one.id, label: one.label })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') set({ audience: eventData.valueSelected }); }}
				/>
			</div>
			<div className="doc-auth-note">{AUDIENCE_BY_ID[draft.audience]?.says} An allowance of one account comes over it: an account admin gives one account a template, or another number of instances.</div>
			<FactGrid isSingle>
				<Fact label="Instances one account may hold" title={isSingle ? 'Its script says single: one instance per account, whatever is said here' : 'how many instances of this template one account holds at a time; an allowance of an account says its own number'}>
					{isSingle
						? <span className="doc-console-cell-sub">1 · the template is one per account</span>
						: <NumValue data={{ value: draft.instanceCountMax }} config={{ min: 1, max: COUNT_MAX, step: 1, align: 'right' }} onEvent={(eventType, eventData) => { if (eventType === 'valueChangeAttempt') set({ instanceCountMax: Number(eventData.value) }); }} />}
				</Fact>
			</FactGrid>
			<div className="remote-service-use-pair" data-muted={isMember ? undefined : ''}>
				<RemoteNameList
					title="People" says={isMember ? 'each by a user name, an email or a user id' : 'counted while Listed is chosen'} list={draft.nameList} limit={LIST_LIMIT} countOther={draft.roleList.length}
					placeholder="user name, email or user id" word="account" onSet={(list) => set({ nameList: list })}
				/>
				<RemoteNameList
					title="Roles" says={isMember ? 'an account holding one of them may use it' : 'counted while Listed is chosen'} list={draft.roleList} limit={LIST_LIMIT} countOther={draft.nameList.length}
					placeholder="a role of the identity provider" word="role" onSet={(list) => set({ roleList: list })}
				/>
			</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="button" className="doc-button" data-primary disabled={!isChanged || state.isBusy} title={isChanged ? 'Write who may use it, once' : 'Nothing is changed'} onClick={() => void save()}>{state.isBusy ? 'Saving' : 'Save'}</button>
			</div>
		</div>
	);
});

// what one api declares: what it is for, who may call it, its parameters with their types and
// defaults, what it answers
function ApiDetail({ api }) {
	if (!api) return <div className="doc-note">This api is no longer declared.</div>;
	const paramList = api.paramList ?? [];
	return (
		<div className="doc-console-detail">
			<div className="doc-console-detail-head">
				<span className="doc-console-name">{api.name}</span>
				<span className="doc-console-cell-sub">{api.kind === 'command' ? 'a command: it changes what the instance holds' : 'a query: it only reads'}</span>
			</div>
			{api.description ? <div className="doc-note">{api.description}</div> : null}
			<FactGrid>
				<Fact label="Answers" title={api.execution === 'async' ? 'async' : 'sync'}>{api.execution === 'async' ? 'its job, at once' : 'when it is done'}</Fact>
				<Fact label="Answered to" title="page: an account signed in. service: another instance. subsystem. public: anybody, without an account">{callerText(api.callerKindList)}</Fact>
				<Fact label="Answered for" title="instance: the instance a call names. account: the account behind the call, whether or not it holds an instance; asked by the name of the template">{api.scope === 'account' ? 'the account, whatever instances it holds' : 'one instance'}</Fact>
				<Fact label="Answers with">{api.result?.schema?.type ?? 'nothing'}{api.result?.description ? ` · ${api.result.description}` : ''}</Fact>
			</FactGrid>
			<div className="doc-console-log">
				{paramList.length === 0 ? <div className="doc-console-log-item"><span className="doc-console-cell-sub">It takes no parameter.</span></div> : null}
				{paramList.map((param) => (
					<div key={param.name} className="doc-console-log-item">
						<span className="doc-console-cell-main">{paramText(param)}{param.isRequired ? ' · required' : ''}</span>
						<span className="doc-console-cell-sub">{param.description}</span>
					</div>
				))}
			</div>
		</div>
	);
}

// one api of an instance called as the account signed in: its parameters typed as json, its answer
// shown as it is. json is code, so both are in the face of code; nothing else of the console is
const ApiTry = observer(function ApiTry({ store, dialog }) {
	const instance = store.instanceGet(dialog.serviceId);
	const api = apiOf(store.templateOfInstanceGet(instance), dialog.apiName);
	const [text, textSet] = useState(() => JSON.stringify(paramStartBuild(api), null, 2));
	const [state, stateSet] = useState({ isBusy: false, message: '', answer: null });
	if (!instance || !api) return <div className="doc-note">This api is no longer declared.</div>;
	const reason = apiCallReasonGet(instance, api, dialog.isCallable);
	const call = async () => {
		const read = paramTextRead(text);
		if (read.code !== 0) return stateSet({ isBusy: false, message: read.message, answer: state.answer });
		stateSet({ isBusy: true, message: '', answer: state.answer });
		const result = await store.apiTry(dialog.serviceId, api.name, read.data);
		return stateSet({ isBusy: false, message: '', answer: result });
	};
	return (
		<div className="doc-console-detail">
			<div className="doc-console-detail-head">
				<span className="doc-console-name">{api.name}</span>
				<span className="doc-console-cell-sub">of {instance.name}{api.kind === 'command' ? ' · it changes what the instance holds' : ''}</span>
			</div>
			{api.description ? <div className="doc-note">{api.description}</div> : null}
			<textarea className="doc-console-code remote-service-code-input" value={text} spellCheck={false} autoComplete="off" aria-label="The parameters, as json" onChange={(event) => textSet(event.target.value)} />
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Call it as you, with these parameters'} onClick={() => void call()}>
					<CirclePlay size={12} aria-hidden="true" /><span>{state.isBusy ? 'Calling' : 'Call'}</span>
				</button>
				<span className="doc-note" data-error={state.message ? '' : undefined}>{state.message || reason || (api.paramList ?? []).map(paramText).join(', ') || 'It takes no parameter.'}</span>
			</div>
			<pre className="doc-console-code" data-error={state.answer && state.answer.code !== 0 ? '' : undefined}>{state.answer ? JSON.stringify(state.answer, null, 2) : 'The answer of the call is shown here: { code, message, data }.'}</pre>
		</div>
	);
});
