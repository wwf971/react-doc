import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Users } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { PlaceHead, SectionHead } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellText, CellTwoLine, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	KIND_LABEL_BY_ID, TEMPLATE_PAUSE_MEANS, TEMPLATE_STATE_BY_ID, TEMPLATE_STATE_LIST, apiIsPageCallable, callerText, modeText, paramListText, templatePauseSays, templateStateGet,
	placeBuild, usageText, useText,
} from './service-format.js';
import { ManageView } from './ServiceManage.jsx';
import { operatorPanelDefineGet } from './ServiceModule.js';
import { TEMPLATE_VIEW_LIST, templateLabelGet } from './ServiceNav.js';
import { InstanceTable, TemplateNewButton } from './ServicePlaceTop.jsx';

// The place of one template: what it is (its name, its kind, whether an account holds several
// instances of it, who may use it), then, one at a time, its apis as its script declares them, the
// keys of the config of an instance, and what the account made of it. What a template exposes is
// read from its provider when it is registered, so this place is the reference of the service.
// Its state is a state, not a button: Active | Paused, the one it is in marked, a click on the
// other asking first; it is whoever runs the backend's to change (the level system), and greyed
// with why for everybody else.
//
// Manage, where the module of the template declares a dashboard of the id operator: what the service
// keeps for every account (the key groups of the llm service), worked by whoever runs the backend in
// the panel the service brings. Another account reads why it is not theirs, in its place.

// the views are places below the template (ServiceNav.js: /template/{templateId}/{view}); Manage only
// where the module of the template declares the dashboard operator
const VIEW_LIST = TEMPLATE_VIEW_LIST.filter((one) => one.value !== 'manage');
const VIEW_MANAGE = TEMPLATE_VIEW_LIST.find((one) => one.value === 'manage');
const API_KIND_SAYS = { query: 'reads', command: 'changes' };
const STATE_SEG_LIST = TEMPLATE_STATE_LIST.map((one) => ({ value: one.id, label: one.label }));

// the apis of a template, as its script declares them. onOpen(api): what a click on one does (its
// declaration on a template, a call on an instance)
export const ApiTable = observer(function ApiTable({ store, tableId, template, onOpen, emptyText }) {
	const columnList = [
		{ id: 'name', label: 'Api', width: 230, render: (api) => <CellTwoLine main={api.name} sub={api.description} /> },
		{ id: 'kind', label: 'It', width: 80, render: (api) => <CellText text={API_KIND_SAYS[api.kind] ?? api.kind} isMuted title={api.kind === 'command' ? 'a command: it changes what the instance holds' : 'a query: it only reads'} /> },
		{ id: 'execution', label: 'Answers', width: 90, render: (api) => <CellText text={api.execution === 'async' ? 'as a job' : 'at once'} isMuted={api.execution !== 'async'} title={api.execution === 'async' ? 'async: the call answers its job, which says how it goes' : 'sync: the call answers when the api is done'} /> },
		{ id: 'caller', label: 'Answered to', width: 130, render: (api) => <CellText text={callerText(api.callerKindList)} isMuted={!apiIsPageCallable(api)} title="who may call it: page (an account signed in), service (another instance), subsystem, public (anybody, without an account)" /> },
		{ id: 'param', label: 'Parameters', width: 320, render: (api) => <CellText text={paramListText(api)} isMuted={!(api.paramList ?? []).length} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={template?.expose?.apiList ?? []} rowIdGet={(api) => api.name}
			emptyText={emptyText} onRowClick={onOpen}
		/>
	);
});

// the keys of the config of an instance, as the script of the template declares them
const ConfigKeyTable = observer(function ConfigKeyTable({ store, template }) {
	const columnList = [
		{ id: 'key', label: 'Key', width: 200, render: (define) => <CellText text={define.key} /> },
		{ id: 'type', label: 'Type', width: 90, render: (define) => <CellText text={define.type} isMuted /> },
		{ id: 'default', label: 'A new instance has', width: 170, render: (define) => <CellText text={valueText((template.config ?? {})[define.key] ?? define.default)} title="the initial config of the template, else the default of the key" /> },
		{ id: 'says', label: 'What it is', width: 420, render: (define) => <CellText text={define.description} isMuted={!define.description} /> },
	];
	return (
		<RemoteTable
			store={store} tableId="templateConfig" columnList={columnList} rowList={template.expose?.configDefineList ?? []} rowIdGet={(define) => define.key}
			emptyText="An instance of this template has no settings."
		/>
	);
});

// viewAt: the view the address names ('' none: the one shown last)
export const PlaceTemplate = observer(function PlaceTemplate({ store, go, templateId, viewAt = '' }) {
	const template = store.templateGet(templateId);
	const operatorDefine = operatorPanelDefineGet(template);
	const viewList = operatorDefine ? [...VIEW_LIST, VIEW_MANAGE] : VIEW_LIST;
	const viewWanted = viewAt || store.templateView;
	const view = viewList.some((one) => one.value === viewWanted) ? viewWanted : 'api';
	// the view the address names is the one shown next time the template is opened without one
	useEffect(() => { if (viewAt && viewAt !== store.templateView) store.templateViewSet(viewAt); }, [store, viewAt]);
	// the panel of the service is drawn once its view was opened, and kept while another view of the
	// same template shows, so the reader finds it as it was left
	const [manageSeenId, manageSeenIdSet] = useState('');
	useEffect(() => {
		if (view === 'manage' && manageSeenId !== templateId) manageSeenIdSet(templateId);
	}, [view, templateId, manageSeenId]);
	if (!template) return null;
	const expose = template.expose ?? {};
	const instanceList = store.instanceListOfTemplate(templateId);
	const countByView = { api: (expose.apiList ?? []).length, config: (expose.configDefineList ?? []).length, instance: instanceList.length };
	const versionHead = (template.versionList ?? []).find((one) => one.versionId === template.versionId);
	const dependencyList = expose.dependencyList ?? [];
	const { use, isListKnown } = store.templateUseGet(template);
	const state = templateStateGet(template);
	const pauseSays = templatePauseSays(template);
	return (
		<div className="doc-console-place">
			{/* paused, the line under its name says so, with why: what every account of it is refused for */}
			<PlaceHead title={templateLabelGet(template)} says={pauseSays ? `${pauseSays}. ${TEMPLATE_PAUSE_MEANS}` : template.description || expose.meta?.description}>
				<StatusBadge status={template.status === 'ready' ? 'ready' : 'failed'} label={template.status} title={template.message} />
				<span className="doc-console-inline" title={store.systemReason || `${TEMPLATE_STATE_BY_ID[state].says} A click on the other state asks first.`}>
					<SegmentedControl
						data={{ valueSelected: state, segList: STATE_SEG_LIST }}
						config={{ widthModeSegment: 'auto', isDisabled: !store.isSystemServed }}
						onEvent={(eventType, eventData) => {
							const stateNext = eventData?.valueSelected;
							if (eventType === 'valueSelectedChange' && store.isSystemServed && TEMPLATE_STATE_BY_ID[stateNext] && stateNext !== state) store.dialogOpen({ kind: 'templateState', templateId, state: stateNext });
						}}
					/>
				</span>
				<TemplateNewButton store={store} go={go} template={template} label="New instance" />
				<button
					type="button" className="doc-button" disabled={!store.isSystemServed} title={store.systemReason || 'Who may make an instance of it, and how many one account holds'}
					onClick={() => store.dialogOpen({ kind: 'use', templateId })}
				>
					<Users size={12} aria-hidden="true" /><span>Who may use it…</span>
				</button>
			</PlaceHead>
			<FactGrid>
				<Fact label="Name" title="how a page and a doc page say this template">{template.name}</Fact>
				<Fact label="Kind" title="app: it serves pages. infra: it serves other services, by its infra name">{KIND_LABEL_BY_ID[template.kind] ?? template.kind}{template.infraName ? ` · provides ${template.infraName}` : ''}</Fact>
				<Fact label="State" title={`${TEMPLATE_STATE_BY_ID[state].says}${template.stateNote ? ` Said with it: ${template.stateNote}` : ''}`}>
					{state}{template.timeState ? ` · since ${timeTextDisplay(template.timeState)}` : ''}
				</Fact>
				<Fact label="Instances" title="whether an account may hold several instances of it">{modeText(template)}</Fact>
				<Fact label="Who may use it" title={isListKnown ? [...(use.nameList ?? []), ...(use.roleList ?? []).map((role) => `the role ${role}`)].join(', ') || undefined : undefined}>{useText(use, isListKnown)}</Fact>
				<Fact label="Yours" title="the instances of it you hold, of how many you may hold">{usageText(template)}</Fact>
				<Fact label="Version" title={versionHead?.note || `version ${template.versionId}`}>{(template.versionList ?? []).length || 1}{versionHead?.time ? ` · ${timeTextDisplay(versionHead.time)}` : ''}</Fact>
				{dependencyList.length ? <Fact label="Uses" title="the infra names its instances use">{dependencyList.map((one) => `${one.name}${one.isRequired === false ? ' (optional)' : ''}`).join(', ')}</Fact> : null}
				{expose.meta?.version ? <Fact label="Of its script" title="the version its script says of itself">{expose.meta.version}{expose.meta.author ? ` · ${expose.meta.author}` : ''}</Fact> : null}
			</FactGrid>
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: viewList.map((one) => ({ value: one.value, label: countByView[one.value] === undefined ? one.label : `${one.label} ${countByView[one.value]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => {
						if (eventType !== 'valueSelectedChange') return;
						store.templateViewSet(eventData.valueSelected);
						go(placeBuild('template', templateId, [eventData.valueSelected]));
					}}
				/>
			</SectionHead>
			{view === 'api' ? <ApiTable store={store} tableId="templateApi" template={template} emptyText="Its script declares no api." onOpen={(api) => store.dialogOpen({ kind: 'apiDetail', templateId, apiName: api.name })} /> : null}
			{view === 'config' ? <ConfigKeyTable store={store} template={template} /> : null}
			{view === 'instance' ? <InstanceTable store={store} go={go} tableId="templateInstance" rowList={instanceList} isTemplateShown={false} emptyText="You made no instance of it yet. New instance makes one at once." /> : null}
			{operatorDefine && view === 'manage' && !store.isSystemServed ? (
				<div className="doc-console-access">
					<span className="doc-console-access-title">Managed by whoever runs the backend</span>
					<span className="doc-console-access-says">
						What {templateLabelGet(template)} keeps for every account is changed here by whoever runs the backend: an account the subsystem serves at the level system, for which it asks {store.systemRoleText}. This account reads its own part in the place of its instance.
					</span>
				</div>
			) : null}
			{operatorDefine && store.isSystemServed && (view === 'manage' || manageSeenId === templateId)
				? <ManageView key={templateId} store={store} instance={null} template={template} define={operatorDefine} isShown={view === 'manage'} />
				: null}
		</div>
	);
});

// a value of a config as a cell says it: a text as it is, the rest as json reads
function valueText(value) {
	if (value === undefined || value === null) return '—';
	if (typeof value === 'string') return value === '' ? '(empty)' : value;
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	return String(value);
}
