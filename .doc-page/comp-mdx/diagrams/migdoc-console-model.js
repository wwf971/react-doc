import { rankMove, rankOrderCompare } from '@wwf971/react-comp-misc/mui/rank.js';
import { MIGDOC_KIND_ARRANGE, MIGDOC_KIND_SHOWN_LIST, migDocKindGet } from './migdoc-kind.js';

// The places of the console (README.md#the-console): what the object Diagrams holds, as a file manager
// shows it. Pure: it is handed what the object says (its partitions, its items, the folders of each
// partition) and answers places; reading and writing the object is MigDocConsoleStore's.
//
//   level      what it is                         in the data                          path
//   root       every figure of the object         the object                           /
//   partition  where the figures come from        a partition (main, playground)       /main
//   folder     figures kept together               the item arrange of the partition    /main/folder:{id}
//   item       one figure, the overview, the       a data item                          /main/diagram/migration-check-run
//              tutorial                                                                 /main/overview, /main/tutorial
//
// A figure keeps the path of its item wherever it is filed, so a chapter of the tutorial and a mount of
// an overview naming it still name it; a folder is named by its id, so renaming it moves nothing.
// Folders are of one partition: nothing is filed across partitions. The order of what a place holds is
// by rank (lexorank, the kit's rank.js); what has none comes after, folders first, then the overview,
// the tutorial, and the figures in the order of the object. A thing gets its rank the first time its
// place is put in order (rankMove): nothing is ranked before someone drags. Every figure (/) has an
// order of its own, a figure's rankRoot beside its rank. The item arrange is cv's own shape without
// its drawers (@cv-dev/cv/doc/cv-portal.md#folders):
//   { folderList: [{ id, name, parent?, rank? }], placeByKey: { [key]: { folder?, rank?, rankRoot? } } }

export const MIGDOC_ROOT = '/';
const FOLDER_SEGMENT_PREFIX = 'folder:';
export const MIGDOC_FOLDER_NAME_DEFAULT = 'New folder';

export const migDocArrangePathGet = (partition) => `/${partition}/arrange/console`;
export const migDocOverviewPathGet = (partition) => `/${partition}/overview`;
export const migDocTutorialPathGet = (partition) => `/${partition}/tutorial`;
export const migDocFigurePathBuild = (partition, name) => `/${partition}/diagram/${name}`;
export const migDocFolderPathBuild = (partition, folderId) => `/${partition}/${FOLDER_SEGMENT_PREFIX}${folderId}`;

const segmentListOf = (path) => String(path ?? '').split('/').filter(Boolean);

// a path as the console keeps it: one "/" before every segment, "/" for none
export function migDocPathNormalize(path) {
	const segmentList = segmentListOf(path);
	return segmentList.length === 0 ? MIGDOC_ROOT : `/${segmentList.join('/')}`;
}

// the folders of a partition as its item arrange says (an absent or broken one: none)
export function migDocArrangeRead(data) {
	const folderList = Array.isArray(data?.folderList) ? data.folderList.filter((folder) => folder && typeof folder.id === 'string' && folder.id) : [];
	const placeByKey = data?.placeByKey && typeof data.placeByKey === 'object' ? data.placeByKey : {};
	return { folderList, placeByKey };
}

// the name of a figure's path from the words it is named by: ascii, lower case, words joined by "-";
// a name used already, or one without ascii words, gets a number
export function migDocFigureNameOf(name, usedSet = new Set()) {
	const base = String(name ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'figure';
	if (!usedSet.has(base)) return base;
	for (let number = 2; ; number += 1) {
		if (!usedSet.has(`${base}-${number}`)) return `${base}-${number}`;
	}
}

// the console built from what the object says:
//   partitionList   [{ id, label, description?, isGitIgnored? }], in their order
//   itemList        the data items: [{ key, kind, name, pathList, partition, status? }]
//   arrangeByPartition   { [partition]: { folderList, placeByKey } } (migDocArrangeRead)
// answers { placeGet, childListGet, ancestorListGet, countGet, partitionList, itemList, folderList }; a place is
//   { path, level, label, partition, parentPath, kind?, item?, folderId?, rank?, rankRoot?, meta }
// rank its rank in the place it lies in, rankRoot (a figure's) in Every figure
export function migDocConsoleBuild({ partitionList = [], itemList = [], arrangeByPartition = {} } = {}) {
	const placeByPath = new Map();
	const childPathListByPath = new Map();
	const placeAdd = (place, parentPath) => {
		if (placeByPath.has(place.path)) return;
		placeByPath.set(place.path, { ...place, parentPath });
		childPathListByPath.set(place.path, []);
		if (parentPath !== undefined) childPathListByPath.get(parentPath)?.push(place.path);
	};
	placeAdd({ path: MIGDOC_ROOT, level: 'root', label: 'Every figure', partition: '', meta: {} }, undefined);
	const partitionIdList = [];
	for (const partition of partitionList) {
		if (!partition?.id) continue;
		partitionIdList.push(partition.id);
		placeAdd({ path: `/${partition.id}`, level: 'partition', label: partition.label || partition.id, partition: partition.id, meta: { isGitIgnored: Boolean(partition.isGitIgnored), description: partition.description ?? '' } }, MIGDOC_ROOT);
	}
	// the folders of each partition: a folder under its parent when that is a folder of the partition and no
	// folder lies under itself, else at the top of the partition
	const folderPathOf = new Map();
	for (const id of partitionIdList) {
		const arrange = arrangeByPartition[id] ?? { folderList: [], placeByKey: {} };
		const folderById = new Map(arrange.folderList.map((folder) => [folder.id, folder]));
		const isInItself = (folder) => {
			const seen = new Set();
			for (let at = folderById.get(folder.parent); at; at = folderById.get(at.parent)) {
				if (at.id === folder.id || seen.has(at.id)) return true;
				seen.add(at.id);
			}
			return false;
		};
		// a folder is added once its parent is, so the order of the list does not matter
		const pendingList = arrange.folderList.map((folder) => ({ folder, parent: isInItself(folder) ? undefined : folderById.get(folder.parent) }));
		for (let round = 0; pendingList.length > 0 && round <= arrange.folderList.length; round += 1) {
			for (let index = 0; index < pendingList.length; index += 1) {
				const { folder, parent } = pendingList[index];
				const parentPath = parent ? migDocFolderPathBuild(id, parent.id) : `/${id}`;
				if (!placeByPath.has(parentPath)) continue;
				const path = migDocFolderPathBuild(id, folder.id);
				folderPathOf.set(`${id}\n${folder.id}`, path);
				placeAdd({ path, level: 'folder', label: folder.name || MIGDOC_FOLDER_NAME_DEFAULT, partition: id, folderId: folder.id, rank: folder.rank ?? '', meta: { isNameDefault: !folder.name } }, parentPath);
				pendingList.splice(index, 1);
				index -= 1;
			}
		}
	}
	const itemPlaceList = [];
	for (const item of itemList) {
		if (!MIGDOC_KIND_SHOWN_LIST.includes(item.kind) || !partitionIdList.includes(item.partition)) continue;
		const path = migDocPathNormalize(item.pathList?.[0] ?? `/${item.partition}/${item.key}`);
		const where = (arrangeByPartition[item.partition] ?? { placeByKey: {} }).placeByKey[item.key];
		const folderPath = where?.folder ? folderPathOf.get(`${item.partition}\n${where.folder}`) : undefined;
		const kind = migDocKindGet(item.kind);
		const isOverview = path === migDocOverviewPathGet(item.partition);
		const isTutorial = path === migDocTutorialPathGet(item.partition);
		const place = {
			path,
			level: 'item',
			label: item.name || (isOverview ? 'Overview' : isTutorial ? 'Tutorial' : segmentListOf(path).pop()),
			partition: item.partition,
			kind: item.kind,
			item,
			rank: where?.rank ?? '',
			rankRoot: where?.rankRoot ?? '',
			meta: { isOverview, isTutorial, isNameDefault: !item.name, kindLabel: kind?.label ?? item.kind, status: item.status ?? 'found' },
		};
		placeAdd(place, folderPath ?? `/${item.partition}`);
		itemPlaceList.push(placeByPath.get(path));
	}
	// what each place holds: by rank, then folders, the overview, the tutorial, the figures as listed
	const orderOf = (place) => (place.level === 'folder' ? 0 : place.meta.isOverview ? 1 : place.meta.isTutorial ? 2 : 3);
	for (const [path, childPathList] of childPathListByPath) {
		const place = placeByPath.get(path);
		if (place.level !== 'partition' && place.level !== 'folder') continue;
		const indexOf = new Map(childPathList.map((childPath, index) => [childPath, index]));
		childPathList.sort((pathA, pathB) => {
			const placeA = placeByPath.get(pathA);
			const placeB = placeByPath.get(pathB);
			return rankOrderCompare(placeA.rank, placeB.rank) || orderOf(placeA) - orderOf(placeB) || indexOf.get(pathA) - indexOf.get(pathB);
		});
	}
	const countByPath = new Map();
	const countGet = (path) => {
		if (countByPath.has(path)) return countByPath.get(path);
		const place = placeByPath.get(path);
		const count = !place ? 0 : place.level === 'item' ? 1 : (childPathListByPath.get(path) ?? []).reduce((sum, childPath) => sum + countGet(childPath), 0);
		countByPath.set(path, count);
		return count;
	};
	const placeGet = (path) => placeByPath.get(migDocPathNormalize(path));
	const childListGet = (path) => (childPathListByPath.get(migDocPathNormalize(path)) ?? []).map((childPath) => placeByPath.get(childPath));
	const ancestorListGet = (path) => {
		const list = [];
		for (let place = placeGet(path); place; place = place.parentPath === undefined ? undefined : placeByPath.get(place.parentPath)) list.unshift(place);
		return list;
	};
	return {
		placeGet,
		childListGet,
		ancestorListGet,
		countGet,
		partitionList: childListGet(MIGDOC_ROOT),
		itemList: itemPlaceList,
		folderList: [...placeByPath.values()].filter((place) => place.level === 'folder'),
	};
}

// the figures found by words: every word in its name, its path, its kind or the folders it lies in
export function migDocConsoleFind(console_, text) {
	const wordList = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	if (wordList.length === 0) return [];
	return console_.itemList.filter((place) => {
		const haystack = [place.label, place.path, place.meta.kindLabel, ...console_.ancestorListGet(place.path).map((one) => one.label)].join('\n').toLowerCase();
		return wordList.every((word) => haystack.includes(word));
	});
}

// why things cannot be moved into a place ('' when they can): a partition or a folder of the same
// partition, never a folder into itself or into a folder inside it
export function migDocMoveProblemGet(console_, pathList, parentPath) {
	const parent = console_.placeGet(parentPath);
	if (!parent || (parent.level !== 'partition' && parent.level !== 'folder')) return 'Only a partition or a folder holds things.';
	for (const path of pathList) {
		const place = console_.placeGet(path);
		if (!place || (place.level !== 'item' && place.level !== 'folder')) return 'Only figures and folders are filed.';
		if (place.partition !== parent.partition) return 'Things are filed within their partition.';
		if (place.level === 'folder' && console_.ancestorListGet(parent.path).some((one) => one.path === place.path)) return 'A folder cannot go into itself.';
	}
	return '';
}

// the ranks of a place written into an arrange: rankByPath of rankMove (a folder by its path, a figure
// by its item's path), and the moved things filed in the place (a partition: no folder)
function arrangeRankApply(console_, arrange, { parent, rankByPath, movedPathList = [] }) {
	const folderList = arrange.folderList.map((folder) => ({ ...folder }));
	const placeByKey = { ...arrange.placeByKey };
	const folderIdOfParent = parent.level === 'folder' ? parent.folderId : undefined;
	const movedSet = new Set(movedPathList);
	for (const path of new Set([...Object.keys(rankByPath), ...movedPathList])) {
		const place = console_.placeGet(path);
		const rank = rankByPath[path];
		if (place?.level === 'folder' || (!place && path.startsWith(`/${parent.partition}/folder:`))) {
			const folderId = place?.folderId ?? path.split('folder:').pop();
			const folder = folderList.find((one) => one.id === folderId);
			if (!folder) continue;
			if (rank !== undefined) folder.rank = rank;
			if (!movedSet.has(path)) continue;
			if (folderIdOfParent) folder.parent = folderIdOfParent;
			else delete folder.parent;
		} else if (place?.item) {
			const where = { ...(placeByKey[place.item.key] ?? {}) };
			if (rank !== undefined) where.rank = rank;
			if (movedSet.has(path)) {
				if (folderIdOfParent) where.folder = folderIdOfParent;
				else delete where.folder;
			}
			placeByKey[place.item.key] = where;
		}
	}
	return { folderList, placeByKey };
}

// the arrange of a partition with things moved into a place, at an index of what it holds without them
// (absent: the end): each moved gets a rank between its new neighbours, what lies before it and has
// none yet gets one too (rankMove), nothing else is written. answers the arrange, or { problem } when
// the move cannot be made
export function migDocArrangeMove(console_, arrange, pathList, { parentPath, index } = {}) {
	const problem = migDocMoveProblemGet(console_, pathList, parentPath);
	if (problem) return { problem };
	const parent = console_.placeGet(parentPath);
	const movedPathList = pathList.map(migDocPathNormalize);
	const rankOf = (path) => console_.placeGet(path)?.rank ?? '';
	const moved = rankMove({ idList: console_.childListGet(parent.path).map((place) => place.path), rankOf, movedIdList: movedPathList, index });
	return { arrange: arrangeRankApply(console_, arrange, { parent, rankByPath: moved.data.rankById, movedPathList }) };
}

// figures put in another order among every figure (/), or among the figures found: pathList the list as
// shown in that order (by rankRoot, the unranked after), the moved at an index of it without them.
// Every figure spans the partitions: answers the arrange of each partition written { [partition]: arrange }
export function migDocArrangeRootMove(console_, arrangeByPartition, { pathList, movedPathList, index }) {
	const rankOf = (path) => console_.placeGet(path)?.rankRoot ?? '';
	const moved = rankMove({ idList: pathList.map(migDocPathNormalize), rankOf, movedIdList: movedPathList.map(migDocPathNormalize), index });
	const byPartition = {};
	for (const [path, rankRoot] of Object.entries(moved.data.rankById)) {
		const place = console_.placeGet(path);
		if (!place?.item) continue;
		const arrange = byPartition[place.partition] ?? (arrangeByPartition[place.partition] ?? { folderList: [], placeByKey: {} });
		byPartition[place.partition] = { folderList: arrange.folderList, placeByKey: { ...arrange.placeByKey, [place.item.key]: { ...(arrange.placeByKey[place.item.key] ?? {}), rankRoot } } };
	}
	return byPartition;
}

// a new folder at the end of a place (a partition, or a folder of it): the arrange with it, and its id
export function migDocArrangeFolderAdd(console_, arrange, parentPath, folderId) {
	const parent = console_.placeGet(parentPath);
	if (!parent || (parent.level !== 'partition' && parent.level !== 'folder')) return { problem: 'A folder is made in a partition or in a folder.' };
	const path = migDocFolderPathBuild(parent.partition, folderId);
	const folder = { id: folderId, name: '', ...(parent.level === 'folder' ? { parent: parent.folderId } : {}) };
	const withFolder = { folderList: [...arrange.folderList, folder], placeByKey: { ...arrange.placeByKey } };
	const rankOf = (one) => console_.placeGet(one)?.rank ?? '';
	const moved = rankMove({ idList: console_.childListGet(parent.path).map((place) => place.path), rankOf, movedIdList: [path] });
	return { arrange: arrangeRankApply(console_, withFolder, { parent, rankByPath: moved.data.rankById }), path };
}

export function migDocArrangeFolderRename(arrange, folderId, name) {
	return { folderList: arrange.folderList.map((folder) => (folder.id === folderId ? { ...folder, name: String(name ?? '').trim() } : folder)), placeByKey: { ...arrange.placeByKey } };
}

// a folder taken away: what it held goes to the place it lay in, keeping its order there after what is there
export function migDocArrangeFolderRemove(arrange, folderId) {
	const removed = arrange.folderList.find((folder) => folder.id === folderId);
	if (!removed) return arrange;
	const folderList = arrange.folderList.filter((folder) => folder.id !== folderId).map((folder) => {
		if (folder.parent !== folderId) return folder;
		const moved = { ...folder };
		if (removed.parent) moved.parent = removed.parent;
		else delete moved.parent;
		return moved;
	});
	const placeByKey = Object.fromEntries(Object.entries(arrange.placeByKey).map(([key, where]) => {
		if (where?.folder !== folderId) return [key, where];
		const moved = { ...where };
		if (removed.parent) moved.folder = removed.parent;
		else delete moved.folder;
		return [key, moved];
	}));
	return { folderList, placeByKey };
}

// a figure filed in a folder (none: the top of its partition), after what that place holds
export function migDocArrangeItemPlace(console_, arrange, itemKey, parentPath) {
	const parent = console_.placeGet(parentPath);
	if (!parent) return arrange;
	const path = `\n${itemKey}`;
	const rankOf = (one) => console_.placeGet(one)?.rank ?? '';
	const moved = rankMove({ idList: console_.childListGet(parent.path).map((place) => place.path), rankOf, movedIdList: [path] });
	const { [path]: rank, ...rankByPath } = moved.data.rankById;
	const next = arrangeRankApply(console_, arrange, { parent, rankByPath });
	next.placeByKey[itemKey] = { ...(next.placeByKey[itemKey] ?? {}), ...(parent.level === 'folder' ? { folder: parent.folderId } : {}), rank };
	if (parent.level !== 'folder') delete next.placeByKey[itemKey].folder;
	return next;
}

export { MIGDOC_KIND_ARRANGE };
