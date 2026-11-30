import { createElement, Fragment } from 'react';
import { compDefine, compIconDefine } from '@wwf971/react-doc';
import { VAULT_ICON_SHAPE_LIST } from '../console/VaultIcon.jsx';
import { VaultPortal } from './VaultPortal.jsx';

// The portal of a vault service (../../type.yaml: portalList of remote-vault.service;
// main/doc_page_impl_portal.md): the console in the whole window, its place in the address.
// its icon: the mark of a vault (console/VaultIcon.jsx)
const VaultPortalIcon = compIconDefine(createElement(Fragment, null, ...VAULT_ICON_SHAPE_LIST.map(([tag, attribute], index) => createElement(tag, { key: index, ...attribute }))));

export const RemoteVaultPortalDefine = compDefine(VaultPortal, {
	placementList: ['portal'],
	expose: {
		meta: {
			label: 'Vault service: the portal',
			description: 'A vault service as an app of its own in the whole window: vaults, doc pages, workspaces, their files and snapshots, every place an address.',
			isNotInDoc: true,
		},
		icon: VaultPortalIcon,
		portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	},
});
