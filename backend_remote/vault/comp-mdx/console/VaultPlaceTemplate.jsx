import { observer } from 'mobx-react-lite';
import { CopyPlus, Snowflake, TriangleAlert } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { RemoteNameList } from '../../../console/comp-mdx/kit/RemoteNameList.jsx';
import { LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	ROOT_KIND_BY_ID, TEMPLATE_AUDIENCE_BY_ID, TEMPLATE_AUDIENCE_LIST, TEMPLATE_FATE_BY_ID, countText, rootPlaceBuild, sizeText, templateHeadGet,
	templateHoldText, templateOwnerText, templatePlaceBuild, templateUsageText, templateUseReasonGet,
} from './vault-format.js';
import { RowMenuButton } from './VaultPlaceTop.jsx';

// The places of the templates (doc/README.md#templates): the templates the account holds and those
// offered to it, and one template: what an instance of it gets (which partitions are copied, which
// start empty at a space of their own), who may use it, its versions, what the account made of it.
// A template is used by one button, Make my own: a workspace of the account, made of it.

const TEMPLATE_SAYS = 'A workspace with its doc pages, or one doc page, frozen so that accounts make their own of it. What you make of one is yours: an ordinary workspace in your vault, tied to the template by nothing.';

// whether a version of a template is being frozen, or it has none yet, in one word
export const TemplateState = observer(function TemplateState({ store, template }) {
	if (store.actionOpenOf('template', template.templateId)) return <StatusBadge status="running" label="freezing" title="A version of it is being frozen" />;
	if (!template.version) return <StatusBadge status="failed" label="not frozen" tone="error" title="It has no version yet: nothing is made of it until one is frozen" />;
	return <StatusBadge status="ready" label={`version ${template.version}`} />;
});

// the button a template is used by; greyed, it says why
export const TemplateUseButton = observer(function TemplateUseButton({ store, template, isPrimary = false }) {
	const reason = templateUseReasonGet(template);
	return (
		<button
			type="button" className="doc-button" data-primary={isPrimary ? '' : undefined} disabled={Boolean(reason)}
			title={reason || `A ${ROOT_KIND_BY_ID[template.kind]?.one ?? 'workspace'} of your own, made of this template in your default vault`}
			onClick={(event) => { event.stopPropagation(); store.dialogOpen({ kind: 'templateInstantiate', templateId: template.templateId }); }}
		>
			<CopyPlus size={12} aria-hidden="true" /><span>Make my own</span>
		</button>
	);
});

export const TemplateTable = observer(function TemplateTable({ store, go, tableId, rowList, emptyText }) {
	const columnList = [
		{ id: 'name', label: 'Template', width: 300, render: (template) => <CellTwoLine main={template.name} sub={template.says} /> },
		{ id: 'hold', label: 'Holds', width: 190, render: (template) => <CellText text={templateHoldText(template)} /> },
		{ id: 'owner', label: 'Offered by', width: 150, render: (template) => <CellText text={templateOwnerText(template)} isMuted={template.isOwn} title={template.isOwn ? `Your own template; who may use it: ${TEMPLATE_AUDIENCE_BY_ID[template.access?.use?.audience]?.label ?? ''}` : undefined} /> },
		{ id: 'state', label: 'State', width: 110, render: (template) => <TemplateState store={store} template={template} /> },
		{ id: 'usage', label: 'Yours', width: 80, align: 'right', render: (template) => <CellNumber text={templateUsageText(template)} title="the instances of it you hold, of how many you may hold" /> },
		{ id: 'use', label: '', width: 130, render: (template) => <TemplateUseButton store={store} template={template} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(template) => template.templateId} emptyText={emptyText}
			onRowClick={(template) => go(templatePlaceBuild(template.templateId))}
			onRowMenu={(template, point) => store.menuOpen({ kind: 'template', id: template.templateId, point })}
		/>
	);
});

export const PlaceTemplateList = observer(function PlaceTemplateList({ store, go }) {
	return (
		<div className="doc-console-place">
			<PlaceHead title="Templates" says={TEMPLATE_SAYS} />
			<TemplateTable
				store={store} go={go} tableId="template" rowList={store.templateList}
				emptyText="No template yet. A template is made of a workspace or a doc page: Make a template, in its menu."
			/>
		</div>
	);
});

// ---------------------------------------------------------------- what an instance gets

// the check of a template (or of a root a template would be made of): its roots, then where the
// items of each doc page are kept and what becomes of them in an instance, and what is in the way
export const TemplateCheckView = observer(function TemplateCheckView({ store, check, tableId, isCompact = false }) {
	if (!check) return null;
	const pointRemoteList = check.pointList.filter((point) => point.fate === 'ownSpace');
	const partitionColumnList = [
		{ id: 'root', label: 'Doc page', width: 110, render: (one) => <CellText text={one.rootKey} title="the alias the doc page is mounted under" /> },
		{ id: 'object', label: 'Object', width: 190, render: (one) => <CellTwoLine main={one.objectName || one.objectId} sub={one.objectType} /> },
		{ id: 'partition', label: 'Partition', width: 120, render: (one) => <CellText text={one.partition} /> },
		{ id: 'point', label: 'Kept by', width: 170, render: (one) => <CellTwoLine main={one.storagePoint} sub={one.storageType === one.storagePoint ? '' : one.storageType} /> },
		{ id: 'item', label: 'Items', width: 70, align: 'right', render: (one) => <CellNumber text={one.fate === 'copied' ? String(one.itemCount) : '—'} title={one.fate === 'copied' ? 'the items its folder holds: copied into every instance' : 'its items are at its storage point: none is part of the template'} /> },
		{ id: 'fate', label: 'In an instance', width: 150, render: (one) => <StatusBadge status={one.fate} label={TEMPLATE_FATE_BY_ID[one.fate]?.word ?? one.fate} tone={TEMPLATE_FATE_BY_ID[one.fate]?.tone} title={TEMPLATE_FATE_BY_ID[one.fate]?.says} /> },
	];
	return (
		<div className="remote-vault-check">
			<div className="doc-console-wrap">
				{check.rootList.map((root) => `the ${root.kind === 'workspace' ? 'workspace' : 'doc page'} ${root.name} (${root.alias ? `mounted as ${root.alias}, ` : ''}${countText(root.fileCount, 'file', 'files')}, ${sizeText(root.size)})`).join(', ').replace(/^t/, 'T')}.
			</div>
			{check.problemList.map((problem, index) => (
				<div key={index} className="doc-note remote-vault-check-problem" data-error="">
					<TriangleAlert size={13} aria-hidden="true" /><span>{problem.message} <span className="doc-console-cell-sub">({problem.rootKey}: {problem.path})</span></span>
				</div>
			))}
			<SectionHead title="Where its items are kept" says={`${countText(check.copiedItemCount, 'item is', 'items are')} copied into every instance; ${check.ownSpaceCount === 1 ? '1 storage point gets a space of its own' : `${check.ownSpaceCount} storage points get a space of their own`} per instance`} />
			<RemoteTable
				store={store} tableId={`${tableId}:partition`} columnList={isCompact ? partitionColumnList.filter((column) => column.id !== 'point') : partitionColumnList}
				rowList={check.partitionList} rowIdGet={(one) => `${one.rootKey}|${one.objectId}|${one.partition}`}
				emptyText="Its doc pages have no frontend object with a partition: every file is copied as it is."
			/>
			{pointRemoteList.length ? (
				<div className="doc-console-list is-tight remote-vault-check-point">
					{pointRemoteList.map((point) => (
						<div key={`${point.rootKey}|${point.id}`} className="doc-console-list-row" title={`declared in ${point.path} of ${point.rootKey}`}>
							<CellTwoLine
								main={<>Storage point <b>{point.id}</b> <span className="doc-console-cell-sub">{point.type}</span></>}
								sub={`reached at ${point.url || 'nowhere said'} · in an instance its space is ${point.space}-{the id of the instance}: what an instance keeps there is its own`}
							/>
						</div>
					))}
				</div>
			) : null}
		</div>
	);
});

// ------------------------------------------------------------------------- one template

const VIEW_LIST = [
	{ value: 'check', label: 'What an instance gets' },
	{ value: 'use', label: 'Who may use it', isOwn: true },
	{ value: 'version', label: 'Versions', isOwn: true },
	{ value: 'instance', label: 'Made of it' },
];

export const PlaceTemplate = observer(function PlaceTemplate({ store, go, templateId }) {
	const template = store.templateGet(templateId);
	if (!template) return null;
	const head = templateHeadGet(template);
	const busy = store.templateBusyReasonGet(template);
	const instanceList = store.instanceListOf(templateId);
	const viewList = VIEW_LIST.filter((view) => template.isOwn || !view.isOwn);
	const view = viewList.some((one) => one.value === store.templateView) ? store.templateView : 'check';
	const source = template.source ? store.rootGet(template.source.vaultId, template.source.rootId) : undefined;
	const countByView = { version: template.versionList.length, instance: instanceList.length };
	return (
		<div className="doc-console-place">
			<PlaceHead title={template.name} says={template.says || (template.isOwn ? 'Say in one line what it is for: What it is for, in its menu.' : '')}>
				<TemplateState store={store} template={template} />
				<TemplateUseButton store={store} template={template} isPrimary />
				{template.isOwn ? (
					<button
						type="button" className="doc-button" disabled={Boolean(busy) || !source}
						title={busy || (source ? `Freeze what ${source.name} holds now as the next version of this template` : 'What it was frozen of is gone: there is nothing to freeze again')}
						onClick={() => void store.templateVersionCreate(template)}
					>
						<Snowflake size={12} aria-hidden="true" /><span>New version</span>
					</button>
				) : null}
				<RowMenuButton title="More of this template" onOpen={(point) => store.menuOpen({ kind: 'template', id: templateId, point })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Holds">{templateHoldText(template)}</Fact>
				<Fact label="Offered by">{templateOwnerText(template)}</Fact>
				<Fact label="Version" title={head?.note || undefined}>{head ? `${template.version} · ${timeTextDisplay(head.time)}` : 'none yet'}</Fact>
				<Fact label="Files">{head ? `${head.fileCount} · ${sizeText(head.size)}` : '—'}</Fact>
				<Fact label="Yours" title="the instances of it you hold, of how many you may hold">{templateUsageText(template)}</Fact>
				{template.isOwn ? (
					<Fact label="Frozen of">
						{source
							? <LinkButton title={`Open the ${ROOT_KIND_BY_ID[source.kind].one} it was frozen of`} onClick={() => go(rootPlaceBuild(source.vaultId, source.kind, source.rootId))}>{source.name}</LinkButton>
							: <span className="doc-console-cell-sub">{template.source?.name || '—'} (gone)</span>}
					</Fact>
				) : null}
			</FactGrid>
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: viewList.map((one) => ({ value: one.value, label: countByView[one.value] === undefined ? one.label : `${one.label} ${countByView[one.value]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') store.templateViewSet(eventData.valueSelected); }}
				/>
			</SectionHead>
			{view === 'check' ? (head ? <TemplateCheckView store={store} check={{ ...head.check, rootList: head.rootList }} tableId="templateCheck" /> : <div className="doc-console-table-empty">Nothing is frozen yet.</div>) : null}
			{view === 'use' ? <TemplateUseView store={store} template={template} /> : null}
			{view === 'version' ? <TemplateVersionTable store={store} template={template} /> : null}
			{view === 'instance' ? <TemplateInstanceTable store={store} go={go} template={template} rowList={instanceList} /> : null}
		</div>
	);
});

// who may make an instance of it, and how many one account may hold: set where it is shown, the
// whole of it sent with every change
const TemplateUseView = observer(function TemplateUseView({ store, template }) {
	const use = template.access?.use ?? {};
	const memberList = use.memberList ?? [];
	const roleList = use.roleList ?? [];
	const limit = store.limitGet('templateMemberCountMax', 200);
	const isMember = use.audience === 'member';
	const set = (patch) => void store.templateAccessSet(template, { audience: use.audience, memberList, roleList, instanceCountMax: use.instanceCountMax, ...patch });
	return (
		<div className="remote-vault-use">
			<div className="remote-vault-use-row">
				<SegmentedControl
					data={{ valueSelected: use.audience, segList: TEMPLATE_AUDIENCE_LIST.map((one) => ({ value: one.id, label: one.label })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange' && eventData.valueSelected !== use.audience) set({ audience: eventData.valueSelected }); }}
				/>
				<LinkButton title="Every change of who may use it: when, and by whom" onClick={() => store.dialogOpen({ kind: 'templateUseHistory', templateId: template.templateId })}>History</LinkButton>
			</div>
			<div className="doc-note remote-vault-use-says">
				{TEMPLATE_AUDIENCE_BY_ID[use.audience]?.says ?? ''} Offering a template to other accounts changes what they find: the service asks for the role that may, and says so when the account does not hold it.
			</div>
			<FactGrid isSingle>
				<Fact label="Instances one account may hold" title="how many instances of this template one account holds at a time; an allowance of an account says its own number">
					<span className="doc-console-inline">
						<span>{use.instanceCountMax}</span>
						<LinkButton title="Another number" onClick={() => store.dialogOpen({ kind: 'templateCount', templateId: template.templateId, count: use.instanceCountMax })}>Change</LinkButton>
					</span>
				</Fact>
			</FactGrid>
			<div className="remote-vault-use-pair" data-muted={isMember ? undefined : ''}>
				<RemoteNameList
					title="People" says={isMember ? 'each by a user name, an email or a user id' : 'counted while the listed accounts may use it'} list={memberList} limit={limit} countOther={roleList.length}
					placeholder="user name, email or user id" word="account" onSet={(list) => set({ memberList: list })}
				/>
				<RemoteNameList
					title="Roles" says={isMember ? 'an account holding one of them may use it' : 'counted while the listed accounts may use it'} list={roleList} limit={limit} countOther={memberList.length}
					placeholder="a role of the identity provider" word="role" onSet={(list) => set({ roleList: list })}
				/>
			</div>
		</div>
	);
});

const TemplateVersionTable = observer(function TemplateVersionTable({ store, template }) {
	const columnList = [
		{ id: 'version', label: 'Version', width: 110, render: (version) => <CellText text={version.version === template.version ? `${version.version} · head` : String(version.version)} /> },
		{ id: 'time', label: 'Frozen', width: 150, render: (version) => <CellNumber text={timeTextDisplay(version.time)} /> },
		{ id: 'note', label: 'Note', width: 240, render: (version) => <CellText text={version.note} isMuted={!version.note} /> },
		{ id: 'root', label: 'Roots', width: 80, align: 'right', render: (version) => <CellNumber text={String(version.rootList.length)} title={version.rootList.map((root) => `${root.key}: ${root.name}, at revision ${root.revision}`).join('\n')} /> },
		{ id: 'file', label: 'Files', width: 80, align: 'right', render: (version) => <CellNumber text={String(version.fileCount)} title={`${sizeText(version.size)} unzipped`} /> },
		{ id: 'size', label: 'Zip', width: 90, align: 'right', render: (version) => <CellNumber text={sizeText(version.zipSize)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId="templateVersion" columnList={columnList} rowList={[...template.versionList].reverse()} rowIdGet={(version) => String(version.version)}
			emptyText="No version yet: the first one is being frozen, or could not be."
			onRowMenu={(version, point) => store.menuOpen({ kind: 'templateVersion', id: template.templateId, version: version.version, point })}
		/>
	);
});

// what the account made of a template: its instances, each a root of one of its vaults
const TemplateInstanceTable = observer(function TemplateInstanceTable({ store, go, template, rowList }) {
	const columnList = [
		{ id: 'name', label: ROOT_KIND_BY_ID[template.kind]?.nameDefault ?? 'Instance', width: 280, render: (root) => <CellTwoLine main={root.name} sub={root.note} /> },
		{ id: 'vault', label: 'In the vault', width: 180, render: (root) => <CellText text={store.vaultGet(root.vaultId)?.name ?? root.vaultId} /> },
		{ id: 'version', label: 'Of version', width: 100, align: 'right', render: (root) => <CellNumber text={String(root.from?.version ?? '')} /> },
		{ id: 'space', label: 'Its spaces', width: 240, render: (root) => <CellText text={(root.from?.storageList ?? []).map((one) => one.space).join(', ') || 'none'} isMuted={!(root.from?.storageList ?? []).length} title="the space each of its remote storage points was given" /> },
		{ id: 'time', label: 'Made', width: 130, render: (root) => <CellNumber text={timeShort(root.from?.time)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId="templateInstance" columnList={columnList} rowList={rowList} rowIdGet={(root) => root.rootId}
			emptyText="You made nothing of it yet. Make my own makes a workspace of yours, in your default vault."
			onRowClick={(root) => go(rootPlaceBuild(root.vaultId, root.kind, root.rootId))}
			onRowMenu={(root, point) => store.menuOpen({ kind: 'root', vaultId: root.vaultId, id: root.rootId, point })}
		/>
	);
});
