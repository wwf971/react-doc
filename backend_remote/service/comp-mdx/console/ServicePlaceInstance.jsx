import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Activity, RotateCcw, Save } from 'lucide-react';
import { NumValue, SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { RowMenuButton } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { HEALTH_TONE_BY_ID, KIND_LABEL_BY_ID, apiIsPageCallable, configValueRead, countText, instancePauseSays, placeBuild, templateStateText } from './service-format.js';
import { ManageView } from './ServiceManage.jsx';
import { panelDefineGet } from './ServiceModule.js';
import { templateLabelGet } from './ServiceNav.js';
import { ApiTable } from './ServicePlaceTemplate.jsx';
import { InstanceState } from './ServicePlaceTop.jsx';

// The place of one instance: what it is (its name, its state, what it was made of), then, one at a
// time, its settings (the config of the instance, changed as a draft and saved once), the apis of
// its template (a click calls one), its health (what its provider says it holds that costs now),
// and, where its service brings one, the panel the service manages an instance with (Manage:
// ServiceManage.jsx). Its state is a state, not a button: Enabled | Disabled, the one it is in
// marked, a click on the other asking first.

const VIEW_LIST = [
	{ value: 'setting', label: 'Settings' },
	{ value: 'api', label: 'Apis' },
	{ value: 'health', label: 'Health' },
];
// offered only for an instance whose template brings a module with a dashboard to manage it with
const VIEW_MANAGE = { value: 'manage', label: 'Manage' };
const ENABLE_LIST = [
	{ value: 'on', label: 'Enabled' },
	{ value: 'off', label: 'Disabled' },
];
// what is said after an infra name an instance uses, when no ready instance of the account provides it
const DEPENDENCY_STATE_TEXT = { unavailable: ' (unavailable)', notProvided: ' (not provided)' };
const BOOLEAN_LIST = [
	{ value: 'on', label: 'On' },
	{ value: 'off', label: 'Off' },
];

export const PlaceInstance = observer(function PlaceInstance({ store, go, serviceId }) {
	const instance = store.instanceGet(serviceId);
	const template = store.templateOfInstanceGet(instance);
	const panelDefine = panelDefineGet(template);
	const viewList = panelDefine ? [...VIEW_LIST, VIEW_MANAGE] : VIEW_LIST;
	const view = viewList.some((one) => one.value === store.instanceView) ? store.instanceView : 'setting';
	// the panel of the service is drawn once its view was opened, and kept while another view of
	// the same instance shows, so the reader finds it as it was left
	const [manageSeenId, manageSeenIdSet] = useState('');
	useEffect(() => {
		if (view === 'manage' && manageSeenId !== serviceId) manageSeenIdSet(serviceId);
	}, [view, serviceId, manageSeenId]);
	// the health is the provider's to say: asked once when its view is first opened
	useEffect(() => {
		if (instance && view === 'health' && !store.healthGet(serviceId)) void store.healthAsk(serviceId);
	}, [store, serviceId, view, Boolean(instance)]);  // eslint-disable-line react-hooks/exhaustive-deps
	if (!instance) return null;
	const pauseSays = instancePauseSays(instance, template);
	const health = store.healthGet(serviceId);
	const apiCount = (template?.expose?.apiList ?? []).length;
	const settingCount = (template?.expose?.configDefineList ?? []).length;
	const countByView = { setting: settingCount, api: apiCount };
	// the infra names it uses, each with whether an instance of the account provides it now
	const dependencyList = (instance.dependencyList ?? []).map((one) => ({ ...one, status: (instance.dependencyStatusList ?? []).find((status) => status.name === one.name)?.status ?? '' }));
	const enableAsk = (isEnabled) => store.dialogOpen({ kind: 'enable', serviceId, isEnabled, label: instance.name });
	return (
		<div className="doc-console-place">
			<PlaceHead title={instance.name} says={pauseSays || instance.description || instance.message}>
				<InstanceState instance={instance} />
				<SegmentedControl
					data={{ valueSelected: instance.isEnabled === false ? 'off' : 'on', segList: ENABLE_LIST }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => {
						const isEnabled = eventData?.valueSelected === 'on';
						if (eventType === 'valueSelectedChange' && isEnabled !== (instance.isEnabled !== false)) enableAsk(isEnabled);
					}}
				/>
				<RowMenuButton title="More of this instance" onOpen={(point) => store.menuOpen({ kind: 'instance', id: serviceId, point, isOpenLeftOut: true })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Made of" title={`the template ${instance.template?.name}`}>
					{template
						? <LinkButton title="Open the template it was made of" onClick={() => go(placeBuild('template', template.templateId))}>{templateLabelGet(template)}</LinkButton>
						: <span className="doc-console-cell-sub">{instance.template?.name || '—'}</span>}
				</Fact>
				<Fact label="Its template" title={`${pauseSays ? `${pauseSays} ` : ''}Made at the version ${instance.template?.versionId ?? ''}`}>{templateStateText(instance)}</Fact>
				<Fact label="Kind">{KIND_LABEL_BY_ID[instance.kind] ?? instance.kind}{instance.infraName ? ` · provides ${instance.infraName}` : ''}</Fact>
				<Fact label="Made">{timeTextDisplay(instance.timeCreated)}</Fact>
				{instance.provision?.mode === 'auto' ? <Fact label="Made by" title={`${instance.provision.requiredBy || 'an instance of yours'} requires ${instance.provision.infra}, and none of your instances provided it`}>the subsystem</Fact> : null}
				<Fact label="Changed">{instance.timeUpdated ? timeTextDisplay(instance.timeUpdated) : '—'}</Fact>
				{dependencyList.length ? (
					<Fact label="Uses" title="the infra names it uses, and whether one of your instances provides each">
						{dependencyList.map((one) => `${one.name}${DEPENDENCY_STATE_TEXT[one.status] ?? ''}`).join(', ')}
					</Fact>
				) : null}
				<Fact label="Health" title={health?.message || 'what its provider says of it: asked, never assumed'}>
					{health?.state === 'ready' && health.health
						? <StatusBadge status={health.health} tone={HEALTH_TONE_BY_ID[health.health] ?? 'plain'} title={health.message} />
						: <span className="doc-console-cell-sub">{health?.state === 'loading' ? 'asking' : health?.state === 'error' ? 'not answered' : 'not asked'}</span>}
				</Fact>
			</FactGrid>
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: viewList.map((one) => ({ value: one.value, label: countByView[one.value] === undefined ? one.label : `${one.label} ${countByView[one.value]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') store.instanceViewSet(eventData.valueSelected); }}
				/>
				{view === 'health' ? (
					<button type="button" className="doc-button" disabled={health?.state === 'loading'} title="Its provider is asked how the instance is, and what it holds that costs now" onClick={() => void store.healthAsk(serviceId)}>
						<Activity size={12} aria-hidden="true" /><span>{health ? 'Ask again' : 'Ask its health'}</span>
					</button>
				) : null}
				{view === 'health' && health?.timeAsked ? <span className="doc-console-section-says">asked {timeTextDisplay(new Date(health.timeAsked), { part: 'second', isYearShown: false })}{health.message ? ` · ${health.message}` : ''}</span> : null}
				{view === 'api' ? <span className="doc-console-section-says">A click calls an api of this instance, as you.</span> : null}
				{view === 'manage' ? <span className="doc-console-section-says" title={panelDefine.description}>The panel {templateLabelGet(template)} itself brings for an instance: what it keeps, and what is done with it.</span> : null}
			</SectionHead>
			{view === 'setting' ? <SettingView store={store} instance={instance} template={template} /> : null}
			{view === 'api' ? (
				<ApiTable
					store={store} tableId="instanceApi" template={template}
					emptyText={template ? 'Its template declares no api.' : 'Its template is no longer registered: its apis are not known, and its calls are refused.'}
					onOpen={(api) => store.dialogOpen({ kind: 'apiTry', serviceId, apiName: api.name, isCallable: apiIsPageCallable(api) })}
				/>
			) : null}
			{view === 'health' ? <HealthTable store={store} health={health} /> : null}
			{panelDefine && (view === 'manage' || manageSeenId === serviceId)
				? <ManageView key={serviceId} store={store} instance={instance} template={template} define={panelDefine} isShown={view === 'manage'} />
				: null}
		</div>
	);
});

// --------------------------------------------------------------------------- settings

// the config of an instance, a key a row: its name and what it is at the left, its value at the
// right, changed in its row. nothing is written until Save: the rows are a draft, and what differs
// from what the instance holds is said beside the buttons
const SettingView = observer(function SettingView({ store, instance, template }) {
	const defineList = template?.expose?.configDefineList ?? [];
	const draft = store.configDraftGet(instance);
	const changedKeyList = store.configChangedKeyListGet(instance);
	const isBusy = store.busyCount > 0;
	if (!template) {
		const entryList = Object.entries(instance.config ?? {});
		return (
			<div className="remote-service-setting">
				<div className="doc-note">Its template is no longer registered: its settings are shown as they are kept, and are not changed here.</div>
				<FactGrid isSingle>{entryList.map(([key, value]) => <Fact key={key} label={key}>{String(value)}</Fact>)}</FactGrid>
			</div>
		);
	}
	if (defineList.length === 0) return <div className="doc-console-table-empty">An instance of this template has no settings.</div>;
	return (
		<div className="remote-service-setting">
			<div className="doc-console-list remote-service-setting-list">
				{defineList.map((define) => (
					<div key={define.key} className="doc-console-list-row" data-changed={changedKeyList.includes(define.key) ? '' : undefined}>
						<span className="doc-console-cell-two">
							<span className="doc-console-cell-main">{define.key}</span>
							<span className="doc-console-cell-sub" title={define.description}>{define.description}</span>
						</span>
						<span className="remote-service-setting-value">
							<SettingValue define={define} value={draft[define.key]} isDisabled={isBusy} onSet={(value) => store.configDraftSet(instance, define.key, configValueRead(define, value))} />
						</span>
					</div>
				))}
			</div>
			<div className="doc-auth-button-row remote-service-setting-act">
				<button type="button" className="doc-button" data-primary disabled={changedKeyList.length === 0 || isBusy} title={changedKeyList.length ? 'Write the settings as they stand here, once' : 'Nothing is changed'} onClick={() => void store.configSave(instance)}>
					<Save size={12} aria-hidden="true" /><span>{isBusy && changedKeyList.length ? 'Saving' : 'Save'}</span>
				</button>
				<button type="button" className="doc-button" disabled={changedKeyList.length === 0 || isBusy} title={changedKeyList.length ? 'Back to what the instance holds' : 'Nothing is changed'} onClick={() => store.configDraftReset(instance.serviceId)}>
					<RotateCcw size={12} aria-hidden="true" /><span>Reset</span>
				</button>
				<span className="doc-note">{changedKeyList.length ? `${countText(changedKeyList.length, 'setting is', 'settings are')} changed and not saved: ${changedKeyList.join(', ')}` : 'Every call of the instance is handed its settings as they are then.'}</span>
			</div>
		</div>
	);
});

// one value of the settings by the type of its key: a text typed, a number dragged or typed, a
// switch between two states
function SettingValue({ define, value, isDisabled, onSet }) {
	if (define.type === 'boolean') {
		return (
			<SegmentedControl
				data={{ valueSelected: value === true ? 'on' : 'off', segList: BOOLEAN_LIST }} config={{ widthModeSegment: 'auto', isDisabled }}
				onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') onSet(eventData.valueSelected === 'on'); }}
			/>
		);
	}
	if (define.type === 'integer' || define.type === 'number') {
		return (
			<NumValue
				data={{ value: Number(value) || 0 }} config={{ step: define.type === 'integer' ? 1 : 0.1, align: 'right', isDisabled }}
				onEvent={(eventType, eventData) => { if (eventType === 'valueChangeAttempt') onSet(eventData.value); }}
			/>
		);
	}
	return <input className="doc-auth-input remote-service-setting-text" value={String(value ?? '')} disabled={isDisabled} spellCheck={false} autoComplete="off" aria-label={define.key} placeholder="empty" onChange={(event) => onSet(event.target.value)} />;
}

// ----------------------------------------------------------------------------- health

// what the provider of an instance says it holds that costs now: a machine it started, a queue
const HealthTable = observer(function HealthTable({ store, health }) {
	const columnList = [
		{ id: 'kind', label: 'It holds', width: 130, render: (one) => <CellText text={one.kind} /> },
		{ id: 'label', label: 'What', width: 260, render: (one) => <CellText text={one.label} /> },
		{ id: 'state', label: 'State', width: 120, render: (one) => <StatusBadge status={one.state} tone="plain" /> },
		{ id: 'time', label: 'Since', width: 130, render: (one) => <CellNumber text={timeShort(one.timeSince)} /> },
		{ id: 'note', label: 'Note', width: 360, render: (one) => <CellText text={one.note} isMuted /> },
	];
	const emptyText = !health || health.state === 'loading'
		? 'Asking its provider.'
		: health.state === 'error' ? `Its provider did not answer: ${health.message}` : 'It holds nothing that costs now.';
	return <RemoteTable store={store} tableId="instanceHealth" columnList={columnList} rowList={health?.resourceList ?? []} rowIdGet={(one) => `${one.kind}|${one.label}`} emptyText={emptyText} />;
});
