import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { DocMenu, docMenuEntryBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { DocTable } from '../../../../main/comp-doc/kit/DocTable.jsx';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import { Check, KeyRound, LoaderCircle, Plus, SquareCheck, Trash2 } from '../../../../main/frontend/UICommon.js';
import { AGENT_KEY_CHOICE_BROWSER, agentKeyChoiceOwn } from './AgentServiceStore.js';
import { AGENT_KEY_KEEP_SEG_LIST, agentKeyGroupModelTextGet, agentKeyProviderLabelGet } from './agent-service-view.js';
import { aiWord as w } from '../word/ai-word.js';
import './AgentService.css';

// The keys of a person, in one dialog (../../doc/README.md#where-the-key-lives): everything a
// model may be asked with, by where it is kept, each section saying what it is.
//
//   This browser           a key of the person's own, held here alone: pasted (a draft, saved once),
//                          kept for this tab or this browser, forgotten. no server keeps it
//   Kept at the service    the keys the account keeps at the service, for its use alone: each by
//                          its name, its provider, its two ends; one per provider is the default.
//                          added by a form saved once; made default, chosen for this tab or removed
//                          from the ⋯ of its row (removing asks first)
//   Shared key groups      the groups of keys of whoever runs the backend opened to the account, and
//                          the models they give: read here, never a key of them
//
// A harness that keeps no keys (AgentServiceStore.isKeyListOffered) has the first section alone.
// What was typed of a key goes to the store of the service as the secret of one call: this dialog
// keeps it in a field until it is saved or dropped, and nothing draws it whole.
//
//   data.store     the store of the service (AgentServiceStore)
//   config.isOpen, config.sectionFocus ('browser' | 'service'), config.isAddOpen   how it opens
//   onEvent        ('close'), ('keyChange', { isHeld, keep, choice })

// what each section says of itself: read when it is drawn, in the language shown then
const keyInfoTextGet = () => w('A key held by this browser goes with each request that asks the model, and no server keeps it.');
const serviceInfoTextGet = () => w('A key kept at the service is kept there for your account alone: the page never reads it again, it shows its two ends.');
const groupInfoTextGet = () => w('Keys of whoever runs the backend, opened to your account: read here, never shown. What is asked with them counts against what your account may use in a month.');

export const AgentKeyDialog = observer(function AgentKeyDialog({ data = {}, config = {}, onEvent }) {
	const store = data.store;
	if (!store || !config.isOpen) return null;
	return (
		<PanelPopup panelId="aiAgentKeys" title={w('Keys')} isOpen onClose={() => onEvent?.('close')} className="ai-agent-key-dialog" bodyClassName="ai-agent-key-body">
			<AgentKeyBrowserSection store={store} isFocused={config.sectionFocus === 'browser'} onEvent={onEvent} />
			{store.isKeyListOffered ? (
				<>
					<AgentKeyServiceSection store={store} isAddOpenInitial={config.isAddOpen === true} onEvent={onEvent} />
					<AgentKeyGroupSection store={store} />
				</>
			) : (
				<section className="ai-agent-key-section">
					<p className="doc-note">{store.keyNote || w('This service keeps no keys: a key of your own is held by this browser alone.')}</p>
				</section>
			)}
		</PanelPopup>
	);
});

function SectionHead({ title, says, children }) {
	return (
		<div className="ai-agent-key-section-head">
			<span className="ai-agent-key-section-title">{title}</span>
			<span className="ai-agent-key-section-says">{says}</span>
			{children ? <span className="ai-agent-key-section-act">{children}</span> : null}
		</div>
	);
}

// what is chosen for this tab, in the row of what is chosen
function ChosenMark() {
	return <span className="doc-badge-outline" data-primary="" title={w('This tab asks the model with it')}>{w('chosen')}</span>;
}

// ---------------------------------------------------------------------------- this browser

const AgentKeyBrowserSection = observer(function AgentKeyBrowserSection({ store, isFocused, onEvent }) {
	const [draft, draftSet] = useState('');
	const inputRef = useRef(null);
	// the switch of where a key is kept measures its segments as it is drawn: drawn once the dialog stands
	const [isPlaced, isPlacedSet] = useState(false);
	useEffect(() => { isPlacedSet(true); }, []);
	useEffect(() => { if (isFocused) inputRef.current?.focus({ preventScroll: true }); }, [isFocused]);
	const save = () => {
		if (draft.trim() === '') return;
		store.keySet(draft);
		draftSet('');
		onEvent?.('keyChange', { isHeld: true, keep: store.keyKeep, choice: store.keyChoice });
	};
	const isChosen = store.keyChoiceEffective === AGENT_KEY_CHOICE_BROWSER;
	return (
		<section className="ai-agent-key-section">
			<SectionHead title={w('This browser')} says={keyInfoTextGet()} />
			{store.apiKey ? (
				<div className="ai-agent-key-row">
					<KeyRound className="ai-agent-key-row-icon" size={13} aria-hidden="true" />
					<span className="ai-agent-key-hint" title={w('The key held: its two ends, never the whole')}>{store.keyHint}</span>
					{isChosen ? <ChosenMark /> : (
						<button type="button" className="doc-button" title={w('Ask the model with this key in this tab')} onClick={() => { store.keyChoiceSet(AGENT_KEY_CHOICE_BROWSER); onEvent?.('keyChange', { isHeld: true, keep: store.keyKeep, choice: store.keyChoice }); }}>{w('Ask with it')}</button>
					)}
					<span className="doc-console-grow" />
					<span className="ai-agent-key-keep" title={w('Where the key is kept. The other moves it there')}>
						{isPlaced ? <SegmentedControl
							data={{ valueSelected: store.keyKeep, segList: AGENT_KEY_KEEP_SEG_LIST.map((one) => ({ value: one.value, labelText: <span title={w(one.title)}>{w(one.label)}</span> })) }}
							config={{ widthModeSegment: 'auto' }}
							onEvent={(eventType, eventData) => {
								if (eventType !== 'valueSelectedChange') return;
								store.keyKeepSet(eventData.valueSelected);
								onEvent?.('keyChange', { isHeld: true, keep: store.keyKeep, choice: store.keyChoice });
							}}
						/> : null}
					</span>
					<button type="button" className="doc-button" data-danger="" title={w('Forget the key: it is taken out of where it is kept')} onClick={() => { store.keyForget(); onEvent?.('keyChange', { isHeld: false, keep: store.keyKeep, choice: store.keyChoice }); }}>{w('Forget')}</button>
				</div>
			) : (
				<div className="ai-agent-key-row">
					<KeyRound className="ai-agent-key-row-icon" size={13} aria-hidden="true" />
					<input
						ref={inputRef}
						className="doc-auth-input ai-agent-key-input"
						type="password"
						value={draft}
						placeholder={w('Paste a key of your own')}
						aria-label={w('A key of your own, held by this browser')}
						autoComplete="off"
						spellCheck={false}
						onChange={(event) => draftSet(event.target.value)}
						onKeyDown={(event) => {
							if (event.nativeEvent?.isComposing) return;
							if (event.key === 'Enter') {
								event.preventDefault();
								save();
							} else if (event.key === 'Escape' && draft !== '') {
								event.preventDefault();
								event.stopPropagation();
								draftSet('');
							}
						}}
					/>
					<button type="button" className="doc-button" data-primary="" disabled={draft.trim() === ''} title={draft.trim() === '' ? w('Paste a key first') : w('Keep this key, for this tab (Enter)')} onClick={save}>{w('Save')}</button>
					<button type="button" className="doc-button" disabled={draft === ''} title={draft === '' ? w('Nothing is typed') : w('Drop what was typed (Escape)')} onClick={() => draftSet('')}>{w('Cancel')}</button>
				</div>
			)}
		</section>
	);
});

// ------------------------------------------------------------------ kept at the service

const KEY_FORM_EMPTY = { label: '', provider: '', apiKey: '', isDefault: false };

const AgentKeyServiceSection = observer(function AgentKeyServiceSection({ store, isAddOpenInitial, onEvent }) {
	const [isAddOpen, isAddOpenSet] = useState(isAddOpenInitial);
	const [form, formSet] = useState(KEY_FORM_EMPTY);
	const [isBusy, isBusySet] = useState(false);
	const [says, saysSet] = useState({ text: '', isError: false });
	const [menu, menuSet] = useState(null);
	const [removeKey, removeKeySet] = useState(null);
	const providerList = store.keyProviderList;
	const providerOfForm = form.provider || providerList[0]?.name || '';
	const labelOfProvider = (name) => agentKeyProviderLabelGet(providerList, name);

	const addWhy = isBusy ? w('The service is asked: wait for its answer')
		: providerList.length === 0 ? w('The service names no provider a key may be for')
			: form.label.trim() === '' ? w('Give the key a name first')
				: form.apiKey.trim() === '' ? w('Paste the key first') : '';
	const add = async () => {
		if (addWhy) return;
		isBusySet(true);
		const result = await store.keyAdd({ label: form.label, provider: providerOfForm, apiKey: form.apiKey, isDefault: form.isDefault });
		isBusySet(false);
		if (result.code === 0) {
			formSet(KEY_FORM_EMPTY);
			isAddOpenSet(false);
			saysSet({ text: w('Kept at the service: {name}.', { name: form.label.trim() }), isError: false });
			onEvent?.('keyChange', { isHeld: Boolean(store.apiKey), keep: store.keyKeep, choice: store.keyChoice });
		} else saysSet({ text: w('Not kept: {message}', { message: result.message }), isError: true });
	};
	const change = async (run, doneText) => {
		isBusySet(true);
		const result = await run();
		isBusySet(false);
		saysSet(result.code === 0 ? { text: doneText, isError: false } : { text: result.message || w('The service refused it'), isError: true });
		return result;
	};

	const columnList = [
		{
			id: 'label', label: w('Name'), width: 190, render: (key) => (
				<span className="ai-agent-key-cell-name">
					<span className="ai-agent-key-cell-text" title={key.label}>{key.label || w('a key')}</span>
					{key.isDefault ? <span className="doc-badge-outline" title={w('The default key for {provider}: what a call asks with when nothing else is chosen', { provider: labelOfProvider(key.provider) })}>{w('default')}</span> : null}
					{store.keyChoiceEffective === agentKeyChoiceOwn(key.keyId) ? <ChosenMark /> : null}
				</span>
			),
		},
		{ id: 'provider', label: w('For'), width: 150, render: (key) => <span className="ai-agent-key-cell-text" title={key.provider}>{labelOfProvider(key.provider)}</span> },
		{ id: 'hint', label: w('Key'), width: 150, render: (key) => <span className="ai-agent-key-hint" title={w('Its two ends: the service never answers the whole')}>{key.hint || '—'}</span> },
	];
	const menuItemList = (key) => [
		docMenuEntryBuild('choose', Check, w('Ask with it in this tab'), { reason: store.keyChoiceEffective === agentKeyChoiceOwn(key.keyId) ? w('it is the key of this tab already') : '' }),
		docMenuEntryBuild('default', SquareCheck, w('Make it the default'), { reason: key.isDefault ? w('it is the default for {provider} already', { provider: labelOfProvider(key.provider) }) : isBusy ? w('the service is asked') : '', title: w('What a call asks with when nothing else is chosen, for this provider') }),
		docMenuEntryBuild('remove', Trash2, w('Remove…'), { isDanger: true, reason: isBusy ? w('the service is asked') : '' }),
	];
	return (
		<section className="ai-agent-key-section">
			<SectionHead title={w('Kept at the service')} says={serviceInfoTextGet()}>
				<button type="button" className="doc-button" disabled={isAddOpen} title={isAddOpen ? w('The form is open below') : w('A key kept at the service, for your account alone')} onClick={() => isAddOpenSet(true)}>
					<Plus size={12} aria-hidden="true" />{w('Add a key')}
				</button>
			</SectionHead>
			<DocTable
				tableId="ai-agent-keys"
				columnList={columnList}
				rowList={store.keyList}
				rowIdGet={(key) => key.keyId}
				rowIdChosen=""
				onRowMenu={(key, point) => menuSet({ key, point })}
				emptyText={store.keyListStatus === 'loading' ? w('Asking the service…') : store.keyListStatus === 'error' ? w('The keys were not read: {message}', { message: store.keyListMessage }) : w('You keep no key at the service.')}
			/>
			{menu ? (
				<DocMenu point={menu.point} itemList={menuItemList(menu.key)} minWidth={200} onClose={() => menuSet(null)}
					onChoose={(id) => {
						const key = menu.key;
						menuSet(null);
						if (id === 'choose') {
							store.keyChoiceSet(agentKeyChoiceOwn(key.keyId));
							onEvent?.('keyChange', { isHeld: Boolean(store.apiKey), keep: store.keyKeep, choice: store.keyChoice });
						} else if (id === 'default') void change(() => store.keyDefaultSet(key.keyId), w('{name} is the default for {provider}.', { name: key.label, provider: labelOfProvider(key.provider) }));
						else if (id === 'remove') removeKeySet(key);
					}} />
			) : null}
			{isAddOpen ? (
				<form className="ai-agent-key-form" onSubmit={(event) => { event.preventDefault(); void add(); }}>
					<label className="ai-agent-key-field">
						<span className="ai-agent-key-field-label">{w('Name')}</span>
						<input className="doc-auth-input" value={form.label} placeholder={w('work, home…')} maxLength={120} autoComplete="off" onChange={(event) => formSet({ ...form, label: event.target.value })} />
					</label>
					<label className="ai-agent-key-field">
						<span className="ai-agent-key-field-label">{w('For')}</span>
						{providerList.length > 1 ? (
							<select className="doc-auth-input" value={providerOfForm} onChange={(event) => formSet({ ...form, provider: event.target.value })}>
								{providerList.map((one) => <option key={one.name} value={one.name}>{one.label || one.name}</option>)}
							</select>
						) : <span className="ai-agent-key-field-value">{providerList[0] ? labelOfProvider(providerList[0].name) : w('no provider')}</span>}
					</label>
					<label className="ai-agent-key-field">
						<span className="ai-agent-key-field-label">{w('Key')}</span>
						<input className="doc-auth-input" type="password" value={form.apiKey} placeholder={w('Paste the key')} autoComplete="off" spellCheck={false} onChange={(event) => formSet({ ...form, apiKey: event.target.value })} />
					</label>
					<label className="ai-agent-key-field ai-agent-key-field-check" title={w('What a call asks with when nothing else is chosen, for this provider. The first key of a provider is its default anyway')}>
						<input type="checkbox" checked={form.isDefault} onChange={(event) => formSet({ ...form, isDefault: event.target.checked })} />
						<span>{w('The default for its provider')}</span>
					</label>
					<div className="ai-agent-key-form-act">
						<button type="submit" className="doc-button" data-primary="" disabled={Boolean(addWhy)} title={addWhy || w('Keep the key at the service')}>
							{isBusy ? <LoaderCircle className="doc-spin" size={12} aria-hidden="true" /> : null}{w('Save')}
						</button>
						<button type="button" className="doc-button" disabled={isBusy} title={isBusy ? w('The service is asked: wait for its answer') : w('Drop what was typed')} onClick={() => { formSet(KEY_FORM_EMPTY); isAddOpenSet(false); }}>{w('Cancel')}</button>
					</div>
				</form>
			) : null}
			<div className="ai-agent-key-foot">
				{removeKey ? (
					<>
						<span className="ai-agent-key-foot-text" data-ask="">{removeKey.label ? w('Remove the key {name}? The service forgets it, and it asks nothing any more.', { name: removeKey.label }) : w('Remove the key without a name? The service forgets it, and it asks nothing any more.')}</span>
						<button type="button" className="doc-button" data-danger="" disabled={isBusy} title={isBusy ? w('The service is asked: wait for its answer') : undefined}
							onClick={async () => {
								const key = removeKey;
								const result = await change(() => store.keyRemove(key.keyId), w('Removed: {name}.', { name: key.label }));
								if (result.code === 0) removeKeySet(null);
							}}>{w('Remove')}</button>
						<button type="button" className="doc-button" disabled={isBusy} onClick={() => removeKeySet(null)}>{w('Cancel')}</button>
					</>
				) : (
					<span className="ai-agent-key-foot-text" data-error={says.isError ? '' : undefined}>{says.text || (store.keyList.length ? w('The ⋯ of a key: ask with it in this tab, make it the default, remove it.') : '')}</span>
				)}
			</div>
		</section>
	);
});

// ------------------------------------------------------------------------ shared key groups

const AgentKeyGroupSection = observer(function AgentKeyGroupSection({ store }) {
	const columnList = [
		{ id: 'label', label: w('Group'), width: 170, render: (group) => <span className="ai-agent-key-cell-name"><span className="ai-agent-key-cell-text" title={group.label}>{group.label || w('a group')}</span></span> },
		{ id: 'model', label: w('Gives'), width: 240, render: (group) => { const text = agentKeyGroupModelTextGet(group, store.modelList); return <span className="ai-agent-key-cell-text" title={text}>{text}</span>; } },
		{ id: 'note', label: w('Note'), width: 200, render: (group) => <span className="ai-agent-key-cell-text" data-muted="" title={group.note || ''}>{group.note || '—'}</span> },
	];
	return (
		<section className="ai-agent-key-section">
			<SectionHead title={w('Shared key groups')} says={groupInfoTextGet()} />
			<DocTable
				tableId="ai-agent-key-groups"
				columnList={columnList}
				rowList={store.keyGroupList}
				rowIdGet={(group) => group.groupId}
				rowIdChosen=""
				emptyText={store.keyListStatus === 'loading' ? w('Asking the service…') : w('No key group is opened to your account.')}
			/>
		</section>
	);
});
