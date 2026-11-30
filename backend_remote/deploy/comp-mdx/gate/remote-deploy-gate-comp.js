import { createElement, Fragment } from 'react';
import { compDefine, compIconDefine } from '@wwf971/react-doc';
import { DeployGatePortal, RemoteDeployGate } from './DeployGate.jsx';

// The way in of a target (../../type.yaml: the mode gate and the portal gate of
// remote-deploy.service; doc/remote-deploy-contract.md#what-a-target-answers). The mode is a mode
// of a frontend object, rendered by the entry component ObjectFrontend; the portal is the same card
// in the whole window, for the page a backend builds around it. A page that manages the service
// leaves the portal out of its switcher (PortalHiddenList).
// its icon: a door, and the way through it
const DeployGateIcon = compIconDefine(createElement(Fragment, null,
	createElement('path', { d: 'M13 4h4.5A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13' }),
	createElement('path', { d: 'M4 12h10M10.5 8.5 14 12l-3.5 3.5' }),
));

export const RemoteDeployGateDefine = compDefine(RemoteDeployGate, {
	placementList: ['objectFrontend'],
	expose: {
		meta: {
			label: 'Deployment service: way in',
			description: 'The way in of a deployed site that not everybody sees: who it is for, the sign-in, and back to the site once let in.',
			isNotInDoc: true,
		},
	},
});

export const RemoteDeployGatePortalDefine = compDefine(DeployGatePortal, {
	placementList: ['portal'],
	expose: {
		meta: {
			label: 'Deployment service: the way in, as a portal',
			description: 'The way in of a deployed site in the whole window: the page a visitor of a site that not everybody sees is sent to.',
			isNotInDoc: true,
		},
		icon: DeployGateIcon,
		portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	},
});
