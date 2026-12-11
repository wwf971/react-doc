import { placeBuild, placeRead } from './service-format.js';

// The places of the console as a tree of paths, for the path-based view of cloud-dev-vis
// (PathNav.js: pathNavBuild, PathNavBar). A place is what the console shows at one time:
//   /  /template  /template/{templateId}  /template/{templateId}/{view}  /instance  /instance/{serviceId}  /infra  /action
// a view of a template (api, config, instance, manage) is a place of its own, so an address opens
// it: /template/{templateId}/manage is the panel the service brings for whoever runs the backend
// The tree is read from the state of the console as it is now (ServiceStore): a place whose thing
// is gone (an instance removed) is no place, and the view shows the nearest one above it.

export const SECTION_LIST = [
	{ id: 'template', label: 'Templates', one: 'template', many: 'templates' },
	{ id: 'instance', label: 'Instances', one: 'instance', many: 'instances' },
	{ id: 'infra', label: 'Infra names', one: 'infra name', many: 'infra names' },
	{ id: 'action', label: 'Actions', one: 'action', many: 'actions' },
];
export const SECTION_BY_ID = Object.fromEntries(SECTION_LIST.map((section) => [section.id, section]));

// the views of a template, each a place below it: what its segments show
export const TEMPLATE_VIEW_LIST = [
	{ value: 'api', label: 'Apis' },
	{ value: 'config', label: 'Settings of an instance' },
	{ value: 'instance', label: 'Your instances' },
	{ value: 'manage', label: 'Manage' },
];
const TEMPLATE_VIEW_BY_VALUE = Object.fromEntries(TEMPLATE_VIEW_LIST.map((view) => [view.value, view]));

// the view a path of a template names, or '' (the template itself)
export function templateViewOfPath(path) {
	const place = placeRead(path);
	return place.section === 'template' && place.id && TEMPLATE_VIEW_BY_VALUE[place.rest[0]] ? place.rest[0] : '';
}

// what a template is called in the console: the label its script gives, else its name
export function templateLabelGet(template) {
	return template?.expose?.meta?.label || template?.name || template?.templateId || '';
}

// the sections a path bar offers: the infra names only when the account has any
function sectionListGet(store) {
	return SECTION_LIST.filter((section) => section.id !== 'infra' || store.infraList.length > 0);
}

export function serviceNavProviderBuild(store, serviceName) {
	const thingGet = ({ section, id }) => {
		if (section === 'template') return store.templateGet(id);
		if (section === 'instance') return store.instanceGet(id);
		return undefined;
	};
	return {
		root: '/',
		isFound: (path) => {
			const place = placeRead(path);
			if (!place.section) return true;
			if (!SECTION_BY_ID[place.section]) return false;
			if (!place.id) return true;
			if (place.section === 'template' && place.rest.length === 1 && !TEMPLATE_VIEW_BY_VALUE[place.rest[0]]) return false;
			if ((place.rest.length > 0 && place.section !== 'template') || place.rest.length > 1 || place.section === 'action' || place.section === 'infra') return false;
			// before anything is read, a place is believed: the address of a portal names it
			if (!store.isServed) return true;
			return Boolean(thingGet(place));
		},
		labelGet: (path) => {
			const place = placeRead(path);
			if (!place.section) return serviceName;
			if (!place.id) return SECTION_BY_ID[place.section]?.label ?? place.section;
			if (place.section === 'template' && place.rest.length) return TEMPLATE_VIEW_BY_VALUE[place.rest[0]]?.label ?? place.rest[0];
			if (place.section === 'template') return templateLabelGet(store.templateGet(place.id)) || place.id;
			return store.instanceGet(place.id)?.name || place.id;
		},
		childListGet: (path) => {
			const place = placeRead(path);
			if (!place.section) return sectionListGet(store).map((section) => ({ path: placeBuild(section.id), label: section.label }));
			if (place.id) return [];
			if (place.section === 'template') return store.templateList.map((template) => ({ path: placeBuild('template', template.templateId), label: templateLabelGet(template) }));
			if (place.section === 'instance') return store.instanceList.map((instance) => ({ path: placeBuild('instance', instance.serviceId), label: instance.name }));
			return [];
		},
	};
}
