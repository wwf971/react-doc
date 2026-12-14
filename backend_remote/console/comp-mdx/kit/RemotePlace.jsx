import { observer } from 'mobx-react-lite';
import { Plus } from 'lucide-react';
import { timeTextDisplay } from '@wwf971/react-doc';
import { CellNumber, CellText, CellTwoLine, RemoteTable, StatusBadge } from './RemoteTable.jsx';

// The pieces every place of a console is made of: its head (what it is, what it is for, the one
// thing added there), the head of a section, and the place of the actions, which every service of
// the remote backend has in the same shape.

export const timeShort = (text) => timeTextDisplay(text, { isYearShown: false });

// the first lines of a place: what it is, what it is for, and what is done there (children)
export function PlaceHead({ title, says, children }) {
	return (
		<div className="doc-console-head">
			<div className="doc-console-title">
				<span className="doc-console-name">{title}</span>
				{children}
			</div>
			{says ? <div className="doc-console-says">{says}</div> : null}
		</div>
	);
}

// the head of a section of a place: its title, what it says, then its controls (children)
export function SectionHead({ title, Icon, says, children }) {
	return (
		<div className="doc-console-section">
			{title ? <span className="doc-console-section-title">{Icon ? <Icon size={14} aria-hidden="true" /> : null}{title}</span> : null}
			{says ? <span className="doc-console-section-says">{says}</span> : null}
			{children}
		</div>
	);
}

// a part of a place drawn apart from the others: a box (.doc-console-card), its head on top, what it
// holds under it. part: the name a link to this part of the place scrolls to ([data-part])
export function SectionCard({ title, Icon, says, action, part, className = '', children }) {
	return (
		<section className={`doc-console-card${className ? ` ${className}` : ''}`} data-part={part}>
			<SectionHead title={title} Icon={Icon} says={says}>{action}</SectionHead>
			{children}
		</section>
	);
}

// the button that adds a thing where it goes; disabled, its title says why
export function AddButton({ label, title, onClick, isDisabled = false, Icon = Plus }) {
	return (
		<button type="button" className="doc-button" title={title} disabled={isDisabled} onClick={onClick}>
			<Icon size={12} aria-hidden="true" /><span>{label}</span>
		</button>
	);
}

// a button of a place that goes somewhere in the console
export function LinkButton({ children, title, onClick }) {
	return <button type="button" className="doc-console-link" title={title} onClick={onClick}>{children}</button>;
}

// the actions of an account: a click on one opens its log (the dialog of the kit: kind "actionLog")
export const ActionTable = observer(function ActionTable({ store, tableId, rowList, emptyText }) {
	const columnList = [
		{ id: 'kind', label: 'Action', width: 190, render: (one) => <CellTwoLine main={store.actionLabelGet(one.kind)} sub={one.label} /> },
		{ id: 'status', label: 'State', width: 110, render: (one) => <StatusBadge status={one.status} title={one.message} /> },
		{ id: 'message', label: 'What it says', width: 340, render: (one) => <CellText text={one.message || one.logList[one.logList.length - 1]?.text || ''} isMuted={!one.message} /> },
		{ id: 'time', label: 'Started', width: 130, render: (one) => <CellNumber text={timeShort(one.timeStarted || one.timeCreated)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(one) => one.actionId} emptyText={emptyText}
			onRowClick={(one) => store.dialogOpen({ kind: 'actionLog', actionId: one.actionId })}
		/>
	);
});

export const PlaceActionList = observer(function PlaceActionList({ store, says }) {
	return (
		<div className="doc-console-place">
			<PlaceHead title="Actions" says={says} />
			<ActionTable store={store} tableId="action" rowList={store.actionList} emptyText="Nothing was done yet." />
		</div>
	);
});
