import { timeTextDisplay } from '@wwf971/react-doc';
import { DOC_PAGE_STATE_BY_ID, ROOT_KIND_BY_SECTION, SECTION_BY_ID, SECTION_LIST, rootStateGet, templatePlaceBuild, vaultPlaceBuild, vaultPlaceRead } from './vault-format.js';

// The places of the console as a tree of paths, for the path-based view of cloud-dev-vis
// (PathNav.js: pathNavBuild, PathNavBar). A place is what the console shows at one time:
//
//   /                                          what the account holds, and how it holds together
//   /vault                                     the vaults                /action   the actions
//   /vault/{vaultId}                           one vault (its doc pages)
//   /vault/{vaultId}/doc-page                  its doc pages    …/workspace   …/snapshot
//   /vault/{vaultId}/doc-page/{docPageId}      one doc page: its files, at the top
//   /vault/{vaultId}/doc-page/{docPageId}/a/b  a folder of them
//   /vault/{vaultId}/workspace/{workspaceId}…  one workspace: its mounts, its files
//   /vault/{vaultId}/snapshot/{snapshotId}…    one snapshot: its files
//   /template                                  the templates: the account's own, those offered to it
//   /template/{templateId}                     one template
//   /key                                       the keys of the account: what pushes versions without a session
//
// The tree is read from the state of the console as it is now (VaultStore): a place whose thing is
// gone (a doc page removed) is no place, and the view shows the nearest one above it.

// the words of a snapshot: the root it was taken of, and when
export function snapshotLabelGet(snapshot) {
	return `${snapshot.source?.name || 'snapshot'} · ${timeTextDisplay(snapshot.timeCreated, { isYearShown: false })}`;
}

// what the list of the places below a section says of a root: its note, and for a doc page filed
// away where it is ("archived", "in the trash")
function rootDescriptionGet(root) {
	const state = rootStateGet(root);
	return [state === 'active' ? '' : DOC_PAGE_STATE_BY_ID[state].word, root.note].filter(Boolean).join(' · ');
}

export function vaultNavProviderBuild(store, serviceName) {
	// the thing a place of a vault is about: a root, or a snapshot
	const thingGet = (place) => {
		if (place.section === 'snapshot') return store.snapshotGet(place.vaultId, place.id);
		const root = store.rootGet(place.vaultId, place.id);
		return root && root.kind === ROOT_KIND_BY_SECTION[place.section]?.id ? root : undefined;
	};
	return {
		root: '/',
		isFound: (path) => {
			const place = vaultPlaceRead(path);
			if (!place.top) return true;
			if (place.top === 'action') return path === '/action';
			if (place.top === 'key') return path === '/key';
			if (place.top === 'template') return !place.id || !store.isServed || Boolean(store.templateGet(place.id));
			if (place.top !== 'vault') return false;
			if (!place.vaultId || !store.isServed) return true;
			if (!store.vaultGet(place.vaultId)) return false;
			if (!place.section) return true;
			if (!SECTION_BY_ID[place.section]) return false;
			// below a root or a snapshot every folder is a place: its files are read when it is shown
			return !place.id || Boolean(thingGet(place));
		},
		labelGet: (path) => {
			const place = vaultPlaceRead(path);
			if (!place.top) return serviceName;
			if (place.top === 'action') return 'Actions';
			if (place.top === 'key') return 'Keys';
			if (place.top === 'template') return place.id ? store.templateGet(place.id)?.name || place.id : 'Templates';
			if (!place.vaultId) return 'Vaults';
			if (!place.section) return store.vaultGet(place.vaultId)?.name || place.vaultId;
			if (!place.id) return SECTION_BY_ID[place.section]?.label ?? place.section;
			if (place.rest.length > 0) return place.rest[place.rest.length - 1];
			const thing = thingGet(place);
			if (!thing) return place.id;
			return place.section === 'snapshot' ? snapshotLabelGet(thing) : thing.name || place.id;
		},
		childListGet: (path) => {
			const place = vaultPlaceRead(path);
			if (!place.top) return [{ path: '/vault', label: 'Vaults' }, { path: '/template', label: 'Templates' }, { path: '/key', label: 'Keys' }, { path: '/action', label: 'Actions' }];
			if (place.top === 'template') return place.id ? [] : store.templateList.map((template) => ({ path: templatePlaceBuild(template.templateId), label: template.name, description: template.says }));
			if (place.top !== 'vault') return [];
			if (!place.vaultId) return store.vaultList.map((vault) => ({ path: vaultPlaceBuild(vault.vaultId), label: vault.name, description: vault.note }));
			if (!place.section) return SECTION_LIST.map((section) => ({ path: vaultPlaceBuild(place.vaultId, section.id), label: section.label }));
			if (!place.id) {
				if (place.section === 'snapshot') return store.snapshotListOf(place.vaultId).map((snapshot) => ({ path: vaultPlaceBuild(place.vaultId, 'snapshot', snapshot.snapshotId), label: snapshotLabelGet(snapshot), description: snapshot.note }));
				const kind = ROOT_KIND_BY_SECTION[place.section];
				return kind ? store.rootListOf(place.vaultId, kind.id).map((root) => ({ path: vaultPlaceBuild(place.vaultId, place.section, root.rootId), label: root.name, description: rootDescriptionGet(root) })) : [];
			}
			// the folders below, as far as this folder was read already
			const key = `${place.vaultId}|${place.id}|${place.rest.join('/')}`;
			const read = place.section === 'snapshot' ? store.snapshotFileByKey.get(key) : store.fileListByKey.get(key);
			return (read?.itemList ?? []).filter((item) => item.kind === 'dir').map((item) => ({ path: vaultPlaceBuild(place.vaultId, place.section, place.id, [...place.rest, item.name]), label: item.name }));
		},
	};
}
