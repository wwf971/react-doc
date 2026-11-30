import { observer } from 'mobx-react-lite';
import { PlaceActionList } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { SECTION_BY_ID, vaultPlaceRead } from './vault-format.js';
import { VaultDialog, VaultMenu } from './VaultDialog.jsx';
import { vaultNavProviderBuild } from './VaultNav.js';
import { PlaceRootFolder, PlaceSnapshot } from './VaultPlaceFolder.jsx';
import { PlaceTemplate, PlaceTemplateList } from './VaultPlaceTemplate.jsx';
import { PlaceKeys, PlaceTop, PlaceVault, PlaceVaultList } from './VaultPlaceTop.jsx';
import { VaultStore } from './VaultStore.js';
import './RemoteVault.css';

// The console of a vault service (doc/README.md#the-portal-and-the-console): the vaults an account
// holds at the service, with their doc pages, workspaces and snapshots, the templates it holds and
// those offered to it, walked by their places, and the actions on them. Its frame (the bar with the path, the line of the last write, who is served
// before anything is shown) is the one every console of the remote backend has: RemoteConsole of
// the kit (remote-console), which draws what this file says a vault console is. The same console
// is a mode of the object in a document (RemoteVaultConsole) and the body of its portal
// (portal/VaultPortal.jsx).
//
//   the entry of the object names the service: metadata.remoteVault: { url, authProvider }

const ACTION_SAYS = 'What the service was asked to do that takes longer than a request: a zip imported, a snapshot taken or restored, a doc page or a workspace removed, a template frozen, an instance made, a version frozen or pushed. A click shows the log of one.';

// what lies at a path
const VaultPlace = observer(function VaultPlace({ store, go, path }) {
	const place = vaultPlaceRead(path);
	if (place.top === 'action') return <PlaceActionList store={store} says={ACTION_SAYS} />;
	if (place.top === 'key') return <PlaceKeys store={store} />;
	if (place.top === 'template') return place.id ? <PlaceTemplate store={store} go={go} templateId={place.id} /> : <PlaceTemplateList store={store} go={go} />;
	if (place.top !== 'vault') return <PlaceTop store={store} go={go} />;
	if (!place.vaultId) return <PlaceVaultList store={store} go={go} />;
	if (!place.id) return <PlaceVault store={store} go={go} vaultId={place.vaultId} section={SECTION_BY_ID[place.section] ? place.section : 'doc-page'} />;
	if (place.section === 'snapshot') return <PlaceSnapshot store={store} go={go} vaultId={place.vaultId} snapshotId={place.id} pathList={place.rest} />;
	return <PlaceRootFolder store={store} go={go} vaultId={place.vaultId} rootId={place.id} pathList={place.rest} />;
});

function VaultOverlay({ store, go }) {
	return (
		<>
			<VaultMenu store={store} go={go} />
			<VaultDialog store={store} go={go} />
		</>
	);
}

export const VAULT_CONSOLE = {
	stateKey: 'remoteVault',
	metadataKey: 'remoteVault',
	word: 'vault service',
	nameDefault: 'Vault service',
	className: 'remote-vault',
	storeMake: () => new VaultStore(),
	navProviderBuild: vaultNavProviderBuild,
	Place: VaultPlace,
	Overlay: VaultOverlay,
};
