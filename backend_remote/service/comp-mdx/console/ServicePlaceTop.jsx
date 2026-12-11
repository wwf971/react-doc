import { observer } from 'mobx-react-lite';
import { Blocks, Boxes, ListChecks } from 'lucide-react';
import { RemoteChain } from '../../../console/comp-mdx/kit/RemoteChain.jsx';
import { AddButton, LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { KIND_LABEL_BY_ID, instanceStateGet, modeText, placeBuild, templateNameSays, templateNewReasonGet, templatePauseSays, usageText, useText } from './service-format.js';
import { templateLabelGet } from './ServiceNav.js';

// The places of the console that hold lists: the subsystem as a whole (how its things hold together,
// what the account may make and what it holds), the templates, the instances, the infra names. Each
// place draws the state of the console (ServiceStore) and asks it for what a click does; where the
// reader is belongs to the console (go).

const TEMPLATE_SAYS = 'What instances are made of. A template is registered at the subsystem by its provider, the service as it is deployed; who may make instances of it is said by whoever runs the backend.';
const INSTANCE_SAYS = 'Your own services, each made of a template: its name, its settings and whatever its provider keeps for it. Nothing of one is seen by another account.';
const INFRA_SAYS = 'A service that serves other services is reached by its infra name. The subsystem routes a name to one of your instances providing it: the one you route it to, else the oldest ready one.';
export const ACTION_SAYS = 'A call of an api that takes longer than a request runs as an action of the subsystem, its job: the call answers at once, and the job says how it goes.';

// ------------------------------------------------------------------------- pieces

// how an instance stands, in one word
export function InstanceState({ instance }) {
	const state = instanceStateGet(instance);
	return <StatusBadge status={state.status} label={state.label} tone={state.tone} title={state.title} />;
}

// the button that makes an instance of a template at once and opens it; greyed, it says why
export const TemplateNewButton = observer(function TemplateNewButton({ store, go, template, label = 'New' }) {
	const reason = templateNewReasonGet(template);
	const make = async (event) => {
		event?.stopPropagation();
		const result = await store.instanceCreate(template);
		if (result.code === 0 && result.data?.instance?.serviceId) go(placeBuild('instance', result.data.instance.serviceId));
	};
	return (
		<AddButton
			label={label} isDisabled={Boolean(reason) || store.busyCount > 0} onClick={(event) => void make(event)}
			title={reason || `An instance of ${templateLabelGet(template)}, made at once with a name of its own and opened`}
		/>
	);
});

// the templates the account may use. isShort: a few rows above the table of a place (one line each)
export const TemplateTable = observer(function TemplateTable({ store, go, tableId, rowList, emptyText, isShort = false }) {
	// the button stands right after the name: it is what a row is for, and stays in sight in a narrow console
	const columnList = [
		{
			id: 'name', label: 'Template', width: 230,
			// a template that is paused says so with its name: nothing is made of it meanwhile
			render: (template) => (isShort
				? <CellText text={templateNameSays(templateLabelGet(template), template)} title={templatePauseSays(template) || template.description || template.expose?.meta?.description} />
				: <CellTwoLine main={templateNameSays(templateLabelGet(template), template)} sub={template.description || template.expose?.meta?.description} title={templatePauseSays(template) || undefined} />),
		},
		{ id: 'new', label: '', width: 88, minWidth: 88, isFixed: true, render: (template) => <TemplateNewButton store={store} go={go} template={template} /> },
		{ id: 'usage', label: 'Yours', width: 80, align: 'right', render: (template) => <CellNumber text={usageText(template)} title="the instances of it you hold, of how many you may hold" /> },
		{ id: 'mode', label: 'Instances', width: 150, render: (template) => <CellText text={modeText(template)} /> },
		{ id: 'use', label: 'Who may use it', width: 210, render: (template) => <CellText text={useText(template.use, false)} title="who may make an instance of it, as whoever runs the backend said" /> },
		{ id: 'kind', label: 'Kind', width: 70, render: (template) => <CellText text={KIND_LABEL_BY_ID[template.kind] ?? template.kind} isMuted /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(template) => template.templateId} emptyText={emptyText}
			isFill={!isShort} rowCountMax={isShort ? 4 : undefined}
			onRowClick={(template) => go(placeBuild('template', template.templateId))}
			onRowMenu={(template, point) => store.menuOpen({ kind: 'template', id: template.templateId, point })}
		/>
	);
});

// the instances of the account; isTemplateShown false: those of one template
export const InstanceTable = observer(function InstanceTable({ store, go, tableId, rowList, emptyText, isTemplateShown = true }) {
	const columnList = [
		{ id: 'name', label: 'Instance', width: 260, render: (instance) => <CellTwoLine main={instance.name} sub={instance.description || (instance.provision?.mode === 'auto' ? 'made by the subsystem: an instance of yours requires it' : '')} /> },
		...(isTemplateShown ? [{
			id: 'template', label: 'Made of', width: 180,
			render: (instance) => <CellText text={templateLabelGet(store.templateOfInstanceGet(instance)) || instance.template?.name} isMuted={instance.templateState === 'gone'} title={instance.templateState === 'gone' ? 'This template is no longer registered' : undefined} />,
		}] : []),
		// as wide as its longest word: "template paused"
		{ id: 'state', label: 'State', width: 140, render: (instance) => <InstanceState instance={instance} /> },
		{ id: 'time', label: 'Made', width: 130, render: (instance) => <CellNumber text={timeShort(instance.timeCreated)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(instance) => instance.serviceId} emptyText={emptyText}
			onRowClick={(instance) => go(placeBuild('instance', instance.serviceId))}
			onRowMenu={(instance, point) => store.menuOpen({ kind: 'instance', id: instance.serviceId, point })}
		/>
	);
});

// ------------------------------------------------------------------------- the subsystem

// the top of the console: templates, instances and actions as a chain, then what the account may make
// and what it holds. It says how things hold together before any list is read.
export const PlaceRoot = observer(function PlaceRoot({ store, go }) {
	const linkList = [
		{ id: 'template', Icon: Blocks, label: 'Templates', count: store.templateList.length, says: 'what instances are made of, registered by providers', next: 'an instance is made of one' },
		{ id: 'instance', Icon: Boxes, label: 'Instances', count: store.instanceList.length, says: 'your own services: a name, settings, its own state', next: 'a long call is an action' },
		{ id: 'action', Icon: ListChecks, label: 'Actions', count: store.overview?.actionCount ?? store.actionList.length, says: 'calls that take longer than a request, each a job', next: '' },
	];
	return (
		<div className="doc-console-place">
			<RemoteChain label="What the subsystem holds for the account" linkList={linkList} onOpen={(id) => go(placeBuild(id))} />
			<SectionHead title="Templates you may use" Icon={Blocks} says="New makes an instance at once, named by the subsystem." />
			<TemplateTable store={store} go={go} tableId="rootTemplate" rowList={store.templateList} isShort emptyText="No template is offered to this account yet. Whoever runs the backend says who may use one." />
			<SectionHead title="Your instances" Icon={Boxes}>
				{store.infraList.length > 0 ? <LinkButton title="The infra names your instances provide and use" onClick={() => go(placeBuild('infra'))}>Infra names</LinkButton> : null}
			</SectionHead>
			<InstanceTable store={store} go={go} tableId="rootInstance" rowList={store.instanceList} emptyText="No instance yet. New, on a template above, makes one." />
		</div>
	);
});

export const PlaceTemplateList = observer(function PlaceTemplateList({ store, go }) {
	return (
		<div className="doc-console-place">
			<PlaceHead title="Templates" says={TEMPLATE_SAYS} />
			<TemplateTable store={store} go={go} tableId="template" rowList={store.templateList} emptyText="No template is offered to this account yet." />
		</div>
	);
});

export const PlaceInstanceList = observer(function PlaceInstanceList({ store, go }) {
	return (
		<div className="doc-console-place">
			<PlaceHead title="Instances" says={INSTANCE_SAYS} />
			<InstanceTable store={store} go={go} tableId="instance" rowList={store.instanceList} emptyText="No instance yet. An instance is made of a template: Templates, then New." />
		</div>
	);
});

// --------------------------------------------------------------------- the infra names

// available: routed to a ready instance. unavailable: the instance it is routed to is disabled or in error.
// notProvided: no instance of the account provides it
const INFRA_STATE = { available: { tone: 'ok', label: 'available' }, unavailable: { tone: 'error', label: 'unavailable' }, notProvided: { tone: 'error', label: 'not provided' } };

export const PlaceInfra = observer(function PlaceInfra({ store, go }) {
	const nameListText = (list) => list.map((one) => one.name).join(', ');
	const columnList = [
		{ id: 'name', label: 'Infra name', width: 180, render: (infra) => <CellText text={infra.name} /> },
		{ id: 'state', label: 'State', width: 120, render: (infra) => <StatusBadge status={infra.status} label={INFRA_STATE[infra.status]?.label ?? infra.status} tone={INFRA_STATE[infra.status]?.tone ?? 'plain'} /> },
		{
			id: 'route', label: 'Routed to', width: 220,
			render: (infra) => {
				const instance = store.instanceGet(infra.serviceId);
				return <CellTwoLine main={instance?.name ?? '—'} sub={instance ? `${infra.isRouteExplicit ? 'routed by you' : 'routed by the subsystem'}${infra.status === 'unavailable' ? ' · it is not ready' : ''}` : 'no instance provides it'} />;
			},
		},
		{ id: 'provider', label: 'Providers', width: 90, align: 'right', render: (infra) => <CellNumber text={String((infra.providerList ?? []).length)} title={nameListText(infra.providerList ?? []) || 'no instance of yours provides it'} /> },
		{ id: 'consumer', label: 'Used by', width: 220, render: (infra) => <CellText text={nameListText(infra.consumerList ?? []) || 'nobody'} isMuted={!(infra.consumerList ?? []).length} /> },
		{ id: 'template', label: 'Templates', width: 180, render: (infra) => <CellText text={(infra.templateList ?? []).map((one) => `${one.name}${one.provision === 'auto' ? ' (auto)' : ''}`).join(', ') || 'none'} isMuted title="the templates whose instances provide the name; auto: the subsystem makes one when the name is required" /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title="Infra names" says={INFRA_SAYS} />
			<RemoteTable
				store={store} tableId="infra" columnList={columnList} rowList={store.infraList} rowIdGet={(infra) => infra.name}
				emptyText="None of your instances provides or uses an infra name."
				onRowClick={(infra) => { if (infra.serviceId && store.instanceGet(infra.serviceId)) go(placeBuild('instance', infra.serviceId)); }}
				onRowMenu={(infra, point) => store.menuOpen({ kind: 'infra', id: infra.name, point })}
			/>
		</div>
	);
});
