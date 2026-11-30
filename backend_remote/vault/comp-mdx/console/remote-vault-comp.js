import { compDefine } from '@wwf971/react-doc';
import { RemoteVaultConsole } from './RemoteVaultConsole.jsx';

// The mode of a vault service (../../type.yaml: remote-vault.service): a mode of a frontend object,
// rendered by the entry component ObjectFrontend, never written as a block itself.
export const RemoteVaultConsoleDefine = compDefine(RemoteVaultConsole, {
	placementList: ['objectFrontend'],
	expose: {
		meta: {
			label: 'Vault service: console',
			description: 'The vaults an account holds at a vault service, with their doc pages, workspaces, files and snapshots, walked by their places, with the actions on them.',
			isNotInDoc: true,
		},
	},
});
