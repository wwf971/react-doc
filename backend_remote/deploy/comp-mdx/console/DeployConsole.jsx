import { observer } from 'mobx-react-lite';
import { PlaceActionList } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { placeRead } from './deploy-format.js';
import { DeployDialog, DeployMenu } from './DeployDialog.jsx';
import { deployNavProviderBuild } from './DeployNav.js';
import { PlaceAddress } from './DeployPlaceAddress.jsx';
import { PlaceBuild } from './DeployPlaceBuild.jsx';
import { PlaceDeployment } from './DeployPlaceDeployment.jsx';
import { PlaceProduct, PlaceProductList } from './DeployPlaceProduct.jsx';
import { PlaceEnvironment, PlaceTarget } from './DeployPlaceThing.jsx';
import { PlaceBuildList, PlaceDeploymentList, PlaceEnvironmentList, PlaceTargetList, PlaceTop } from './DeployPlaceTop.jsx';
import { DeployStore } from './DeployStore.js';
import './RemoteDeploy.css';

// The console of a deployment service (doc/README.md): the environments, deployments, builds,
// targets, products and addresses an account holds at the service, walked by their places, and
// the actions on them. Its frame (the bar with the path, the line of the last write, who is served before
// anything is shown) is the one every console of the remote backend has: RemoteConsole of the kit
// (remote-console), which draws what this file says a deployment console is. The same console is
// a mode of the object in a document (RemoteDeployConsole) and the body of its portal
// (portal/DeployPortal.jsx).
//
//   the entry of the object names the service: metadata.remoteDeploy: { url, authProvider }

const ACTION_SAYS = 'What the service was asked to do that takes longer than a request: the source of a build read from the vault, a build placed at a target or taken off it, a target removed, a domain attached, a name given. A build that waits for a builder is no action: its deployment says how it goes. A click shows the log of one.';

// what lies at a path
const DeployPlace = observer(function DeployPlace({ store, go, path }) {
	const place = placeRead(path);
	if (place.section === 'action') return <PlaceActionList store={store} says={ACTION_SAYS} />;
	if (place.section === 'address') return <PlaceAddress store={store} go={go} />;
	if (place.section === 'deployment') return place.id ? <PlaceDeployment store={store} go={go} deploymentId={place.id} /> : <PlaceDeploymentList store={store} go={go} />;
	if (place.section === 'product') return place.id ? <PlaceProduct store={store} go={go} productId={place.id} /> : <PlaceProductList store={store} go={go} />;
	if (place.section === 'environment') return place.id ? <PlaceEnvironment store={store} go={go} environmentId={place.id} /> : <PlaceEnvironmentList store={store} go={go} />;
	if (place.section === 'target') return place.id ? <PlaceTarget store={store} go={go} targetId={place.id} /> : <PlaceTargetList store={store} go={go} />;
	if (place.section === 'build') return place.id ? <PlaceBuild store={store} go={go} buildId={place.id} pathList={place.rest} /> : <PlaceBuildList store={store} go={go} />;
	return <PlaceTop store={store} go={go} />;
});

function DeployOverlay({ store, go }) {
	return (
		<>
			<DeployMenu store={store} go={go} />
			<DeployDialog store={store} go={go} />
		</>
	);
}

export const DEPLOY_CONSOLE = {
	stateKey: 'remoteDeploy',
	metadataKey: 'remoteDeploy',
	word: 'deployment service',
	nameDefault: 'Deployment service',
	className: 'remote-deploy',
	storeMake: () => new DeployStore(),
	navProviderBuild: deployNavProviderBuild,
	Place: DeployPlace,
	Overlay: DeployOverlay,
};
