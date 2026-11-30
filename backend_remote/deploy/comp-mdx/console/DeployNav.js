import { timeTextDisplay } from '@wwf971/react-doc';
import { SECTION_BY_ID, SECTION_LIST, libraryListText, placeBuild, placeRead } from './deploy-format.js';

// The places of the console as a tree of paths, for the path-based view of cloud-dev-vis
// (PathNav.js: pathNavBuild, PathNavBar). A place is what the console shows at one time:
//
//   /                        how what the account holds holds together: a lane per product,
//                            a lane per deployment
//   /deployment              the deployments           /deployment/{id}    one deployment
//   /product                 the products              /product/{id}       one product
//   /environment             the environments          /environment/{id}   one environment
//   /target                  the targets               /target/{id}        one target
//   /build                   the latest builds         /build/{id}         one build
//   /build/{id}/a/b          a folder of the files of its bundle
//   /address                 every address the backend made, and the names given to them
//   /action                  the actions
//
// The tree is read from the state of the console as it is now (DeployStore): a place whose thing
// is gone (a target removed) is no place, and the view shows the nearest one above it.

// the words of a build: the deployment it is of, and when it was asked for
export function buildLabelGet(build) {
	return `${build.deploymentName || 'build'} · ${timeTextDisplay(build.timeCreated, { isYearShown: false })}`;
}

export function deployNavProviderBuild(store, serviceName) {
	// the thing a place is about, as the overview has it
	const thingGet = (place) => {
		if (place.section === 'deployment') return store.deploymentGet(place.id);
		if (place.section === 'product') return store.productGet(place.id);
		if (place.section === 'environment') return store.environmentGet(place.id);
		if (place.section === 'target') return store.targetGet(place.id);
		return undefined;
	};
	return {
		root: '/',
		isFound: (path) => {
			const place = placeRead(path);
			if (!place.section) return true;
			const section = SECTION_BY_ID[place.section];
			if (!section) return false;
			if (section.isFlat) return !place.id;
			if (!place.id || !store.isServed) return true;
			// below a build every folder is a place: its files are read when it is shown
			if (place.section === 'build') return store.isBuildFound(place.id);
			return place.rest.length === 0 && Boolean(thingGet(place));
		},
		labelGet: (path) => {
			const place = placeRead(path);
			if (!place.section) return serviceName;
			if (!place.id) return SECTION_BY_ID[place.section]?.label ?? place.section;
			if (place.rest.length > 0) return place.rest[place.rest.length - 1];
			if (place.section === 'build') {
				// asked for only once the account is served: before that nothing of it is read
				const build = store.isServed ? store.buildGet(place.id).build : undefined;
				return build ? buildLabelGet(build) : place.id;
			}
			return thingGet(place)?.name || place.id;
		},
		childListGet: (path) => {
			const place = placeRead(path);
			if (!place.section) return SECTION_LIST.map((section) => ({ path: placeBuild(section.id), label: section.label }));
			if (!place.id) {
				if (place.section === 'deployment') return store.deploymentList.map((one) => ({ path: placeBuild('deployment', one.deploymentId), label: one.name, description: one.note || `${one.source?.workspaceName ?? ''} under ${one.environmentName ?? ''}` }));
				if (place.section === 'product') return store.productList.map((one) => ({ path: placeBuild('product', one.productId), label: one.name, description: one.says || one.note || (one.permission?.role ? `for who holds the role ${one.permission.role}` : 'no role named yet') }));
				if (place.section === 'environment') return store.environmentList.map((one) => ({ path: placeBuild('environment', one.environmentId), label: one.name, description: one.note || libraryListText(one.libraryList) }));
				if (place.section === 'target') return store.targetList.map((one) => ({ path: placeBuild('target', one.targetId), label: one.name, description: one.release ? `shows ${one.release.deploymentName}` : 'shows nothing' }));
				if (place.section === 'build') return store.buildList.map((one) => ({ path: placeBuild('build', one.buildId), label: buildLabelGet(one), description: one.status }));
				return [];
			}
			if (place.section !== 'build') return [];
			// the folders below, as far as this folder was read already
			const read = store.buildFileByKey.get(`${place.id}|${place.rest.join('/')}`);
			return (read?.itemList ?? []).filter((item) => item.kind === 'dir').map((item) => ({ path: placeBuild('build', place.id, [...place.rest, item.name]), label: item.name }));
		},
	};
}
