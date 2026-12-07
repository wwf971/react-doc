import { createElement, Fragment } from 'react';
import { compDefine, compIconDefine } from '@wwf971/react-doc';
import { ServicePortal } from './ServicePortal.jsx';

// The portal of a backend service subsystem (../../type.yaml: portalList of remote-service.service;
// main/doc_page_impl_portal.md): the console in the whole window, its place in the address.
// its icon: a template, and two instances made of it
const ServicePortalIcon = compIconDefine(createElement(Fragment, null,
	createElement('rect', { x: 8, y: 3, width: 8, height: 6, rx: 1.5 }),
	createElement('rect', { x: 3, y: 15, width: 7, height: 6, rx: 1.5 }),
	createElement('rect', { x: 14, y: 15, width: 7, height: 6, rx: 1.5 }),
	createElement('path', { d: 'M12 9v3M6.5 15v-3h11v3' }),
));

export const RemoteServicePortalDefine = compDefine(ServicePortal, {
	placementList: ['portal'],
	expose: {
		meta: {
			label: 'Backend service subsystem: the portal',
			description: 'A backend service subsystem as an app of its own in the whole window: the templates the account may use, its instances, their settings and their apis, every place an address.',
			isNotInDoc: true,
		},
		icon: ServicePortalIcon,
		portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	},
});
