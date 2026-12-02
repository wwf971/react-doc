import { useState } from 'react';
import { makeAutoObservable, observable } from 'mobx';
import { ORDER_RANK, orderApply, orderIsRank, orderOf } from '@wwf971/react-comp-misc/mui/list-order.js';
import {
	MIGDOC_KIND_ARRANGE, MIGDOC_ROOT, migDocArrangeFolderAdd, migDocArrangeFolderRemove, migDocArrangeFolderRename, migDocArrangeItemPlace, migDocArrangeMove, migDocArrangePathGet,
	migDocArrangeRead, migDocArrangeRootMove, migDocConsoleBuild, migDocConsoleFind, migDocFigureNameOf, migDocFigurePathBuild, migDocMoveProblemGet, migDocOverviewPathGet, migDocPathNormalize, migDocTutorialPathGet,
} from './migdoc-console-model.js';
import { MIGDOC_KIND_SHOWN_LIST, migDocFigureTextStartGet, migDocKindGet, migDocKindLangOf, migDocOverviewTextStartGet } from './migdoc-kind.js';
import { migDocTutorialTextStartGet } from './migdoc-tutorial.js';

// The state of the portal Console (README.md#the-console): the places of the object Diagrams
// (migdoc-console-model.js) as its api says them now, where the reader is (the address of the portal),
// what is found, what is dragged, the name being typed, and every write: folders made, named, taken
// away, things filed, figures made, named, copied, removed. A write is shown at once and written to the
// object; what fails is said in one message.
//
//   const store = useMigDocConsole(config)       config.objectFrontend, config.portal of the portal

const VIEW_KEY = 'migdoc.console.view';

function viewRead() {
	try {
		// icons or a list (viewModeListOf of the kit: 'icon', 'list'); 'icons' is what was kept before
		return ['icon', 'icons'].includes(globalThis.localStorage?.getItem(VIEW_KEY)) ? 'icon' : 'list';
	} catch {
		return 'list';
	}
}

const ORDER_KEY = 'migdoc.console.order';

// the order the lists are shown in ({ mode, isDescending } of the kit's list-order.js), remembered in the browser
function orderRead() {
	try {
		const value = JSON.parse(globalThis.localStorage?.getItem(ORDER_KEY) ?? 'null');
		return value && typeof value.mode === 'string' ? { mode: value.mode, isDescending: Boolean(value.isDescending) } : { mode: ORDER_RANK, isDescending: false };
	} catch {
		return { mode: ORDER_RANK, isDescending: false };
	}
}

// the orders a list of the console offers: its own (lexorank, given by dragging) or by a column; Where only
// where the list spans places (every figure, what is found)
const ORDER_MODE_LIST = [
	{ id: ORDER_RANK, label: 'Your order', tip: 'The order you give it: drag a row or a tile to put it elsewhere' },
	{ id: 'name', label: 'Name', valueOf: (place) => place.label },
	{ id: 'kind', label: 'Kind', valueOf: (place) => (place.level === 'folder' ? 'Folder' : place.meta.isOverview ? 'Overview' : place.meta.kindLabel) },
	{ id: 'where', label: 'Where', isWhere: true },
	{ id: 'path', label: 'Path', valueOf: (place) => (place.level === 'folder' ? '' : place.path) },
];

const idNew = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export class MigDocConsoleStore {
	service = null;
	portal = null;
	find = '';
	// how a place shows what it holds: list | icons, remembered in the browser
	view = viewRead();
	// the order of every list: { mode, isDescending }, remembered in the browser
	order = orderRead();
	dragPathList = [];
	dropOverPath = '';
	// the place whose name is typed where it is shown (a folder or a figure just made, Rename chosen)
	namingPath = '';
	message = '';
	// a change of the folders shown before its item is written: { [partition]: { arrange, token } }
	arrangePendingByPartition = new Map();
	arrangeToken = 0;

	constructor() {
		makeAutoObservable(this, { service: observable.ref, portal: observable.ref, arrangeToken: false });
	}

	bind(service, portal) {
		if (this.service !== service) this.service = service;
		if (this.portal !== portal) this.portal = portal;
	}

	// ---------- what the object holds ----------

	// the partitions its type declares, in their order (one found on disk that is not declared: after)
	get partitionList() {
		return (this.service?.partitionList ?? []).filter((one) => one.id && (one.isDeclared !== false || one.isPresent));
	}

	// the id of the partition a write naming none goes to (the api answers the partition itself)
	get partitionDefault() {
		return this.service?.partitionDefault?.id || this.partitionList[0]?.id || '';
	}

	get arrangeAssetByPartition() {
		const byPartition = new Map();
		for (const asset of this.service?.assetList(MIGDOC_KIND_ARRANGE) ?? []) {
			if (migDocPathNormalize(asset.pathList?.[0]) === migDocArrangePathGet(asset.partition) && !byPartition.has(asset.partition)) byPartition.set(asset.partition, asset);
		}
		return byPartition;
	}

	get arrangeByPartition() {
		const byPartition = {};
		for (const [partition, asset] of this.arrangeAssetByPartition) {
			const read = this.service.assetDataGet(asset.key);
			byPartition[partition] = migDocArrangeRead(read.status === 'done' ? read.data : undefined);
		}
		for (const [partition, pending] of this.arrangePendingByPartition) byPartition[partition] = pending.arrange;
		return byPartition;
	}

	get console() {
		const service = this.service;
		if (!service) return migDocConsoleBuild();
		return migDocConsoleBuild({
			partitionList: this.partitionList,
			itemList: service.assetList().filter((asset) => MIGDOC_KIND_SHOWN_LIST.includes(asset.kind)),
			arrangeByPartition: this.arrangeByPartition,
		});
	}

	// ---------- where the reader is ----------

	get path() {
		return migDocPathNormalize(this.portal?.at ?? '');
	}

	get place() {
		return this.console.placeGet(this.path);
	}

	get ancestorList() {
		return this.console.ancestorListGet(this.path);
	}

	// the nearest place that is: the place itself, else the last of the way to it
	get placeShown() {
		return this.place ?? this.ancestorList[this.ancestorList.length - 1];
	}

	// the partition the reader is in ('' at the top)
	get partition() {
		return this.placeShown?.partition || '';
	}

	go(path, { historyMode = 'push' } = {}) {
		const place = migDocPathNormalize(path);
		this.portal?.atSet(place === MIGDOC_ROOT ? '' : place, { historyMode });
	}

	findSet(text) {
		this.find = String(text ?? '');
	}

	get findList() {
		return migDocConsoleFind(this.console, this.find);
	}

	viewSet(view) {
		this.view = view === 'icon' ? 'icon' : 'list';
		try {
			globalThis.localStorage?.setItem(VIEW_KEY, this.view);
		} catch {
			// a browser keeping nothing: the choice lasts while the page is open
		}
	}

	// ---------- the order of a list ----------

	// the orders a list offers (Where: one spanning places), each in its own words
	orderModeListGet({ isWhereShown = false } = {}) {
		// the order given by dragging says why nothing is dragged while the page writes nothing
		const problem = this.writeProblemGet();
		return ORDER_MODE_LIST.filter((mode) => isWhereShown || !mode.isWhere).map((mode) => {
			if (mode.isWhere) return { ...mode, valueOf: (place) => this.console.ancestorListGet(place.path).filter((one) => one.level === 'partition' || one.level === 'folder').map((one) => one.label).join(' › ') };
			if (mode.id === ORDER_RANK && problem) return { ...mode, tip: `The order you give it by dragging; not now: ${problem}` };
			return mode;
		});
	}

	orderGet(options) {
		return orderOf(this.order, this.orderModeListGet(options));
	}

	orderSet(order) {
		this.order = { mode: order.mode, isDescending: Boolean(order.isDescending) };
		try {
			globalThis.localStorage?.setItem(ORDER_KEY, JSON.stringify(this.order));
		} catch {
			// a browser keeping nothing: the choice lasts while the page is open
		}
	}

	orderIsRank(options) {
		return orderIsRank(this.orderGet(options));
	}

	// what a place holds in the order chosen: its own (by rank, as the model keeps it) or by a column, the
	// folders first
	placeListOrdered(placeList) {
		const order = this.orderGet();
		if (orderIsRank(order)) return placeList;
		const modeList = this.orderModeListGet();
		return [...orderApply(placeList.filter((place) => place.level === 'folder'), order, modeList), ...orderApply(placeList.filter((place) => place.level !== 'folder'), order, modeList)];
	}

	// every figure, or the figures found, in the order chosen: their own order is that of every figure
	// (rankRoot), the unranked after in the order of the object
	rootListOrdered(placeList) {
		return orderApply(placeList, this.orderGet({ isWhereShown: true }), this.orderModeListGet({ isWhereShown: true }), { rankOf: (place) => place.rankRoot });
	}

	// figures put in another order among every figure: pathList the list as shown in its own order, the moved
	// at an index of it without them; ranks written into the arrange of each partition they lie in
	async rootMove(pathList, movedPathList, index) {
		const byPartition = migDocArrangeRootMove(this.console, this.arrangeByPartition, { pathList, movedPathList, index });
		for (const [partition, arrange] of Object.entries(byPartition)) {
			const result = await this.arrangeWrite(partition, () => ({ arrange }), 'every figure ordered');
			if (result.code !== 0) return result;
		}
		return { code: 0 };
	}

	// ---------- what can be written ----------

	// why nothing of a partition can be written now ('' when it can)
	writeProblemGet(partition = this.partition) {
		const service = this.service;
		if (!service) return 'no object Diagrams';
		if (service.isWritable === false) return service.writeUnavailableReason || 'this page does not write';
		const why = partition ? service.partitionWriteUnavailableReasonGet?.(partition) : '';
		return why || '';
	}

	// ---------- dragging and filing ----------

	moveProblemGet(pathList, parentPath) {
		return migDocMoveProblemGet(this.console, pathList, parentPath);
	}

	dragSet(pathList) {
		this.dragPathList = [...(pathList ?? [])];
		if (this.dragPathList.length === 0) this.dropOverPath = '';
	}

	dropOverSet(path) {
		if (this.dropOverPath !== path) this.dropOverPath = path;
	}

	dropIsTaken(parentPath) {
		return this.dragPathList.length > 0 && !this.dragPathList.includes(parentPath) && this.moveProblemGet(this.dragPathList, parentPath) === '';
	}

	async dropOn(parentPath) {
		const pathList = this.dragPathList;
		this.dragSet([]);
		if (pathList.length === 0) return { code: 0 };
		return this.move(pathList, { parentPath });
	}

	async move(pathList, { parentPath, index } = {}) {
		const target = this.console.placeGet(parentPath);
		if (!target) return this.failed('Not filed: the place is gone.');
		// put in another order where it lies, or filed in another place: what the version of the arrange says
		const isOrdered = pathList.every((path) => this.console.placeGet(path)?.parentPath === target.path);
		const what = isOrdered ? 'put in order' : pathList.length === 1 ? 'a figure filed' : 'figures filed';
		return this.arrangeWrite(target.partition, (console_, arrange) => migDocArrangeMove(console_, arrange, pathList, { parentPath, index }), what);
	}

	// ---------- names ----------

	namingSet(path) {
		this.namingPath = String(path ?? '');
	}

	// whether a place's name is typed where it is shown: a folder or a figure, while the page writes
	nameIsTyped(place) {
		if (!place || this.writeProblemGet(place.partition)) return false;
		return place.level === 'folder' || (place.level === 'item' && Boolean(place.item));
	}

	// ---------- folders ----------

	async folderCreate(parentPath = this.placeShown?.path) {
		const parent = this.console.placeGet(parentPath);
		if (!parent || (parent.level !== 'partition' && parent.level !== 'folder')) return this.failed('A folder is made in a partition or in a folder.');
		const folderId = idNew();
		let pathNew = '';
		const result = await this.arrangeWrite(parent.partition, (console_, arrange) => {
			const added = migDocArrangeFolderAdd(console_, arrange, parent.path, folderId);
			pathNew = added.path ?? '';
			return added;
		}, 'a folder made');
		if (result.code === 0 && pathNew) this.namingSet(pathNew);
		return result;
	}

	async folderRename(path, name) {
		const folder = this.console.placeGet(path);
		this.namingSet('');
		if (!folder || folder.level !== 'folder') return this.failed('Not renamed: the folder is gone.');
		if (String(name ?? '').trim() === (folder.meta.isNameDefault ? '' : folder.label)) return { code: 0 };
		return this.arrangeWrite(folder.partition, (_console, arrange) => ({ arrange: migDocArrangeFolderRename(arrange, folder.folderId, name) }), 'a folder renamed');
	}

	async folderRemove(path) {
		const folder = this.console.placeGet(path);
		if (!folder || folder.level !== 'folder') return this.failed('Not taken away: the folder is gone.');
		const isShownInside = this.ancestorList.some((place) => place.path === folder.path);
		const result = await this.arrangeWrite(folder.partition, (_console, arrange) => ({ arrange: migDocArrangeFolderRemove(arrange, folder.folderId) }), 'a folder taken away');
		if (result.code === 0 && isShownInside) this.go(folder.parentPath, { historyMode: 'replace' });
		return result;
	}

	// a change of the folders of a partition: shown at once, written to its item (made when there is none)
	async arrangeWrite(partition, change, what) {
		const problem = this.writeProblemGet(partition);
		if (problem) return this.failed(`Not filed: ${problem}.`);
		const asset = this.arrangeAssetByPartition.get(partition);
		if (asset && !this.arrangePendingByPartition.has(partition) && this.service.assetDataGet(asset.key).status !== 'done') return this.failed('Not filed: the folders are still being read.');
		const result = change(this.console, this.arrangeByPartition[partition] ?? migDocArrangeRead(undefined));
		if (result.problem) return this.failed(`Not filed: ${result.problem}`);
		// what names an item no more is left out
		const keySet = new Set(this.console.itemList.filter((place) => place.partition === partition).map((place) => place.item.key));
		const data = { folderList: result.arrange.folderList, placeByKey: Object.fromEntries(Object.entries(result.arrange.placeByKey).filter(([key]) => keySet.has(key))) };
		this.arrangeToken += 1;
		const token = this.arrangeToken;
		this.arrangePendingByPartition.set(partition, { arrange: migDocArrangeRead(data), token });
		this.message = '';
		const written = asset
			? await this.service.assetWrite(asset.key, data, `the folders of the console: ${what}`)
			: await this.service.assetCreate({ kind: MIGDOC_KIND_ARRANGE, name: 'Folders of the console', pathList: [migDocArrangePathGet(partition)], partition, data });
		this.arrangeWritten(partition, token, written);
		return written?.code === 0 ? { code: 0 } : { code: -1, message: written?.message || 'the folders could not be written' };
	}

	arrangeWritten(partition, token, written) {
		if (this.arrangePendingByPartition.get(partition)?.token === token) this.arrangePendingByPartition.delete(partition);
		if (written?.code !== 0) this.message = `Not filed: ${written?.message || 'the folders could not be written'}`;
	}

	// ---------- figures ----------

	// a new figure of a kind made at once in a place (a partition or a folder; the place shown when not
	// said), named by default, opened with its name typed where it is shown
	async figureCreate(kindId, parentPath = this.placeShown?.path) {
		const kind = migDocKindGet(kindId);
		const parent = this.console.placeGet(parentPath);
		const place = parent && (parent.level === 'partition' || parent.level === 'folder') ? parent : this.console.placeGet(`/${parent?.partition || this.partitionDefault}`);
		if (!kind?.isCreatable || !place) return this.failed('Not made: a figure is made in a partition or in a folder.');
		const problem = this.writeProblemGet(place.partition);
		if (problem) return this.failed(`Not made: ${problem}.`);
		const inPartitionList = this.console.itemList.filter((one) => one.partition === place.partition);
		const usedSet = new Set(inPartitionList.map((one) => one.path.split('/').pop()));
		// the default name, numbered from 2 while one of the partition is named so
		const labelSet = new Set(inPartitionList.map((one) => one.label));
		let name = kind.nameDefault;
		for (let number = 2; labelSet.has(name); number += 1) name = `${kind.nameDefault} ${number}`;
		const path = migDocFigurePathBuild(place.partition, migDocFigureNameOf(name, usedSet));
		const created = await this.service.assetCreate({ kind: kind.id, name, pathList: [path], partition: place.partition, lang: migDocKindLangOf(kind.id), text: migDocFigureTextStartGet(kind.id, name) });
		if (created?.code !== 0) return this.failed(`Not made: ${created?.message || 'the figure could not be written'}`);
		if (place.level === 'folder') await this.arrangeWrite(place.partition, (console_, arrange) => ({ arrange: migDocArrangeItemPlace(console_, arrange, created.data.key, place.path) }), 'a figure filed');
		this.go(path);
		this.namingSet(path);
		return { code: 0, data: { path } };
	}

	// the overview or the tutorial of a partition, made where there is none
	async partItemCreate(partition, which) {
		const problem = this.writeProblemGet(partition);
		if (problem) return this.failed(`Not made: ${problem}.`);
		const isOverview = which === 'overview';
		const path = isOverview ? migDocOverviewPathGet(partition) : migDocTutorialPathGet(partition);
		if (this.console.placeGet(path)) {
			this.go(path);
			return { code: 0 };
		}
		const created = await this.service.assetCreate(isOverview
			? { kind: 'scenes', name: 'Overview', pathList: [path], partition, lang: 'yaml', text: migDocOverviewTextStartGet() }
			: { kind: 'tutorial', name: 'Tutorial', pathList: [path], partition, lang: 'yaml', text: migDocTutorialTextStartGet() });
		if (created?.code !== 0) return this.failed(`Not made: ${created?.message || 'the item could not be written'}`);
		this.go(path);
		return { code: 0 };
	}

	async figureRename(path, name) {
		const place = this.console.placeGet(path);
		this.namingSet('');
		if (!place?.item) return this.failed('Not renamed: the figure is gone.');
		const nameNew = String(name ?? '').trim();
		// the name it had, or the one it was shown by while it had none: nothing to write
		if (nameNew === (place.item.name ?? '') || (!place.item.name && nameNew === place.label)) return { code: 0 };
		const result = await this.service.assetMetaSet(place.item.key, { name: nameNew });
		return result?.code === 0 ? { code: 0 } : this.failed(`Not renamed: ${result?.message || 'the name could not be written'}`);
	}

	// a copy made at once beside it, filed right after it, its name then typed where it is shown
	async figureDuplicate(path) {
		const place = this.console.placeGet(path);
		if (!place?.item || !migDocKindGet(place.kind)?.isFigure) return this.failed('Not copied: only a figure is copied.');
		const read = this.service.assetTextGet(place.item.key);
		if (read.status !== 'done') return this.failed('Not copied: it is still being read.');
		const usedSet = new Set(this.console.itemList.filter((one) => one.partition === place.partition).map((one) => one.path.split('/').pop()));
		const name = `${place.label} (copy)`;
		const pathNew = migDocFigurePathBuild(place.partition, migDocFigureNameOf(name, usedSet));
		const created = await this.service.assetCreate({ kind: place.kind, name, pathList: [pathNew], partition: place.partition, lang: migDocKindLangOf(place.kind), text: read.text });
		if (created?.code !== 0) return this.failed(`Not copied: ${created?.message || 'the copy could not be written'}`);
		const parent = this.console.placeGet(place.parentPath);
		const index = this.console.childListGet(parent.path).findIndex((one) => one.path === place.path) + 1;
		// filed right after it, once the object lists the copy
		const keyNew = created.data.key;
		const filed = await this.arrangeWrite(place.partition, (console_, arrange) => {
			const placed = migDocArrangeItemPlace(console_, arrange, keyNew, parent.path);
			const consoleWith = migDocConsoleBuild({ partitionList: this.partitionList, itemList: [...this.service.assetList().filter((asset) => MIGDOC_KIND_SHOWN_LIST.includes(asset.kind))], arrangeByPartition: { ...this.arrangeByPartition, [place.partition]: placed } });
			return consoleWith.placeGet(pathNew) ? migDocArrangeMove(consoleWith, placed, [pathNew], { parentPath: parent.path, index }) : { arrange: placed };
		}, 'a copy filed');
		if (filed.code === 0) this.namingSet(pathNew);
		return { code: 0, data: { path: pathNew } };
	}

	async figureRemove(path) {
		const place = this.console.placeGet(path);
		if (!place?.item) return this.failed('Not removed: it is gone.');
		const problem = this.writeProblemGet(place.partition);
		if (problem) return this.failed(`Not removed: ${problem}.`);
		const result = await this.service.assetRemove(place.item.key);
		if (result?.code !== 0) return this.failed(`Not removed: ${result?.message || 'it could not be removed'}`);
		if (this.path === place.path) this.go(place.parentPath, { historyMode: 'replace' });
		return { code: 0 };
	}

	failed(message) {
		this.message = message;
		return { code: -1, message };
	}

	messageSet(text) {
		this.message = String(text ?? '');
	}

	messageClear() {
		this.message = '';
	}
}

export function useMigDocConsole(config = {}) {
	const [store] = useState(() => new MigDocConsoleStore());
	store.bind(config.objectFrontend, config.portal);
	return store;
}
