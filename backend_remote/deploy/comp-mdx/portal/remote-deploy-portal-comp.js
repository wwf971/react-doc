import { createElement, Fragment } from 'react';
import { compDefine, compIconDefine } from '@wwf971/react-doc';
import { DeployPortal } from './DeployPortal.jsx';

// The portal of a deployment service (../../type.yaml: portalList of remote-deploy.service;
// main/doc_page_impl_portal.md): the console in the whole window, its place in the address.
// its icon: what was built, sent up to where it is shown
const DeployPortalIcon = compIconDefine(createElement(Fragment, null,
	createElement('path', { d: 'M12 15V4M7.5 8.5 12 4l4.5 4.5' }),
	createElement('path', { d: 'M4.5 14.5v3.3a2.2 2.2 0 0 0 2.2 2.2h10.6a2.2 2.2 0 0 0 2.2-2.2v-3.3' }),
));

export const RemoteDeployPortalDefine = compDefine(DeployPortal, {
	placementList: ['portal'],
	expose: {
		meta: {
			label: 'Deployment service: the portal',
			description: 'A deployment service as an app of its own in the whole window: environments, deployments, builds, targets and addresses, every place an address.',
			isNotInDoc: true,
		},
		icon: DeployPortalIcon,
		portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	},
});
