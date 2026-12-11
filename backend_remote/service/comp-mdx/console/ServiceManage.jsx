import { Component, useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { observer } from 'mobx-react-lite';
import { LoaderCircle, RotateCw } from 'lucide-react';
import { remoteModuleLoad } from '@wwf971/react-doc';
import { templateLabelGet } from './ServiceNav.js';
import { moduleRead, moduleStateGet, moduleSubscribe, panelOfModuleGet, panelPropsBuild } from './ServiceModule.js';

// The view Manage of an instance, and of a template: the panel its service brings, in the place of
// the console (ServiceModule.js: which dashboard, what it is handed, what its events are answered).
// The console is the host of the panel as the frame of a dashboard is in a document: it loads the
// module, says what keeps the panel from showing, and catches a panel that throws, so that a service
// that fails is one view failing, never the console.
//
//   <ManageView store instance template define isShown />
//     instance  the instance of the place; null for the panel of a template (what the service keeps
//               for every account, managed by whoever runs the backend), whose calls go to the
//               account's own instance of the template
//     define    the dashboard it is managed with (panelDefineGet, operatorPanelDefineGet)
//     isShown   false: the view is kept as it was left while another view of the place shows
//
// The panel stands in a box of one height, a column: a panel that fills it (flex: 1 1 0; min-height:
// 0) scrolls inside, and one of a height of its own is scrolled by the box.

// the module of an entry as this page loaded it (once per address): { status, module, message }
function useServiceModule(module) {
	const entryUrl = module?.entryUrl ?? '';
	const moduleName = module?.module ?? '';
	useEffect(() => {
		if (entryUrl) moduleRead(entryUrl, moduleName, remoteModuleLoad);
	}, [entryUrl, moduleName]);
	return useSyncExternalStore(moduleSubscribe, useCallback(() => (entryUrl ? moduleStateGet(entryUrl) : undefined), [entryUrl]));
}

const pageReload = () => window.location.reload();

export const ManageView = observer(function ManageView({ store, instance = null, template, define, isShown = true }) {
	const serviceId = instance?.serviceId ?? '';
	const templateName = template?.name ?? '';
	const placeKey = serviceId || `template:${template?.templateId ?? templateName}`;
	const read = useServiceModule(template?.module);
	const label = templateLabelGet(template);
	// the panel asks through the console's own client, as the account of the console: the instance of
	// the place, or the account's own instance of the template
	const onEvent = useMemo(() => (eventType, eventData) => store.panelEvent(serviceId || { templateName }, eventType, eventData), [store, serviceId, templateName]);
	const found = read?.status === 'ready' ? panelOfModuleGet(read.module, define) : null;
	const failure = read?.status === 'error' ? read.message : found && !found.Panel ? found.message : '';
	const Panel = found?.Panel;
	const panelProps = useMemo(() => panelPropsBuild({ instance, template, define, onEvent }), [instance, template, define, onEvent]);
	return (
		<div className="remote-service-manage" hidden={!isShown}>
			{!read || read.status === 'loading' ? (
				<div className="doc-status remote-service-manage-wait"><LoaderCircle size={12} aria-hidden="true" className="doc-spin" /><span>Loading the panel of {label} from where its service serves it</span></div>
			) : null}
			{failure ? (
				<ManageNotice title={`The panel of ${label} did not load`} says={failure}>
					{read.status === 'error'
						? 'A module that failed to load is not fetched again by a page that stays open: once it is served where the template says, the page is loaded again.'
						: 'What the template declares and what its module holds differ: once its service is built and registered again, the page is loaded again.'}
				</ManageNotice>
			) : null}
			{Panel ? (
				<PanelBoundary key={`${placeKey}|${template.module.entryUrl}`} label={label}>
					<Panel key={placeKey} {...panelProps} />
				</PanelBoundary>
			) : null}
		</div>
	);
});

// why no panel shows, in the place of the panel, with the one thing to do: the page loaded again
function ManageNotice({ title, says, children }) {
	return (
		<div className="doc-console-access remote-service-manage-notice">
			<div className="doc-console-access-title" data-error="">{title}</div>
			<div className="doc-console-access-says">{says}</div>
			<div className="doc-console-access-says">{children}</div>
			<div className="doc-console-access-act">
				<button type="button" className="doc-button" data-primary="" title="Load this page again, and the module with it" onClick={pageReload}>
					<RotateCw size={12} aria-hidden="true" /><span>Reload the page</span>
				</button>
			</div>
		</div>
	);
}

// a panel that throws while it draws is said in its place: the console lives
class PanelBoundary extends Component {
	constructor(props) {
		super(props);
		this.state = { error: null };
	}

	static getDerivedStateFromError(error) {
		return { error };
	}

	render() {
		if (!this.state.error) return this.props.children;
		return (
			<ManageNotice title={`The panel of ${this.props.label} failed`} says={String(this.state.error?.message ?? this.state.error)}>
				It is code of the service, drawn by this page: the rest of the console is as it was.
			</ManageNotice>
		);
	}
}
