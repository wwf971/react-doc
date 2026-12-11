import { observer } from 'mobx-react-lite';
import { PlaceActionList } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { placeRead } from './service-format.js';
import { ServiceDialog, ServiceMenu } from './ServiceDialog.jsx';
import { serviceNavProviderBuild, templateViewOfPath } from './ServiceNav.js';
import { PlaceInstance } from './ServicePlaceInstance.jsx';
import { PlaceTemplate } from './ServicePlaceTemplate.jsx';
import { ACTION_SAYS, PlaceInfra, PlaceInstanceList, PlaceRoot, PlaceTemplateList } from './ServicePlaceTop.jsx';
import { ServiceStore } from './ServiceStore.js';
import './RemoteService.css';

// What the console of a backend service subsystem is (doc/README.md#the-console): its store, its places, what
// opens over it. The frame every console of the remote backend has (the bar with the path, the
// note line, who is served, the place, as a block of a document and as a portal) is the kit's
// (remote-console: RemoteConsole.jsx); the mode (RemoteServiceConsole.jsx) and the portal
// (../portal/ServicePortal.jsx) are that frame with this spec.
//
// The entry of the object names the subsystem: metadata.remoteService: { url, authProvider }.

// what lies at a path
const ServicePlace = observer(function ServicePlace({ store, go, path }) {
	const place = placeRead(path);
	if (!place.section) return <PlaceRoot store={store} go={go} />;
	if (place.section === 'action') return <PlaceActionList store={store} says={ACTION_SAYS} />;
	if (place.section === 'template') return place.id ? <PlaceTemplate store={store} go={go} templateId={place.id} viewAt={templateViewOfPath(path)} /> : <PlaceTemplateList store={store} go={go} />;
	if (place.section === 'instance') return place.id ? <PlaceInstance store={store} go={go} serviceId={place.id} /> : <PlaceInstanceList store={store} go={go} />;
	if (place.section === 'infra') return <PlaceInfra store={store} go={go} />;
	return null;
});

function ServiceOverlay({ store, go }) {
	return (
		<>
			<ServiceMenu store={store} go={go} />
			<ServiceDialog store={store} go={go} />
		</>
	);
}

export const SERVICE_CONSOLE = {
	stateKey: 'remoteService',
	metadataKey: 'remoteService',
	word: 'backend service subsystem',
	nameDefault: 'Services',
	storeMake: () => new ServiceStore(),
	navProviderBuild: serviceNavProviderBuild,
	Place: ServicePlace,
	Overlay: ServiceOverlay,
};
