import { ScrollHorizontalStore } from '../../../../main/comp-doc/scroll/ScrollHorizontalStore.js';
import { PathNavHistory } from './PathNav.js';
import { makeAutoObservable, observable, runInAction } from 'mobx';
import { applyNodeChanges } from '@xyflow/react';
import { yamlParse } from '../../../../main/frontend/src/lib/yaml.js';
import { DiagramERStore } from '../card-diagram/DiagramERStore.js';
import { diagramArrangeApply } from '../card-diagram/DiagramArrange.js';
import { diagramArrangerLanesDown } from '../card-diagram/DiagramArrangeLayers.js';
import { diagramNormalize, diagramPlacesGet, nodeSizePlacedOf } from '../card-diagram/DiagramERData.js';
import { diagramSceneSearch } from '../card-diagram/DiagramSearch.js';
import { DiagramSearchStore } from '../card-diagram/DiagramSearchStore.js';
import { SWITCH_FOCUS_PANEL_RESERVE, SWITCH_FOCUS_PANEL_RESERVE_FROM, switchFocusCardOf, switchFocusFrameOf, switchFocusLineOf } from './SwitchFocus.js';
import {
	SWITCH_EMBED_CHROME_HEIGHT, switchCameraBetween, switchCameraChildOf, switchCameraFit, switchCameraParentOf, switchEase, switchEmbedCardRectOf, switchEmbedMapBuild, switchMaskClipBuild, switchMorphBuild,
	SWITCH_DEPTH_MAX_DEFAULT, switchMorphFrameAt, switchMorphStyleBuild, switchPathChain, switchPathChainFrom, switchPathHashRead, switchPathNormalize, switchPathParent, switchPathViewBuild, switchPathViewRead, switchPortalItemStyleBuild, switchPortalStyleBuild, switchRectUnion, switchRouteAnchorRectList,
	switchRouteFind, switchStackItemLayout, switchStepSecondGet, switchPresentationBuild, switchStackHeightIsFull, switchStackPresentationBuild, switchViewDescGet, switchViewFrameIsHidden, switchViewHoverResolve, switchViewListCheck, switchViewListOf, switchViewResolve, switchViewSwitcherIsShown, SWITCH_TITLE_EDIT_ID, SWITCH_TITLE_HEIGHT } from './SwitchData.js';

const SCENE_BOX_TYPE = 'scene-box';
const SCENE_EMBED_TYPE = 'scene-embed';
const SCENE_STACK_TYPE = 'scene-stack';
const STACK_ITEM_MARGIN = 10;
const FLOW_READY_FRAME_MIN = 2;
const FLOW_READY_MS_MAX = 450;
const MEASURE_MS_MAX = 500;

const isMotionReduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The state of one switching viewport (card-diagram-flexible-switch.md). It knows
// the scenes through a provider (a document, or anything generating them from data),
// holds a canvas store of the card diagram framework per scene it has seen, and the
// nodes and edges the one React Flow canvas of the block draws now.
//
//   pathCurrent        the scene shown, or the scene a transition goes to
//   pathFlow           the scene whose nodes are on the canvas (in a portal: the parent)
//                      both name the view of a scene that has views (/overview/er@matrix),
//                      and so does every path below that keys what is drawn: entries,
//                      cameras, measurements, a step. a view is drawn as a scene is
//   nodeListFlow, edgeListFlow   what React Flow is given; nodes of a scene keep their identity
//   plan               the steps of the transition running, null at rest
//   mask               { path, camera } the static drawing over the canvas while its nodes
//                      are replaced, so a swap of nodes is never seen
//   isBoxAdjust        the bounding box of the scene is shown and can be moved and resized
//
// A transition is a list of steps; a step is drawn by frameApply(progress), from any
// clock: stepRun below (requestAnimationFrame), or remotion's frame (seek). Between
// two steps the nodes of the canvas change, under the mask.
// the title of a scene focused: a node of its world, this high, this far above what the
// scene draws (card-diagram-flexible-switch.md#the-title-of-a-scene), larger in proportion in a
// scene wider than SWITCH_TITLE_WIDTH_BASE, so it keeps its weight beside what it names; a width
// guessed from its words until it is measured
export const SWITCH_TITLE_ID = '~title';
export { SWITCH_TITLE_EDIT_ID };
// the draft of an edit descriptor read once: { source, nodeIdSet }
const sceneEditSourceByDesc = new WeakMap();
const SWITCH_TITLE_GAP = 28;
const SWITCH_TITLE_CHAR_WIDTH = 30;
const SWITCH_TITLE_WIDTH_BASE = 1200;

export class SwitchStore {
	provider = null;
	pathCurrent = '';
	pathFlow = '';
	nodeListFlow = [];
	edgeListFlow = [];
	plan = null;
	stepIndex = -1;
	mask = null;
	isCameraReady = false;
	// the deepest a scene inside cards is drawn (switchPresentationBuild depthMax): a block's own
	depthRenderMax = SWITCH_DEPTH_MAX_DEFAULT;
	// where the title of a scene focused stands: left or center (compConfig SceneTitleAlign)
	titleAlign = 'left';
	isBoxAdjust = false;
	message = '';
	box = null;
	measureVersion = 0;
	measurePathList = [];
	flowVersion = 0;
	flowIsInitialized = false;
	captureHint = null;
	embedHeld = null;
	// the commands open (commandOpen): { path, target, point, list }, or none
	command = null;
	// the scene being edited in place (sceneEditStart, the pencil of the bar): { path, status: editing |
	// submitting | error, message, isDirty, token (one per session) }
	sceneEdit = null;
	// the focus chosen in each scene (path, a view named: SwitchFocus.js), the cards of focuses as measured, whether the
	// panel listing them is folded, and the language the scene is read in (the words of the panel)
	focusIdByPath = observable.map({}, { deep: false });
	focusCardSizeByKey = observable.map({}, { deep: false });
	isFocusPanelFolded = false;
	// whether choosing a focus moves the camera to it (the reader's choice in the panel; off: the view stays where it is)
	isFocusCameraFollowing = false;
	language = '';

	// cameraInitial: the camera of the scene it opens on (pathInitial), where a host had it last (the
	// block drawn again after its editor: card-diagram-flexible-switch.md#editing-a-block-of-scenes);
	// with origin ({ x, y }: where the canvas it was taken from stood on the screen), it is moved by how
	// far this canvas stands from that one once its place is known (cameraOriginSettle)
	constructor({ provider, registry, resolve, pathInitial = '', scope = '', cameraInitial = null }) {
		this.registry = registry;
		this.resolve = resolve;
		this.scope = scope;
		this.entryByPath = new Map();
		this.sceneDescByPath = new Map();
		this.viewChosenByKey = observable.map({}, { deep: false });
		this.cameraByPath = new Map();
		this.titleNodeByText = new Map();
		this.embedBodyByKey = new Map();
		this.stackElementByKey = new Map();
		this.stackScrollByKey = new Map();
		this.stackScrollKeyByKey = new Map();
		this.stackAreaByKey = new Map();
		this.stackItemByKey = new Map();
		this.stackHeightFullByKey = new Map();
		this.stackFullKeySet = new Set();
		this.itemInitial = '';
		this.maskElement = null;
		this.maskWorldElement = null;
		this.styleElement = null;
		this.viewportApi = null;
		this.captureHintTimer = 0;
		this.flowWaiterList = [];
		this.measureWaiterList = [];
		this.morph = null;
		this.step = null;
		this.providerVersion = 0;
		this.sceneEditToken = 0;
		this.runToken = 0;
		this.isSeekBusy = false;
		// the camera the canvas had when it left: the block mounted again starts from it
		// (the store is the block's, useSwitchStore). animationStore: the animation layer
		// over it, kept with it (SwitchAnimation)
		this.cameraLive = null;
		this.animationStore = null;
		// the search of the block (searchStoreGet), kept with the store across mounts
		this.searchStore = null;
		// how far the path of the bar is moved when it is wider than its place (SwitchPathBar):
		// its own store, kept with the block
		this.pathScroll = new ScrollHorizontalStore();
		// back and forward over the scenes visited: the history of a path-based view (PathNav.js)
		this.history = new PathNavHistory();
		// what the host of the viewport answers of the links that are no scene (config.linkOpen: another figure, a page
		// of its own): set by the component, read on a click (linkOpenOutside)
		this.hostLinkOpen = null;
		// what the host of the viewport says can be done in a scene, or with a thing of it (config.commandListGet),
		// beside what the provider says: set by the component, read when the reader asks (commandListOf)
		this.hostCommandListGet = null;
		// a focus chosen before its card was measured: its camera, once it is (focusCardMeasured)
		this.focusCameraPending = '';
		makeAutoObservable(this, {
			cameraLive: false, animationStore: false, searchStore: false, pathScroll: false, history: false, isSeekBusy: false, seek: false, seekEnd: false, showAt: false, planRun: false, stepEnter: false, stepExit: false, pathSet: false, stepRun: false, registry: false, resolve: false, scope: false, entryByPath: false, sceneDescByPath: false, viewChosenByKey: false, cameraByPath: false, titleNodeByText: false, embedBodyByKey: false, stackElementByKey: false, stackScrollByKey: false, stackAreaByKey: false, stackItemByKey: false, itemInitial: false, maskElement: false, maskWorldElement: false, styleElement: false, viewportApi: false, hostLinkOpen: false, hostCommandListGet: false,
			captureHintTimer: false, flowWaiterList: false, measureWaiterList: false, morph: false, step: false, providerVersion: false, sceneEditToken: false, runToken: false, stackScrollKeyByKey: false, stackHeightFullByKey: false, stackFullKeySet: false,
			provider: observable.ref, nodeListFlow: observable.shallow, edgeListFlow: observable.shallow, plan: observable.ref, mask: observable.ref, box: observable.ref, embedHeld: observable.ref,
			measurePathList: observable.ref, captureHint: observable.ref, command: observable.ref, sceneEdit: observable.ref, focusIdByPath: false, focusCardSizeByKey: false, focusCameraPending: false,
		}, { autoBind: true });
		this.providerSet(provider, pathInitial);
		// the camera handed over is the reader's own of the scene it opens on, painted from the first frame
		if (cameraInitial && !this.message) {
			const { origin, ...camera } = cameraInitial;
			this.cameraByPath.set(this.pathCurrent, camera);
			this.cameraLive = { ...camera };
			this.cameraOrigin = origin ?? null;
		}
	}

	// ---------- the scenes ----------

	// new scenes: the cached ones are forgotten; the block stays where it is when
	// that scene still exists
	providerSet(provider, pathInitial = '') {
		this.provider = provider;
		this.providerVersion += 1;
		this.command = null;
		// the data the scene was made of changed: an edit left open is of what is gone (one being
		// saved stays: its own save made the change)
		if (this.sceneEdit?.status !== 'submitting') this.sceneEdit = null;
		this.entryByPath.clear();
		this.sceneDescByPath.clear();
		this.embedBodyByKey.clear();
		this.stackScrollKeyByKey.clear();
		this.runToken += 1;
		this.plan = null;
		this.step = null;
		this.morph = null;
		this.mask = null;
		this.embedHeld = null;
		const wanted = switchPathHashRead(pathInitial || this.pathCurrent || provider.root);
		let pathWanted = wanted.path;
		if (wanted.itemId) this.itemInitial = wanted.itemId;
		let isFound = this.pathIsFound(pathWanted);
		// the scene shown still there without the view its path named (new scenes may have other views):
		// the scene is kept, at the view it shows by default, rather than the block going back to its root
		const sceneWanted = switchPathViewRead(pathWanted).path;
		if (!isFound && !pathInitial && sceneWanted !== pathWanted && this.pathIsFound(sceneWanted)) {
			pathWanted = sceneWanted;
			isFound = true;
		}
		if (pathInitial && !isFound) this.message = this.pathMissingText(pathWanted);
		const path = this.pathFocusedOf(isFound ? pathWanted : provider.root);
		this.pathCurrent = path;
		this.flowSet(path);
		this.styleWrite('');
		this.measureVersion += 1;
	}

	// the same scenes made again (a block mounted again builds its provider anew): what
	// the provider answers with from now on, nothing read again
	providerAdopt(provider) {
		this.provider = provider;
	}

	// what the provider says of a scene, asked once. a scene it cannot make says why
	sceneDescGet(scene) {
		if (this.sceneDescByPath.has(scene)) return this.sceneDescByPath.get(scene);
		let desc = null;
		try {
			desc = this.provider.sceneGet(scene);
			if (desc?.viewList) switchViewListCheck(desc, scene);
		} catch (cause) {
			desc = { path: scene, label: scene, diagram: { nodes: [] }, error: String(cause?.message ?? cause) };
		}
		this.sceneDescByPath.set(scene, desc);
		return desc;
	}

	// whether a path names something: a scene, and the view it may name
	pathIsFound(path) {
		const { path: scene, view } = switchPathViewRead(path);
		const desc = this.sceneDescGet(scene);
		return Boolean(desc) && (!view || Boolean(desc.viewList?.some((item) => item.id === view)));
	}

	pathMissingText(path) {
		const { path: scene, view } = switchPathViewRead(path);
		return this.sceneDescGet(scene) ? `The scene ${scene} has no view ${view}.` : `There is no scene ${scene}.`;
	}

	// ---------- the views of a scene ----------

	viewChosenKeyOf(presentation) {
		return `${presentation.path}|${presentation.isEmbedded ? presentation.pathEmbedder ?? '' : 'focused'}`;
	}

	// the path of what focusing a path shows: the view it names, the reader's choice, the default
	pathFocusedOf(pathInput) {
		const { path: scene, view } = switchPathViewRead(pathInput);
		const desc = this.sceneDescGet(scene);
		if (!desc?.viewList) return scene;
		const presentation = switchPresentationBuild(scene);
		return switchPathViewBuild(scene, switchViewResolve(desc, presentation, [view, this.viewChosenByKey.get(this.viewChosenKeyOf(presentation))]));
	}

	// the path of what a scene shows embedded in another: the reader's choice, what the
	// embedding asks for (viewAsked, or a view its path names), the default
	embedPathOf(pathOwner, sceneInput, viewAsked) {
		const { path: scene, view } = switchPathViewRead(sceneInput);
		const desc = this.sceneDescGet(scene);
		if (!desc?.viewList) return scene;
		const presentation = switchPresentationBuild(scene, true, pathOwner);
		return switchPathViewBuild(scene, switchViewResolve(desc, presentation, [this.viewChosenByKey.get(this.viewChosenKeyOf(presentation)), view, viewAsked]));
	}

	// the path of what a card shows while a pointer rests on it, '' for nothing else: no hover
	// view, the view it shows anyway, or a view the reader chose on this card, which stands
	embedHoverPathOf(pathOwner, sceneInput, viewAsked) {
		const { path: scene } = switchPathViewRead(sceneInput);
		const desc = this.sceneDescGet(scene);
		if (!desc?.viewList) return '';
		const presentation = switchPresentationBuild(scene, true, pathOwner);
		if (this.viewChosenByKey.has(this.viewChosenKeyOf(presentation))) return '';
		const view = switchViewHoverResolve(desc, presentation, viewAsked);
		return view ? switchPathViewBuild(scene, view) : '';
	}

	// whether a card showing this path is that view alone, with no frame
	viewFrameIsHidden(path) {
		const { path: scene, view } = switchPathViewRead(path);
		return switchViewFrameIsHidden(this.sceneDescGet(scene), view);
	}

	// the view a portal needs on a card, whatever the pointer does meanwhile, '' for none
	embedHeldPathOf(parent, nodeId) {
		const { embedHeld } = this;
		return embedHeld && embedHeld.parent === parent && embedHeld.nodeId === nodeId ? embedHeld.path : '';
	}

	// a path as the store keys what it draws: without a view named, the view focusing it shows
	pathResolved(path) {
		const { path: scene, view } = switchPathViewRead(path);
		return view ? switchPathViewBuild(scene, view) : this.pathFocusedOf(scene);
	}

	// what a switcher of views shows, in a presentation of a scene; null for a scene without views
	viewSwitcherGet(presentation, viewAsked) {
		const desc = this.sceneDescGet(presentation.path);
		if (!desc?.viewList) return null;
		const path = presentation.isEmbedded ? this.embedPathOf(presentation.pathEmbedder, presentation.path, viewAsked)
			: presentation.path === this.sceneCurrent ? this.pathCurrent : this.pathFocusedOf(presentation.path);
		return {
			viewList: switchViewListOf(desc, presentation).map((view) => ({ id: view.id, label: view.label ?? view.id, description: view.description })),
			view: switchPathViewRead(path).view,
			isShown: switchViewSwitcherIsShown(desc, presentation),
			// how the views are offered: a menu, or tabs over what embeds the scene (a stack item);
			// isSearchable: with a field finding them by their words
			layout: desc.viewSwitcherLayout ?? 'menu',
			isSearchable: Boolean(desc.isViewSearchable),
		};
	}

	// a view chosen, by a program or the reader, for a scene focused or embedded in pathEmbedder.
	// it lasts while the block lives. a scene on the canvas goes there by a switch
	viewSet({ path = this.pathCurrent, view, pathEmbedder = null }) {
		const { path: scene } = switchPathViewRead(path);
		const desc = this.sceneDescGet(scene);
		if (!desc?.viewList?.some((item) => item.id === view)) {
			this.message = this.pathMissingText(switchPathViewBuild(scene, view));
			return false;
		}
		const presentation = switchPresentationBuild(scene, Boolean(pathEmbedder), pathEmbedder);
		this.viewChosenByKey.set(this.viewChosenKeyOf(presentation), view);
		const pathTo = switchPathViewBuild(scene, view);
		if (presentation.isFocused && this.sceneCurrent === scene && this.pathCurrent !== pathTo) return this.pathSet(pathTo);
		return true;
	}

	// ---------- the entries ----------

	entryGet(pathInput) {
		const path = this.pathResolved(pathInput);
		let entry = this.entryByPath.get(path);
		if (entry) return entry;
		const { path: scene, view } = switchPathViewRead(path);
		const descScene = this.sceneDescGet(scene);
		const desc = descScene && (descScene.error ? descScene : switchViewDescGet(descScene, view));
		if (!desc) return null;
		const canvas = new DiagramERStore('', this.resolve, 620, this.registry);
		entry = { path, desc, canvas };
		this.entrySourceLoad(entry);
		if (desc.error) canvas.loadState = { status: 'error', message: desc.error };
		this.entryByPath.set(path, entry);
		return entry;
	}

	// a box written in the scene's description is a bounding box node of the diagram,
	// the one form the rest of the layer reads
	// isMeasuredKept: the same cards, their lines routed again (entryRouteMeasured): what was measured of them holds
	entrySourceLoad(entry, isMeasuredKept = false) {
		const { diagram, box } = entry.desc;
		// a stack at full height is a node as tall as what it holds
		const nodes = (diagram.nodes ?? []).map((node) => (node.renderer?.type === SCENE_STACK_TYPE && this.stackHeightIsFullOf(entry.path, node) ? { ...node, size: { ...node.size, height: 'auto' } } : node));
		if (box && !nodes.some((node) => node.renderer?.type === SCENE_BOX_TYPE)) {
			nodes.push({ id: 'scene-box', renderer: { type: SCENE_BOX_TYPE }, position: { x: box.x, y: box.y }, size: { width: box.width, height: box.height }, data: {} });
		}
		// a provider may give its lines one style object, its nodes one renderer: each is written out
		// where it stands. JSON, not YAML: a scene of thousands of entries is read in milliseconds
		entry.canvas.sourceLoad(JSON.stringify({ version: 1, ...diagram, nodes }), isMeasuredKept);
	}

	// a scene a provider laid out from an estimate of its cards (routeWhenMeasured: the options of the
	// arranger lanes-down) has its lines routed again once every card is measured: the cards stay
	// where they are, the lines keep the room they were given from where the cards really end, so a
	// card drawn taller or shorter than its estimate brings no line onto another. Again when a size
	// changes; a scene measured as it was is left alone
	entryRouteMeasured(entry) {
		const option = entry.desc?.routeWhenMeasured;
		if (!option || entry.desc.error || !this.isEntryMeasured(entry)) return;
		const diagram = entry.desc.diagram;
		const sizeOf = (node) => {
			const measured = entry.canvas.measurements[node.id];
			const size = node.size ?? {};
			if (!measured || (typeof size.width === 'number' && typeof size.height === 'number')) return null;
			return { width: typeof size.width === 'number' ? size.width : Math.round(measured.width), height: typeof size.height === 'number' ? size.height : Math.round(measured.height) };
		};
		const sizeById = new Map((diagram.nodes ?? []).map((node) => [node.id, sizeOf(node)]).filter(([, size]) => size));
		const signature = JSON.stringify([...sizeById]);
		if (entry.routeMeasuredSignature === signature) return;
		entry.routeMeasuredSignature = signature;
		try {
			const nodes = (diagram.nodes ?? []).map((node) => (sizeById.has(node.id) ? { ...node, size: sizeById.get(node.id) } : node));
			const routed = diagramArrangeApply({ version: 1, ...diagram, nodes }, diagramArrangerLanesDown, { registry: this.registry, ...option }).diagram;
			const routeById = new Map(routed.connections.map((connection) => [connection.id, connection]));
			const connections = (diagram.connections ?? []).map((connection) => {
				const done = routeById.get(connection.id);
				return done ? { ...connection, route: done.route, ...(done.label ? { label: done.label } : {}) } : connection;
			});
			entry.desc = { ...entry.desc, diagram: { ...diagram, connections } };
			this.entrySourceLoad(entry, true);
			if (entry.path === this.pathFlow && !this.plan) this.flowRefresh(entry.path);
		} catch {
			// the lines stay as the provider routed them
		}
	}

	graphNodeListOf(entry) {
		return entry?.canvas.graph?.nodes ?? [];
	}

	// what shows another scene in a scene: a card, or an item of a scrolling stack
	embedListOf(path) {
		const embedOfItem = (node, holder, itemId, pathHover = '') => ({ id: node.id, ...(itemId ? { itemId } : {}), node, scene: switchPathViewRead(holder.scene).path, path: pathHover || this.embedPathOf(path, holder.scene, holder.view), box: holder.box, padding: holder.padding, isFrameHidden: Boolean(holder.isFrameHidden) });
		return this.graphNodeListOf(this.entryGet(path)).flatMap((node) => {
			if (node.renderer.type === SCENE_EMBED_TYPE) return [embedOfItem(node, node.data, '', this.embedHoverPathOf(path, node.data.scene, node.data.viewHover))];
			if (node.renderer.type === SCENE_STACK_TYPE) return (node.data.itemList ?? []).filter((item) => item.scene).map((item) => embedOfItem(node, item, item.id));
			return [];
		});
	}

	// whichever view of the scene `child` it is that the card shows
	embedOf(parent, child) {
		const { path: scene } = switchPathViewRead(child);
		return this.embedListOf(parent).find((embed) => embed.scene === scene);
	}

	// the nearest scene above a path that embeds it, at the view doing so: the view focusing
	// it shows if that one does, else another; else the first scene above it
	embedderOf(path) {
		const { path: scene } = switchPathViewRead(path);
		for (const parent of switchPathChain(switchPathParent(scene)).reverse()) {
			const viewList = this.sceneDescGet(parent)?.viewList ?? [];
			const pathList = [this.pathFocusedOf(parent), ...viewList.map((view) => switchPathViewBuild(parent, view.id))];
			const pathFound = pathList.find((item) => this.embedOf(item, scene));
			if (pathFound) return pathFound;
		}
		return '';
	}

	isSharedBetween(from, to) {
		const idSetFrom = new Set(this.graphNodeListOf(this.entryGet(from)).map((node) => node.id));
		return this.graphNodeListOf(this.entryGet(to)).some((node) => node.renderer.type !== SCENE_BOX_TYPE && idSetFrom.has(node.id));
	}

	labelGet(path) {
		return this.provider.labelGet(switchPathViewRead(path).path);
	}

	// the scene shown, without the view it is at
	get sceneCurrent() {
		return switchPathViewRead(this.pathCurrent).path;
	}

	// the places of the scene shown, from the root of the provider: nothing above it (switchPathChainFrom)
	get pathChain() {
		return switchPathChainFrom(this.sceneCurrent, this.provider?.root);
	}

	get descCurrent() {
		return this.entryGet(this.pathCurrent)?.desc ?? null;
	}

	get loadError() {
		const state = this.entryGet(this.pathCurrent)?.canvas.loadState;
		return state?.status === 'error' ? state.message : '';
	}

	// a segment of the path: the scenes beside it, for its menu
	siblingListGet(path) {
		const parent = switchPathParent(path);
		return parent ? this.provider.childListGet(parent) : [];
	}

	// ---------- geometry ----------

	measurementSet(path, nodeId, size) {
		const entry = this.entryByPath.get(this.pathResolved(path));
		if (!entry) return;
		const previous = entry.canvas.measurements[nodeId];
		if (previous && Math.abs(previous.width - size.width) < 0.5 && Math.abs(previous.height - size.height) < 0.5) return;
		entry.canvas.measurementSet(nodeId, size);
		this.entryRouteMeasured(entry);
		this.measureVersion += 1;
		this.measureWaiterCheck();
		// a background around cards on the canvas follows them as they are measured, and so does
		// the title above the scene
		if (path === this.pathFlow && !this.plan) {
			const isAround = entry.canvas.graph?.nodes.some((node) => node.around);
			const title = this.titleFlowNodeOf(path);
			this.nodeListFlow = this.nodeListFlow.map((node) => {
				if (node.id === SWITCH_TITLE_ID) return title && (title.position.x !== node.position.x || title.position.y !== node.position.y || title.data.node !== node.data.node) ? { ...node, position: title.position, style: title.style, data: title.data } : node;
				return isAround && node.data?.node?.around ? this.flowNodeDecorate(entry, node) : node;
			});
			// the width of the title known: the camera at rest takes it in
			if (nodeId === SWITCH_TITLE_ID && this.isCameraReady && path === this.pathCurrent && !this.cameraByPath.has(path)) this.cameraApply(this.cameraDefaultGet(path));
		}
		// a stack at full height gets its height as its items are drawn: the camera follows,
		// until the reader has moved it
		if (this.isCameraReady && !this.plan && path === this.pathCurrent && !this.cameraByPath.has(path) && this.graphNodeListOf(entry).some((node) => node.renderer.type === SCENE_STACK_TYPE && node.size.height === 'auto')) {
			this.cameraApply(this.cameraDefaultGet(path));
		}
	}

	nodeSizeOf(entry, node) {
		// a background around other nodes is as large as they make it
		if (node.around) return this.entryPlacesGet(entry).sizeById.get(node.id) ?? { width: 1, height: 1 };
		const measured = entry.canvas.measurements[node.id];
		const size = {
			width: node.size.width === 'auto' ? measured?.width ?? node.sizeDefault.width : node.size.width,
			height: node.size.height === 'auto' ? measured?.height ?? node.sizeDefault.height : node.size.height,
		};
		// a node a placer of the diagram sizes (a feature of the registry: diagramPlacesGet)
		return entry.canvas.graph?.layout.placerList?.length ? nodeSizePlacedOf(size, this.entryPlacesGet(entry).sizeById.get(node.id)) : size;
	}

	// where the nodes of a scene stand, as its canvas places them: a container scrolled and seen at
	// its full height by its reader as on its canvas (DiagramERStore: containScrollById,
	// containHeightFullIdSet), so every drawing of the scene agrees
	entryPlacesGet(entry) {
		const graph = entry.canvas.graph;
		return graph ? diagramPlacesGet(graph.nodes, graph.layout, entry.canvas.measurements, null, { scrollById: entry.canvas.containScrollById, heightFullIdSet: entry.canvas.containHeightFullIdSet }) : { positions: new Map(), sizeById: new Map(), clipById: new Map(), containById: new Map() };
	}

	entryPositionsGet(entry) {
		return this.entryPlacesGet(entry).positions;
	}

	// the canvas model of the scene on the canvas (its containers scrolled there, read by their cards)
	flowCanvasGet() {
		return this.entryByPath.get(this.pathResolved(this.pathFlow))?.canvas ?? null;
	}

	// the containers of the scene on the canvas and what they hold, as its canvas placed them last: a
	// container scrolled or seen at its full height, a card it holds measured anew, moves them
	// (SwitchCanvas.jsx follows containPlaced). Nothing while a plan or a morph moves the nodes
	flowContainRefresh() {
		const canvas = this.flowCanvasGet();
		if (!canvas?.graph || this.plan || canvas.containPlaced.size === 0) return;
		const canvasNodeById = new Map(canvas.nodeList.map((node) => [node.id, node]));
		this.nodeListFlow = this.nodeListFlow.map((node) => {
			if (!canvas.containPlaced.has(node.id) && !canvas.containerOf.has(node.id)) return node;
			const placed = canvasNodeById.get(node.id);
			if (!placed || (placed.position.x === node.position.x && placed.position.y === node.position.y && placed.style === node.style)) return node;
			return { ...node, position: placed.position, style: placed.style };
		});
	}

	// the box of a scene: a region named by a bounding box node, a rect, the first
	// bounding box node, or everything drawn
	sceneBoxGet(path, region) {
		void this.measureVersion;
		const entry = this.entryGet(path);
		if (!entry?.canvas.graph) return { x: 0, y: 0, width: 100, height: 100 };
		if (region && typeof region === 'object') return region;
		const nodes = entry.canvas.graph.nodes;
		const positions = this.entryPositionsGet(entry);
		const rectOf = (node) => ({ ...positions.get(node.id), ...this.nodeSizeOf(entry, node) });
		const boxNode = region ? nodes.find((node) => node.renderer.type === SCENE_BOX_TYPE && node.id === region) : nodes.find((node) => node.renderer.type === SCENE_BOX_TYPE);
		if (boxNode) return rectOf(boxNode);
		// the cards, and the anchors a line is led through past them (with room for a label there)
		const nodeById = new Map(nodes.map((node) => [node.id, node]));
		const anchorRectList = switchRouteAnchorRectList(entry.canvas.graph.connections,
			(nodeId) => (nodeById.has(nodeId) && positions.get(nodeId) ? rectOf(nodeById.get(nodeId)) : null),
			(nodeId, handleId) => nodeById.get(nodeId)?.handles?.find((handle) => handle.id === handleId)?.anchor?.side ?? null);
		return switchRectUnion([...nodes.filter((node) => node.renderer.type !== SCENE_BOX_TYPE).map(rectOf), ...anchorRectList]) ?? { x: 0, y: 0, width: 100, height: 100 };
	}

	// whether the box of a scene is one somebody chose: then an embedding shows that part
	// alone. what a scene draws has no such edge: its lines may run outside its cards
	sceneBoxIsChosen(path, region) {
		return Boolean(region) || this.graphNodeListOf(this.entryGet(path)).some((node) => node.renderer.type === SCENE_BOX_TYPE);
	}

	cameraDefaultGet(path) {
		return switchCameraFit(this.sceneBoxFocusedGet(path), this.cameraFitBoxGet(path));
	}

	// what a camera of a scene fits into: the viewport, less the strip its panel of focuses keeps at the right (the panel
	// open, the viewport wide enough to spare it)
	cameraFitBoxGet(path) {
		const box = this.box ?? { width: 800, height: 600 };
		const isReserved = !this.isFocusPanelFolded && box.width >= SWITCH_FOCUS_PANEL_RESERVE_FROM && this.focusListOf(path).length > 0;
		return isReserved ? { width: box.width - SWITCH_FOCUS_PANEL_RESERVE, height: box.height } : box;
	}

	cameraOf(path) {
		return this.cameraByPath.get(path) ?? this.cameraDefaultGet(path);
	}

	embedBodySet(nodeId, scene, body) {
		const key = `${nodeId}|${scene}`;
		const previous = this.embedBodyByKey.get(key);
		if (previous && previous.x === body.x && previous.y === body.y && previous.width === body.width && previous.height === body.height) return;
		this.embedBodyByKey.set(key, body);
	}

	// the body of an embedding card in the coordinates of the card
	embedBodyGet(node) {
		const scene = switchPathViewRead(node.data.scene).path;
		const measured = this.embedBodyByKey.get(`${node.id}|${scene}`);
		if (measured) return measured;
		const width = typeof node.size.width === 'number' ? node.size.width : node.sizeDefault.width;
		const height = typeof node.size.height === 'number' ? node.size.height : node.sizeDefault.height;
		return { x: 0, y: SWITCH_EMBED_CHROME_HEIGHT, width, height: height - SWITCH_EMBED_CHROME_HEIGHT };
	}

	// the embedded world in the coordinates of the parent scene
	embedPlaceGet(parent, embed) {
		const entry = this.entryGet(parent);
		const { node } = embed;
		const position = this.entryPositionsGet(entry).get(node.id) ?? { x: 0, y: 0 };
		const box = this.sceneBoxGet(embed.path, embed.box);
		if (embed.itemId) {
			const key = this.stackKey(parent, node.id);
			const area = this.stackAreaByKey.get(key);
			const item = this.stackItemByKey.get(`${key}|${embed.itemId}`);
			if (area && item) {
				const scroll = this.stackScrollGet(key);
				const body = { x: position.x + area.x + item.x, y: position.y + area.y + item.y - scroll, width: item.width, height: item.height };
				const top = Math.max(body.y, position.y + area.y);
				const bottom = Math.min(body.y + body.height, position.y + area.y + area.height);
				return { body, map: switchStackItemLayout(item.width, box, embed.padding).map, rectVisible: { x: body.x, y: top, width: body.width, height: Math.max(0, bottom - top) } };
			}
		}
		const bodyMeasured = this.embedBodyGet(node);
		// a view alone in its card fills the card, with no margin, not the body under a title
		const isFrameHidden = embed.isFrameHidden || this.viewFrameIsHidden(embed.path);
		const bodyLocal = isFrameHidden ? switchEmbedCardRectOf(bodyMeasured) : bodyMeasured;
		const body = { ...bodyLocal, x: position.x + bodyLocal.x, y: position.y + bodyLocal.y };
		return { body, map: switchEmbedMapBuild(body, box, isFrameHidden ? 0 : embed.padding), rectVisible: body };
	}

	// ---------- a scrolling stack ----------

	// a stack is drawn several times (on the canvas, embedded, over the canvas as the
	// mask): its scroll position is one, here, by the scene it belongs to and its node
	stackKey(path, nodeId) {
		const key = `${path}|${nodeId}`;
		const node = this.graphNodeListOf(this.entryGet(path)).find((item) => item.id === nodeId);
		const focusPath = node?.renderer.type === SCENE_STACK_TYPE && node.data.focusPath;
		this.stackScrollKeyByKey.set(key, focusPath ? `${switchPathNormalize(focusPath)}|${nodeId}` : key);
		if (node?.renderer.type === SCENE_STACK_TYPE && node.size.height === 'auto') this.stackFullKeySet.add(key);
		else this.stackFullKeySet.delete(key);
		return key;
	}

	// which height a stack has is one for the copies of one presentation, by the scene
	// it belongs to and its node, as its scroll position is
	stackHeightKeyOf(path, node) {
		const presentation = switchStackPresentationBuild(node.data ?? {}, switchPresentationBuild(path));
		const owner = node.data?.focusPath ? switchPathNormalize(node.data.focusPath) : path;
		return { key: `${owner}|${node.id}|${presentation.isEmbedded ? 'embedded' : 'focused'}`, presentation };
	}

	stackHeightIsFullOf(path, node) {
		const { key, presentation } = this.stackHeightKeyOf(path, node);
		return switchStackHeightIsFull(node.data ?? {}, presentation, this.stackHeightFullByKey.get(key));
	}

	// whether a stack of a scene is at full height
	stackHeightIsFull({ path = this.pathCurrent, nodeId }) {
		const node = this.graphNodeListOf(this.entryGet(path)).find((item) => item.id === nodeId);
		return node?.renderer.type === SCENE_STACK_TYPE && node.size.height === 'auto';
	}

	// a stack set to full height, or back to the height of its node, by a program or its
	// button: for the presentation it has in that scene. the scenes drawing it are read again
	stackHeightFullSet({ path = this.pathCurrent, nodeId, isFull }) {
		const nodeOf = (entry) => (entry.desc.diagram.nodes ?? []).find((node) => node.id === nodeId && node.renderer?.type === SCENE_STACK_TYPE);
		const entryAsked = this.entryGet(path);
		const nodeAsked = entryAsked && nodeOf(entryAsked);
		if (!nodeAsked) return false;
		const { key } = this.stackHeightKeyOf(path, nodeAsked);
		this.stackHeightFullByKey.set(key, isFull);
		for (const entry of this.entryByPath.values()) {
			const node = nodeOf(entry);
			if (!node || this.stackHeightKeyOf(entry.path, node).key !== key) continue;
			this.entrySourceLoad(entry);
			this.stackAreaByKey.delete(`${entry.path}|${nodeId}`);
			this.cameraByPath.delete(entry.path);
			// on the canvas the camera stays: the top of the stack and the button just pressed
			// do not move, and only the bottom edge does. kept as the reader's own, nothing refits it
			if (entry.path === this.pathCurrent && this.viewportApi && this.isCameraReady && !this.plan) this.cameraByPath.set(entry.path, { ...this.viewportApi.viewportGet() });
			if (entry.path === this.pathFlow) this.flowRefresh(entry.path);
		}
		this.measureVersion += 1;
		return true;
	}

	stackScrollGet(key) {
		if (this.stackFullKeySet.has(key)) return 0;
		return this.stackScrollByKey.get(this.stackScrollKeyByKey.get(key) ?? key) ?? 0;
	}

	stackElementAdd(key, element) {
		if (!this.stackElementByKey.has(key)) this.stackElementByKey.set(key, new Set());
		this.stackElementByKey.get(key).add(element);
		element.scrollTop = this.stackScrollGet(key);
	}

	stackElementSync(key, element) {
		const top = this.stackScrollGet(key);
		if (Math.abs(element.scrollTop - top) >= 1) element.scrollTop = top;
	}

	stackElementRemove(key, element) {
		this.stackElementByKey.get(key)?.delete(element);
	}

	stackAreaSet(key, area) {
		this.stackAreaByKey.set(key, area);
		this.measureWaiterCheck();
	}

	stackItemSet(key, itemId, place) {
		this.stackItemByKey.set(`${key}|${itemId}`, place);
		this.measureWaiterCheck();
	}

	// the reader scrolled one drawing: the others follow
	stackScrollReport(key, element) {
		if (this.plan) return;
		const top = this.stackScrollGet(key);
		if (Math.abs(top - element.scrollTop) < 1) return;
		// cut short while its items are still getting their height: not the reader's doing
		if (element.scrollTop < top && element.scrollTop + element.clientHeight >= element.scrollHeight - 1) return;
		element.dataset.isSettled = '1';
		this.stackScrollSet(key, element.scrollTop);
	}

	stackScrollSet(key, top) {
		const keyScroll = this.stackScrollKeyByKey.get(key) ?? key;
		this.stackScrollByKey.set(keyScroll, top);
		for (const [keyElement, elements] of this.stackElementByKey) {
			if ((this.stackScrollKeyByKey.get(keyElement) ?? keyElement) !== keyScroll) continue;
			for (const element of elements) {
				if (Math.abs(element.scrollTop - top) >= 1) element.scrollTop = top;
			}
		}
	}

	// the stack of a scene holding an item, by the item's id
	stackOfItem(path, itemId) {
		return this.graphNodeListOf(this.entryGet(path)).find((node) => node.renderer.type === SCENE_STACK_TYPE && (node.data.itemList ?? []).some((item) => item.id === itemId));
	}

	// the scroll position showing an item: where it is, when it is already in view
	stackScrollTargetGet(key, itemId) {
		const area = this.stackAreaByKey.get(key);
		const item = this.stackItemByKey.get(`${key}|${itemId}`);
		const scroll = this.stackScrollGet(key);
		if (!area || !item) return scroll;
		if (item.top >= scroll && item.top + item.fullHeight <= scroll + area.height) return scroll;
		return Math.max(0, Math.min(area.contentHeight - area.height, item.top - STACK_ITEM_MARGIN));
	}

	// a stack scrolled by a program: to an item, or to a position. gliding, or at once
	scrollTo({ path = this.pathCurrent, nodeId, itemId, top, isInstant = false }) {
		const nodeIdFound = nodeId ?? this.stackOfItem(path, itemId)?.id;
		if (!nodeIdFound) return false;
		const key = this.stackKey(path, nodeIdFound);
		const target = top ?? this.stackScrollTargetGet(key, itemId);
		if (isInstant) {
			this.stackScrollSet(key, target);
			return true;
		}
		return this.planRun([{ type: 'scroll', path, nodeId: nodeIdFound, itemId, top: target }], this.pathCurrent);
	}

	// ---------- the nodes on the canvas ----------

	flowNodeDecorate(entry, node) {
		const nodeGraph = node.data?.node;
		if (!nodeGraph) return node;
		// a scene embedded as a part of this one (isFrameHidden) is no way to it, unless the node names a link
		const link = nodeGraph.link ?? (nodeGraph.renderer.type === SCENE_EMBED_TYPE && !nodeGraph.data.isFrameHidden ? nodeGraph.data.scene : undefined);
		const isBox = nodeGraph.renderer.type === SCENE_BOX_TYPE;
		const measured = entry.canvas.measurements[node.id];
		return {
			...node,
			draggable: isBox && this.isBoxAdjust,
			selectable: false,
			zIndex: isBox ? 900 : node.zIndex,
			className: [link ? 'is-linked' : '', node.className ?? ''].filter(Boolean).join(' ') || undefined,
			initialWidth: measured?.width,
			initialHeight: measured?.height,
			position: this.entryPositionsGet(entry).get(node.id) ?? node.position,
			...(nodeGraph.around ? { style: { ...node.style, ...this.nodeSizeOf(entry, nodeGraph) } } : {}),
		};
	}

	flowListOf(path) {
		const entry = this.entryGet(path);
		if (!entry) return { nodeList: [], edgeList: [] };
		const title = this.titleFlowNodeOf(path);
		return { nodeList: [...entry.canvas.nodeList.map((node) => this.flowNodeDecorate(entry, node)), ...(title ? [title] : [])], edgeList: [...entry.canvas.edgeList] };
	}

	flowSet(path) {
		const { nodeList, edgeList } = this.flowListOf(path);
		this.pathFlow = path;
		this.nodeListFlow = nodeList;
		this.edgeListFlow = edgeList;
		this.flowVersion += 1;
		this.flowIsInitialized = false;
	}

	// the scene on the canvas read again. its nodes keep what React Flow measured of them: a
	// node it has not measured is hidden until it has, which would make them flash
	flowRefresh(path) {
		const { nodeList, edgeList } = this.flowListOf(path);
		const measuredById = new Map(this.nodeListFlow.map((node) => [node.id, node.measured]));
		this.nodeListFlow = nodeList.map((node) => (measuredById.get(node.id) ? { ...node, measured: measuredById.get(node.id) } : node));
		this.edgeListFlow = edgeList;
		this.flowVersion += 1;
	}

	// what React Flow reports of its nodes: measured sizes, the drag of the box
	nodeListChange(changeList) {
		if (changeList.length === 0) return;
		this.nodeListFlow = applyNodeChanges(changeList, this.nodeListFlow.slice());
	}

	flowInitializedSet(isInitialized) {
		this.flowIsInitialized = isInitialized;
		if (isInitialized) this.flowWaiterCheck();
	}

	flowWaiterCheck() {
		if (!this.flowIsInitialized) return;
		const list = this.flowWaiterList;
		this.flowWaiterList = [];
		for (const resolve of list) resolve();
	}

	// the nodes just put on the canvas are measured, and their lines drawn
	flowReady() {
		return new Promise((resolve) => {
			let isDone = false;
			const done = () => {
				if (isDone) return;
				isDone = true;
				clearTimeout(timer);
				let count = FLOW_READY_FRAME_MIN;
				const frame = () => {
					count -= 1;
					if (count <= 0) resolve();
					else requestAnimationFrame(frame);
				};
				requestAnimationFrame(frame);
			};
			const timer = setTimeout(done, FLOW_READY_MS_MAX);
			this.flowWaiterList.push(done);
			if (this.flowIsInitialized) this.flowWaiterCheck();
		});
	}

	// ---------- measuring a scene before it is shown ----------

	isEntryMeasured(entry) {
		return this.graphNodeListOf(entry).every((node) => {
			// where the items of a stack are is known only once it was drawn
			if (node.renderer.type === SCENE_STACK_TYPE) {
				const key = this.stackKey(entry.path, node.id);
				return this.stackAreaByKey.has(key) && (node.data.itemList ?? []).every((item) => this.stackItemByKey.has(`${key}|${item.id}`));
			}
			return node.renderer.type === SCENE_BOX_TYPE || (node.size.width !== 'auto' && node.size.height !== 'auto') || entry.canvas.measurements[node.id];
		});
	}

	measureWaiterCheck() {
		this.measureWaiterList = this.measureWaiterList.filter((waiter) => {
			const isDone = waiter.pathList.every((path) => this.isEntryMeasured(this.entryGet(path)));
			if (!isDone) return true;
			// two frames more: what the scene embeds settles; then the host draws nothing
			requestAnimationFrame(() => requestAnimationFrame(() => {
				waiter.resolve();
				if (this.measureWaiterList.length === 0) runInAction(() => { this.measurePathList = []; });
			}));
			return false;
		});
	}

	// the off-screen host (SwitchCanvas) draws these scenes once, so their sizes are
	// known: a camera and a morph need them before the nodes reach the canvas
	scenesMeasured(pathList) {
		const pending = pathList.filter((path) => {
			const entry = this.entryGet(path);
			return entry && !this.isEntryMeasured(entry);
		});
		if (pending.length === 0) return Promise.resolve();
		this.measurePathList = [...new Set([...this.measurePathList, ...pending])];
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.measureWaiterList = this.measureWaiterList.filter((waiter) => waiter.resolve !== finish);
				if (this.measureWaiterList.length === 0) runInAction(() => { this.measurePathList = []; });
				finish();
			}, MEASURE_MS_MAX);
			const finish = () => {
				clearTimeout(timer);
				resolve();
			};
			this.measureWaiterList.push({ pathList: pending, resolve: finish });
		});
	}

	// ---------- the viewport ----------

	// ---------- the commands of a scene ----------

	// what a reader can do in the scene shown, or with a card or a line of it, as the provider says
	// (provider.commandListGet(path, target): card-diagram-flexible-switch.md#commands), and after it what
	// the host of the viewport says (config.commandListGet, the same call): the panel of the commands, at
	// point (in the canvas box, px). target: { kind: canvas | node | line, node?, connection?, position (on
	// the canvas) }. Nothing to do there: nothing opens
	// each answers a list of commands, or { heading?, placeholder?, list }: the words of the panel (the
	// provider's first). the path given is the scene's, its view in target.view
	commandListOf(target) {
		const { path, view } = switchPathViewRead(this.pathCurrent);
		const asked = { ...target, view: view ?? '' };
		const read = (answer) => (Array.isArray(answer) ? { list: answer } : { list: answer?.list ?? [], heading: answer?.heading, placeholder: answer?.placeholder });
		const provider = read(this.plan || !this.provider?.commandListGet ? null : this.provider.commandListGet(path, asked));
		const host = read(this.plan || !this.hostCommandListGet ? null : this.hostCommandListGet(path, asked));
		return { list: [...provider.list, ...host.list], heading: provider.heading ?? host.heading, placeholder: provider.placeholder ?? host.placeholder };
	}

	// target.actionId: the panel opened in the state of that command (a link command:{id})
	commandOpen(target, point) {
		const answer = this.commandListOf(target);
		if (answer.list.length === 0) { this.command = null; return false; }
		this.command = { path: this.pathCurrent, target, point, ...answer, actionId: target.actionId ?? '' };
		return true;
	}

	// the commands of the scene, opened from a button rather than the canvas: near the top of the canvas
	commandOpenCentered() {
		const camera = this.viewportApi?.viewportGet() ?? { x: 0, y: 0, zoom: 1 };
		const point = { x: Math.max(8, (this.box?.width ?? 600) / 2 - 150), y: 12 };
		return this.commandOpen({ kind: 'canvas', position: { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom } }, point);
	}

	commandClose() {
		if (this.command) this.command = null;
	}

	// ---------- a scene edited in place ----------

	// a scene of a provider may be edited in place (card-diagram-flexible-switch.md#a-scene-edited-in-place):
	// its description, or that of its view, says how: edit { source, registry?, save(raw, { title }),
	// isStructureFixed?, fieldIsEditable?, react?, isTitleEditable?, label?, createSourceList?,
	// createActionList? }. The visual editor of the framework stands over the canvas on source, at
	// the camera of the canvas; Save hands the draft to save, whose writes make the provider anew
	get sceneEditDesc() {
		const { path, view } = switchPathViewRead(this.pathCurrent);
		const descScene = this.sceneDescGet(path);
		if (!descScene || descScene.error) return null;
		return switchViewDescGet(descScene, view)?.edit ?? descScene.edit ?? null;
	}

	// the draft of the scene shown, as data, and what it holds
	get sceneEditSource() {
		const edit = this.sceneEditDesc;
		if (!edit) return null;
		if (!sceneEditSourceByDesc.has(edit)) {
			let source = null;
			try { source = typeof edit.source === 'string' ? yamlParse(edit.source) : edit.source; } catch { source = null; }
			sceneEditSourceByDesc.set(edit, source ? { source, nodeIdSet: new Set((source.nodes ?? []).map((node) => node.id)) } : null);
		}
		return sceneEditSourceByDesc.get(edit);
	}

	// the edit of the scene shown begins: from the pencil of the bar alone, or a command editing the
	// scene it made (editor.scene.edit). A click on a thing of the scene never starts it: a reader
	// enters the edit, and leaves it with the pencil again, Save or Cancel
	sceneEditStart() {
		if (!this.sceneEditDesc || this.plan || this.sceneEdit) return false;
		this.commandClose();
		this.sceneEditToken += 1;
		this.sceneEdit = { path: this.pathCurrent, status: 'editing', message: '', isDirty: false, token: this.sceneEditToken };
		return true;
	}

	sceneEditEnd() {
		this.sceneEdit = null;
	}

	sceneEditDirtySet(isDirty) {
		if (this.sceneEdit && this.sceneEdit.isDirty !== Boolean(isDirty)) this.sceneEdit = { ...this.sceneEdit, isDirty: Boolean(isDirty) };
	}

	// the camera of the editor, kept as the reader's own for the canvas under it: the scene is
	// where it was when the edit ends
	sceneEditCameraSet(camera) {
		if (!this.sceneEdit || this.plan) return;
		this.cameraLive = { ...camera };
		this.cameraByPath.set(this.pathCurrent, { ...camera });
		this.viewportApi?.viewportSet({ ...camera });
	}

	// extra: { title } where the scene lets its title be typed. The writes of the scene make the
	// provider anew: the edit ends once the canvas under it holds the new scene (or, for a save
	// that made none, after a moment), so what was there before is never seen again
	async sceneEditSave(raw, extra = {}) {
		const edit = this.sceneEditDesc;
		if (!edit || !this.sceneEdit) return;
		const token = this.sceneEdit.token;
		const versionBefore = this.providerVersion;
		this.sceneEdit = { ...this.sceneEdit, status: 'submitting', message: '' };
		try {
			await edit.save(raw, extra);
			for (let wait = 0; wait < 24 && this.providerVersion === versionBefore; wait += 1) await new Promise((resolve) => { setTimeout(resolve, 25); });
			// two frames for the canvas to draw the new scene (where there is a canvas to draw)
			if (typeof requestAnimationFrame === 'function') await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
			runInAction(() => { if (this.sceneEdit?.token === token) this.sceneEdit = null; });
		} catch (error) {
			runInAction(() => { if (this.sceneEdit?.token === token) this.sceneEdit = { ...this.sceneEdit, status: 'error', message: String(error?.message ?? error) }; });
		}
	}

	viewportApiSet(api) {
		this.viewportApi = api;
	}

	titleAlignSet(align) {
		this.titleAlign = align === 'center' ? 'center' : 'left';
	}

	// the search of the block (card-diagram-impl.md#search): made by whichever asks first, the
	// canvas (SwitchCanvas, which searches with it) or the button of the path bar, so both hold
	// the same one; it searches the scene shown and the scenes inside its cards, as deep as the
	// bar says (the depth drawn, at first)
	searchStoreGet() {
		if (!this.searchStore) {
			this.searchStore = new DiagramSearchStore({ isDepthOffered: true, depthMax: this.depthRenderMax });
			this.searchStore.searcherSet((request) => this.searchRun(request));
		}
		return this.searchStore;
	}

	depthRenderMaxSet(depthMax) {
		const value = Number(depthMax);
		this.depthRenderMax = Number.isFinite(value) ? Math.max(0, Math.round(value)) : SWITCH_DEPTH_MAX_DEFAULT;
	}

	// ---------- search (card-diagram-impl.md#search) ----------

	// the scene shown and, as deep as the request goes, the scenes inside its cards: the
	// framework's search of a scene (diagramSceneSearch), whose kinds holding a scene ask for it
	// through helper.childSearch; this answers with the path of the view that card shows.
	// the scene shown is searched with its title, a node the layer draws above it and not one
	// of its graph (titleFlowNodeOf); a scene inside a card has none drawn, its card names it
	searchRun(request) {
		const path = this.pathCurrent;
		const titleRect = this.titleRectOf(path);
		const titleNode = titleRect ? this.titleNodeOf(path) : null;
		return this.searchSceneRun(path, request, [], titleNode ? { node: titleNode, rect: titleRect } : null);
	}

	searchSceneRun(path, request, pathChain, title = null) {
		const entry = this.entryGet(path);
		const graphOwn = entry?.canvas.graph;
		const graph = graphOwn && title ? { ...graphOwn, nodes: [title.node, ...graphOwn.nodes] } : graphOwn;
		const positions = graph ? this.entryPositionsGet(entry) : new Map();
		return diagramSceneSearch({
			path, graph, request, registry: this.registry, pathChain,
			rectOf: (nodeId) => {
				if (title && nodeId === title.node.id) return title.rect;
				const node = graph?.nodes.find((item) => item.id === nodeId);
				return node ? { ...(positions.get(nodeId) ?? { x: 0, y: 0 }), ...this.nodeSizeOf(entry, node) } : null;
			},
			childSceneSearch: (pathOwner, sceneInput, view, requestChild, chain) => {
				const pathChild = this.embedPathOf(pathOwner, sceneInput, view);
				if (!pathChild || chain.includes(pathChild) || !this.pathIsFound(pathChild)) return null;
				return this.searchSceneRun(pathChild, requestChild, chain);
			},
		});
	}

	// ---------- the title of the scene focused ----------

	// what a scene focused is called, over its canvas (card-diagram-flexible-switch.md#the-title-of-a-scene):
	// the title of its view, else of the scene, else its label; '' with isTitleHidden. focused
	// there is no card around it to name it, as there is where it is embedded
	titleOf(path) {
		const { path: scene, view } = switchPathViewRead(path);
		const desc = this.sceneDescGet(scene);
		if (!desc || desc.error || desc.isTitleHidden) return '';
		const viewDesc = view ? desc.viewList?.find((item) => item.id === view) : null;
		return String(viewDesc?.title ?? desc.title ?? desc.label ?? '');
	}

	// where the title stands: above the box of the scene, at its left
	titleRectOf(path) {
		const title = this.titleOf(path);
		const entry = this.entryGet(path);
		if (!title || !entry?.canvas.graph) return null;
		const box = this.sceneBoxGet(path);
		const scale = this.titleScaleOf(path);
		const measured = entry.canvas.measurements[SWITCH_TITLE_ID];
		const width = measured?.width ?? title.length * SWITCH_TITLE_CHAR_WIDTH * scale;
		// centered over the box by its width as drawn (guessed until it is measured)
		const x = this.titleAlign === 'center' ? box.x + (box.width - width) / 2 : box.x;
		return { x, y: box.y - (SWITCH_TITLE_GAP + SWITCH_TITLE_HEIGHT) * scale, width, height: SWITCH_TITLE_HEIGHT * scale };
	}

	// how much larger than the base the title of a scene is: 1 up to the base width, then in
	// proportion to the width of its box (rounded, so a measurement does not redraw it for nothing)
	titleScaleOf(path) {
		return Math.max(1, Math.round((this.sceneBoxGet(path).width / SWITCH_TITLE_WIDTH_BASE) * 10) / 10);
	}

	// what the camera of a scene focused fits: its box and its title. an embedding fits the box alone
	sceneBoxFocusedGet(path) {
		const box = this.sceneBoxGet(path);
		const rect = this.titleRectOf(path);
		return rect ? switchRectUnion([box, rect]) : box;
	}

	// the node of the title, of the registry's kind scene-title; one per text, so it keeps its identity
	titleNodeOf(path) {
		const text = this.titleOf(path);
		if (!text) return null;
		const scale = this.titleScaleOf(path);
		const key = `${scale}|${text}`;
		if (!this.titleNodeByText.has(key)) {
			const node = diagramNormalize({ version: 1, nodes: [{ id: 'title', renderer: { type: 'scene-title' }, position: { x: 0, y: 0 }, size: { width: 'auto', height: SWITCH_TITLE_HEIGHT * scale }, data: { text, scale }, handles: [] }] }, this.registry).nodes[0];
			this.titleNodeByText.set(key, { ...node, id: SWITCH_TITLE_ID });
		}
		return this.titleNodeByText.get(key);
	}

	// the title on the canvas: a node like the cards, which takes no pointer
	titleFlowNodeOf(path) {
		const rect = this.titleRectOf(path);
		const node = this.titleNodeOf(path);
		if (!rect || !node) return null;
		return { id: SWITCH_TITLE_ID, type: 'visualizationNode', position: { x: rect.x, y: rect.y }, style: { width: 'max-content', height: rect.height }, draggable: false, selectable: false, focusable: false, connectable: false, data: { node } };
	}

	// the size of the canvas: a size changed fits every scene again; the first size known keeps the
	// camera the store was opened with (cameraInitial), the only one there can be before it
	boxSet(box) {
		if (this.box && this.box.width === box.width && this.box.height === box.height) return;
		const isFirst = !this.box;
		this.box = box;
		if (!isFirst) this.cameraByPath.clear();
		else this.cameraOriginSettle();
		if (!this.plan) this.cameraApply(this.cameraOf(this.pathCurrent));
	}

	// the camera handed over with where its canvas stood, moved by how far this canvas stands from
	// it: what was on the screen stays where it was. Once, as soon as the canvas has its place
	cameraOriginSettle() {
		const origin = this.cameraOrigin;
		const here = origin ? this.viewportApi?.originGet?.() : null;
		if (!here) return;
		this.cameraOrigin = null;
		const camera = this.cameraByPath.get(this.pathCurrent);
		if (camera) this.cameraByPath.set(this.pathCurrent, { ...camera, x: camera.x + origin.x - here.x, y: camera.y + origin.y - here.y });
	}

	cameraApply(camera) {
		this.viewportApi?.viewportSet(camera);
	}

	// what the canvas reports of its camera. the reader's own camera of a path is kept
	// while the block lives, and is where a return to the path arrives
	cameraReport(camera, isFromUser) {
		if (!this.plan && isFromUser && this.isCameraReady) this.cameraByPath.set(this.pathCurrent, { ...camera });
	}

	// the first paint: the nodes are measured, the camera can fit them
	flowFirstReady() {
		if (this.isCameraReady) return;
		this.cameraOriginSettle();
		this.cameraApply(this.cameraOf(this.pathCurrent));
		this.isCameraReady = true;
		if (this.itemInitial) {
			this.scrollTo({ itemId: this.itemInitial, isInstant: true });
			this.itemInitial = '';
		}
	}

	// the camera back to the default of the scene, gliding
	cameraReset() {
		this.cameraByPath.delete(this.pathCurrent);
		return this.planRun([{ type: 'camera', path: this.pathCurrent, cameraTo: this.cameraDefaultGet(this.pathCurrent) }], this.pathCurrent);
	}

	// a region of the scene shown: the camera fits it (a link box:{region} of a card). A region the scene does not have
	// is said in the message
	boxShow(region, path = this.pathCurrent) {
		const isFound = this.graphNodeListOf(this.entryGet(path)).some((node) => node.renderer.type === SCENE_BOX_TYPE && node.id === region);
		if (!isFound) {
			this.message = `There is no region ${region} in ${path}.`;
			return false;
		}
		this.message = '';
		return this.planRun([{ type: 'camera', path, cameraTo: this.boxCameraGet(path, region) }], path);
	}

	// a state of an animation showing a region of its scene
	boxCameraGet(path, region) {
		return switchCameraFit(region ? this.sceneBoxGet(path, region) : this.sceneBoxFocusedGet(path), this.cameraFitBoxGet(path));
	}

	// ---------- the focuses of a scene (SwitchFocus.js) ----------

	// the focuses of what a path shows: those of its view, else of its scene
	focusListOf(pathInput = this.pathCurrent) {
		const { path: scene, view } = switchPathViewRead(this.pathResolved(pathInput));
		const desc = this.sceneDescGet(scene);
		if (!desc || desc.error) return [];
		const viewDesc = view ? desc.viewList?.find((item) => item.id === view) : null;
		return viewDesc?.focusList ?? desc.focusList ?? [];
	}

	// the focus chosen where a path is, or null
	focusOf(pathInput = this.pathCurrent) {
		const path = this.pathResolved(pathInput);
		const id = this.focusIdByPath.get(path);
		return id ? this.focusListOf(path).find((focus) => focus.id === id) ?? null : null;
	}

	// the frame of a focus, its card and the line between them, as the scene is placed now:
	// { frame, card, line, missingList }, frame null when none of its nodes is in the scene
	focusGeometryOf(pathInput, focus) {
		void this.measureVersion;
		const path = this.pathResolved(pathInput);
		const entry = this.entryGet(path);
		const nodeList = entry?.canvas.graph?.nodes ?? [];
		const positions = entry ? this.entryPositionsGet(entry) : new Map();
		const rectOf = (nodeId) => {
			const node = nodeList.find((item) => item.id === nodeId);
			const position = node && positions.get(node.id);
			return position ? { ...position, ...this.nodeSizeOf(entry, node) } : null;
		};
		const { frame, missingList } = switchFocusFrameOf(focus, rectOf);
		if (!frame) return { frame: null, card: null, line: null, missingList };
		const card = switchFocusCardOf(focus, frame, this.focusCardSizeByKey.get(`${path}|${focus.id}`)?.height);
		return { frame, card, line: switchFocusLineOf(frame, card), missingList };
	}

	// the camera showing a focus: its frame and its card, in the part of the viewport the panel leaves
	focusCameraGet(pathInput, focus) {
		const { frame, card } = this.focusGeometryOf(pathInput, focus);
		if (!frame) return this.cameraDefaultGet(this.pathResolved(pathInput));
		return switchCameraFit(switchRectUnion([frame, card]), this.cameraFitBoxGet(pathInput), { zoomMax: 1.1, padding: 0.09 });
	}

	// a focus chosen in the scene shown (null: none, the whole scene again): framed, its card beside it. Where the reader
	// asked the view to follow (isFocusCameraFollowing), the camera glides to show the two (or the whole scene); else the
	// view stays where it is. A card not measured yet is shown once it is (focusCardMeasured)
	focusSet(id) {
		const path = this.pathCurrent;
		const focus = id ? this.focusListOf(path).find((item) => item.id === id) : null;
		if (focus) this.focusIdByPath.set(path, focus.id);
		else this.focusIdByPath.delete(path);
		this.focusCameraPending = '';
		if (!this.isFocusCameraFollowing) return Promise.resolve(true);
		return this.focusCameraGo(path);
	}

	// the camera to the focus of a path (its frame and its card), or to the whole scene where none is chosen
	focusCameraGo(path = this.pathCurrent) {
		const focus = this.focusOf(path);
		this.cameraByPath.delete(path);
		if (!focus) return this.planRun([{ type: 'camera', path, cameraTo: this.cameraDefaultGet(path) }], path);
		if (!this.focusCardSizeByKey.has(`${path}|${focus.id}`)) {
			this.focusCameraPending = `${path}|${focus.id}`;
			return Promise.resolve(true);
		}
		return this.planRun([{ type: 'camera', path, cameraTo: this.focusCameraGet(path, focus) }], path);
	}

	// whether choosing a focus moves the view to it; turned on with a focus chosen, the view goes there now
	focusCameraFollowSet(isOn) {
		this.isFocusCameraFollowing = Boolean(isOn);
		if (this.isFocusCameraFollowing && this.focusOf(this.pathCurrent)) void this.focusCameraGo(this.pathCurrent);
	}

	// the size of the card of a focus as drawn: where it stands follows it, and the camera of a focus just chosen goes
	focusCardMeasured(path, id, size) {
		const key = `${path}|${id}`;
		const before = this.focusCardSizeByKey.get(key);
		if (!before || Math.abs(before.width - size.width) > 0.5 || Math.abs(before.height - size.height) > 0.5) this.focusCardSizeByKey.set(key, size);
		if (this.focusCameraPending !== key || path !== this.pathCurrent) return;
		this.focusCameraPending = '';
		const focus = this.focusOf(path);
		if (focus) void this.planRun([{ type: 'camera', path, cameraTo: this.focusCameraGet(path, focus) }], path);
	}

	// the panel of focuses folded or open: the scene takes the strip the panel kept, or leaves it, where the reader did
	// not move the camera
	focusPanelFoldSet(isFolded) {
		this.isFocusPanelFolded = Boolean(isFolded);
		const path = this.pathCurrent;
		if (this.cameraByPath.has(path) || !this.isCameraReady) return;
		const focus = this.isFocusCameraFollowing ? this.focusOf(path) : null;
		void this.planRun([{ type: 'camera', path, cameraTo: focus ? this.focusCameraGet(path, focus) : this.cameraDefaultGet(path) }], path);
	}

	// the language the scene is read in, as the block shows its words: the words of the panel follow it
	languageSet(language) {
		this.language = String(language ?? '');
	}

	styleWrite(text) {
		if (this.styleElement) this.styleElement.textContent = text;
	}

	styleElementSet(element) {
		this.styleElement = element;
	}

	// ---------- switching ----------

	// a click on a card, a line's label, a tab, a segment of the path
	// a link that is no scene, taken by whoever has the scenes (provider.linkOpen) or by the host of the viewport
	// (config.linkOpen): true when one took it (card-diagram-flexible-switch.md#links-that-leave-the-viewport)
	linkOpenOutside(link) {
		return this.provider?.linkOpen?.(link) === true || this.hostLinkOpen?.(link) === true;
	}

	async pathSet(pathInput, { isHistory = true, cameraTo = null } = {}) {
		this.commandClose();
		// a scene being edited is left by its Save or its Cancel; an edit that changed nothing is just left
		if (this.sceneEdit?.isDirty || this.sceneEdit?.status === 'submitting') return false;
		if (this.sceneEdit) this.sceneEdit = null;
		const { path: pathNamed, itemId } = switchPathHashRead(pathInput);
		if (!this.pathIsFound(pathNamed)) {
			this.message = this.pathMissingText(pathNamed);
			return false;
		}
		const path = this.pathFocusedOf(pathNamed);
		this.message = '';
		if (path === this.pathCurrent && !this.plan) {
			if (itemId) return this.scrollTo({ path, itemId });
			if (cameraTo) return this.planRun([{ type: 'camera', path, cameraTo }], path);
			return this.cameraReset();
		}
		if (this.plan) this.planFinishNow();
		if (isHistory) this.history.visit(this.pathCurrent);
		const stepList = [...this.routeBuild(this.pathCurrent, path), ...(itemId ? [{ type: 'scroll', path, itemId }] : [])];
		return this.planRun(stepList, path, cameraTo);
	}

	// the scenes visited before this one, the last last; and those left by going back
	get historyList() {
		return this.history.historyList;
	}

	get forwardList() {
		return this.history.forwardList;
	}

	back() {
		const path = this.history.backTake(this.pathCurrent);
		if (path) void this.pathSet(path, { isHistory: false });
	}

	// the way back undone, as far as it went
	forward() {
		const path = this.history.forwardTake(this.pathCurrent);
		if (path) void this.pathSet(path, { isHistory: false });
	}

	// one level up the path: the nearest folder above that is a scene, '' at the top
	get pathUp() {
		return this.pathChain.slice(0, -1).reverse().find((path) => this.pathIsFound(path)) ?? '';
	}

	up() {
		if (this.pathUp) void this.pathSet(this.pathUp);
	}

	routeBuild(from, to) {
		const stepList = switchRouteFind(from, to, {
			embedOf: (parent, child) => this.embedOf(parent, child),
			isShared: (a, b) => this.isSharedBetween(a, b),
			embedderOf: (path) => this.embedderOf(path),
		});
		// into an item of a stack: first the item in view
		return stepList.flatMap((step) => (step.type === 'portal' && step.direction === 'in' && step.itemId ? [{ type: 'scroll', path: step.parent, nodeId: step.nodeId, itemId: step.itemId }, step] : [step]));
	}

	stepPathListOf(stepList) {
		return [...new Set(stepList.flatMap((step) => (step.type === 'portal' ? [step.parent, step.child] : step.type === 'morph' ? [step.from, step.to] : [step.path])))];
	}

	// the transition, from the current scene to a path: its steps resolved one after
	// another, each drawn by the clock
	async planRun(stepList, pathTo, cameraTo = null) {
		const token = ++this.runToken;
		await this.scenesMeasured(this.stepPathListOf(stepList));
		if (token !== this.runToken) return false;
		runInAction(() => {
			this.plan = { stepList, pathTo, cameraTo };
			this.pathCurrent = pathTo;
		});
		const isInstant = isMotionReduced();
		for (let index = 0; index < stepList.length; index += 1) {
			if (token !== this.runToken) return false;
			await this.stepEnter(index);
			if (token !== this.runToken) return false;
			await this.stepRun(switchStepSecondGet(stepList[index], this.provider.transition) * (isInstant || this.step?.isNoop ? 0 : 1), token);
			if (token !== this.runToken) return false;
			await this.stepExit(index);
		}
		if (token === this.runToken) this.planEnd();
		return true;
	}

	// a transition cut short: the scene it was going to, at once
	planFinishNow() {
		const pathTo = this.plan?.pathTo;
		this.runToken += 1;
		this.plan = null;
		this.step = null;
		this.morph = null;
		this.mask = null;
		this.embedHeld = null;
		this.styleWrite('');
		if (pathTo) {
			this.pathCurrent = pathTo;
			this.flowSet(pathTo);
			this.cameraApply(this.cameraOf(pathTo));
		}
	}

	planEnd() {
		this.embedHeld = null;
		this.plan = null;
		this.step = null;
		this.morph = null;
		this.stepIndex = -1;
		this.styleWrite('');
	}

	// a step resolved: the nodes it draws on the canvas, its two cameras. what it starts
	// from is the camera the viewport has now, so a reader's own camera takes part
	async stepEnter(index) {
		const stepInput = this.plan.stepList[index];
		const isLast = index === this.plan.stepList.length - 1;
		const box = this.box ?? { width: 800, height: 600 };
		const cameraNow = this.viewportApi?.viewportGet() ?? this.cameraOf(this.pathFlow);
		const cameraEnd = (path) => (isLast && this.plan.cameraTo ? this.plan.cameraTo : this.cameraOf(path));
		let step = stepInput;
		if (stepInput.type === 'portal') {
			const embed = this.embedOf(stepInput.parent, stepInput.child);
			// back to an item scrolled away: it comes into view first
			if (stepInput.direction === 'out' && embed.itemId) this.scrollTo({ path: stepInput.parent, nodeId: embed.id, itemId: embed.itemId, isInstant: true });
			const { body, map, rectVisible } = this.embedPlaceGet(stepInput.parent, embed);
			const place = { body, map, rectVisible, isOverlay: Boolean(embed.itemId) };
			if (stepInput.direction === 'in') {
				const cameraChild = cameraEnd(stepInput.child);
				step = { ...stepInput, ...place, cameraFrom: cameraNow, cameraTo: switchCameraParentOf(cameraChild, body, map), cameraChild };
			} else {
				step = { ...stepInput, ...place, cameraFrom: switchCameraParentOf(cameraNow, body, map), cameraTo: cameraEnd(stepInput.parent), cameraChild: cameraNow };
			}
			// how far the clip of the card opens: past every side of the viewport, in its local pixels
			const zoomBig = Math.max(stepInput.direction === 'in' ? step.cameraTo.zoom : step.cameraFrom.zoom, 1e-6);
			step.clipOpen = (Math.max(box.width, box.height) / zoomBig) * 1.5;
		} else if (stepInput.type === 'morph') {
			const listFrom = this.flowListOf(stepInput.from);
			const listTo = this.flowListOf(stepInput.to);
			this.morph = switchMorphBuild({ nodeListFrom: listFrom.nodeList, edgeListFrom: listFrom.edgeList, nodeListTo: listTo.nodeList, edgeListTo: listTo.edgeList, registry: this.registry });
			step = { ...stepInput, cameraFrom: cameraNow, cameraTo: cameraEnd(stepInput.to) };
		} else if (stepInput.type === 'scroll') {
			const nodeId = stepInput.nodeId ?? this.stackOfItem(stepInput.path, stepInput.itemId)?.id ?? '';
			const key = this.stackKey(stepInput.path, nodeId);
			const scrollFrom = this.stackScrollGet(key);
			const scrollTo = stepInput.top ?? this.stackScrollTargetGet(key, stepInput.itemId);
			step = { ...stepInput, key, scrollFrom, scrollTo, isNoop: Math.abs(scrollFrom - scrollTo) < 1, cameraFrom: cameraNow, cameraTo: cameraNow };
		} else {
			step = { ...stepInput, cameraFrom: cameraNow, cameraTo: stepInput.cameraTo ?? this.cameraOf(stepInput.path) };
		}
		runInAction(() => {
			this.step = step;
			this.stepIndex = index;
			if (step.type === 'portal' && !step.itemId) this.embedHeld = { parent: step.parent, nodeId: step.nodeId, path: step.child };
		});
		if (step.type === 'portal') {
			if (this.pathFlow !== step.parent) {
				// out of the embedded scene: its drawing stays over the canvas until the
				// nodes of the parent are measured
				runInAction(() => {
					this.mask = step.direction === 'out' ? { path: step.child, camera: step.cameraChild, clip: step.isOverlay ? this.maskClipGet(step, step.cameraFrom, 1) : undefined } : null;
					this.flowSet(step.parent);
				});
				this.cameraApply(step.cameraFrom);
				this.frameApply(0);
				await this.flowReady();
				if (!step.isOverlay) runInAction(() => { this.mask = null; });
			} else {
				if (step.isOverlay) {
					const cameraChild = switchCameraChildOf(step.cameraFrom, step.body, step.map);
					runInAction(() => { this.mask = { path: step.child, camera: cameraChild, clip: this.maskClipGet(step, step.cameraFrom, 0) }; });
				}
				this.frameApply(0);
			}
		} else if (step.type === 'morph') {
			runInAction(() => {
				this.pathFlow = step.to;
				this.nodeListFlow = this.morph.itemList.map((item) => {
					const node = this.nodeListFlow.find((flow) => flow.id === item.flow.id);
					return { ...item.flow, measured: node?.measured ?? item.flow.measured };
				});
				this.edgeListFlow = this.morph.edgeItemList.map((item) => item.flow);
				this.flowVersion += 1;
				this.flowIsInitialized = false;
			});
			this.frameApply(0);
			await this.flowReady();
		} else {
			this.frameApply(0);
		}
	}

	// the clock of a block: requestAnimationFrame
	stepRun(second, token) {
		if (second <= 0) {
			this.frameApply(1);
			return Promise.resolve();
		}
		return new Promise((resolve) => {
			const start = performance.now();
			const frame = (now) => {
				if (token !== this.runToken) { resolve(); return; }
				const progress = Math.min(1, (now - start) / (second * 1000));
				this.frameApply(switchEase(progress));
				if (progress >= 1) resolve();
				else requestAnimationFrame(frame);
			};
			requestAnimationFrame(frame);
		});
	}

	// a step at a progress: the camera moved, the nodes placed, the stylesheet written
	frameApply(progress) {
		const { step } = this;
		if (!step) return;
		if (step.type === 'scroll') {
			this.stackScrollSet(step.key, step.scrollFrom + (step.scrollTo - step.scrollFrom) * progress);
			return;
		}
		const camera = switchCameraBetween(step.cameraFrom, step.cameraTo, progress);
		this.viewportApi?.viewportSet(camera);
		if (step.type === 'portal') {
			const amount = step.direction === 'in' ? progress : 1 - progress;
			if (step.isOverlay) {
				this.styleWrite(switchPortalItemStyleBuild(step.nodeId, step.itemId, amount, this.scope));
				const cameraChild = switchCameraChildOf(camera, step.body, step.map);
				if (this.maskWorldElement) this.maskWorldElement.style.transform = `translate(${cameraChild.x}px, ${cameraChild.y}px) scale(${cameraChild.zoom})`;
				if (this.maskElement) this.maskElement.style.clipPath = this.maskClipGet(step, camera, amount);
			} else {
				this.styleWrite(switchPortalStyleBuild(step.nodeId, amount, step.clipOpen, this.scope));
			}
		} else if (step.type === 'morph') {
			const frame = switchMorphFrameAt(this.morph, progress);
			this.styleWrite(switchMorphStyleBuild(this.morph, frame, this.scope));
			if (frame.moveList.length > 0) this.nodeListMove(frame.moveList);
		}
	}

	// the mask of a portal into a stack item: the part of the item in view, opening
	maskClipGet(step, camera, amount) {
		const rect = step.rectVisible;
		const rectScreen = { x: camera.x + rect.x * camera.zoom, y: camera.y + rect.y * camera.zoom, width: rect.width * camera.zoom, height: rect.height * camera.zoom };
		return switchMaskClipBuild(rectScreen, this.box ?? { width: 800, height: 600 }, Math.min(1, Math.max(0, (amount - 0.1) / 0.6)));
	}

	maskElementSet(element, world) {
		this.maskElement = element;
		this.maskWorldElement = world;
	}

	nodeListMove(moveList) {
		const moveById = new Map(moveList.map((move) => [move.id, move]));
		this.nodeListFlow = this.nodeListFlow.map((node) => {
			const move = moveById.get(node.id);
			if (!move) return node;
			return {
				...node,
				position: { x: move.x, y: move.y },
				style: { ...node.style, ...(move.width !== undefined ? { width: move.width } : {}), ...(move.height !== undefined ? { height: move.height } : {}) },
			};
		});
	}

	// the end of a step: the nodes of the scene it arrived at
	async stepExit(index) {
		const { step } = this;
		if (!step) return;
		runInAction(() => { this.step = null; });
		if (step.type === 'portal' && step.direction === 'in') {
			runInAction(() => {
				this.mask = { path: step.child, camera: step.cameraChild };
				this.styleWrite('');
				this.flowSet(step.child);
			});
			this.cameraApply(step.cameraChild);
			await this.flowReady();
			runInAction(() => { this.mask = null; });
		} else if (step.type === 'morph') {
			runInAction(() => {
				this.styleWrite('');
				this.flowSet(step.to);
			});
			this.cameraApply(step.cameraTo);
		} else if (step.type === 'portal') {
			this.styleWrite('');
			this.cameraApply(step.cameraTo);
			if (step.isOverlay) runInAction(() => { this.mask = null; });
		} else if (step.type === 'camera') {
			this.cameraApply(step.cameraTo);
		}
		this.morph = null;
		void index;
	}

	// ---------- played by another clock ----------

	// the steps of a way between two scenes, for a clock of its own (the animation
	// layer): how long each lasts is known without measuring anything
	routeTimelineGet(fromInput, toInput, { transition = this.provider.transition, itemId = '' } = {}) {
		const from = this.pathFocusedOf(fromInput);
		const to = this.pathFocusedOf(toInput);
		const stepList = from === to ? [{ type: 'camera', path: to }] : this.routeBuild(from, to);
		if (itemId) stepList.push({ type: 'scroll', path: to, itemId });
		const secondList = stepList.map((step) => switchStepSecondGet(step, transition));
		return { stepList, secondList, second: secondList.reduce((sum, value) => sum + value, 0) };
	}

	// the scene at a progress of a way (animation layer): enters the step the
	// progress is in and draws it. the frame decides everything, also when seeking
	async seek(way, progress) {
		if (this.isSeekBusy) return;
		const total = way.timeline.second || 1;
		let elapsed = progress * total;
		let index = 0;
		while (index < way.timeline.stepList.length - 1 && elapsed > way.timeline.secondList[index]) {
			elapsed -= way.timeline.secondList[index];
			index += 1;
		}
		const part = way.timeline.secondList[index] > 0 ? Math.min(1, elapsed / way.timeline.secondList[index]) : 1;
		if (way.id !== this.plan?.wayId || index !== this.stepIndex) {
			this.isSeekBusy = true;
			if (way.id !== this.plan?.wayId) {
				const stepList = way.timeline.stepList.map((step, position) => (position === way.timeline.stepList.length - 1 && step.type === 'camera' ? { ...step, cameraTo: way.cameraTo } : step));
				runInAction(() => {
					this.plan = { stepList, pathTo: way.to, cameraTo: way.cameraTo, wayId: way.id };
					this.pathCurrent = way.to;
					this.stepIndex = -1;
				});
			} else if (this.stepIndex >= 0) {
				await this.stepExit(this.stepIndex);
			}
			try {
				if (way.id === this.plan?.wayId) await this.stepEnter(index);
			} finally {
				this.isSeekBusy = false;
			}
			return;
		}
		this.frameApply(switchEase(part));
	}

	// the end of a way played by another clock: the scene it reached, at rest
	async seekEnd() {
		if (!this.plan) return;
		const pathTo = this.plan.pathTo;
		this.isSeekBusy = true;
		if (this.step) await this.stepExit(this.stepIndex);
		this.isSeekBusy = false;
		runInAction(() => {
			this.planEnd();
			this.pathCurrent = pathTo;
		});
	}

	// a state of an animation shown at once
	async showAt(pathInput, region, itemId = '') {
		const path = this.pathFocusedOf(pathInput);
		runInAction(() => {
			this.runToken += 1;
			this.isSeekBusy = false;
			this.plan = null;
			this.step = null;
			this.morph = null;
			this.mask = null;
			this.embedHeld = null;
			this.stepIndex = -1;
			this.styleWrite('');
			this.pathCurrent = path;
			if (this.pathFlow !== path) this.flowSet(path);
		});
		await this.scenesMeasured([path]);
		this.cameraApply(region ? this.boxCameraGet(path, region) : this.cameraDefaultGet(path));
		if (itemId) this.scrollTo({ path, itemId, isInstant: true });
	}

	// ---------- the bounding box ----------

	boxAdjustToggle() {
		this.isBoxAdjust = !this.isBoxAdjust;
		if (this.isBoxAdjust) this.boxEnsure();
		this.nodeListFlow = this.nodeListFlow.map((node) => (node.data?.node?.renderer.type === SCENE_BOX_TYPE ? { ...node, draggable: this.isBoxAdjust } : node));
	}

	// a scene without a box gets one around what it draws: a box of the session until
	// it is moved or resized, which saves it
	boxEnsure() {
		const entry = this.entryGet(this.pathCurrent);
		if (!entry || this.graphNodeListOf(entry).some((node) => node.renderer.type === SCENE_BOX_TYPE)) return;
		entry.desc = { ...entry.desc, box: this.sceneBoxGet(this.pathCurrent) };
		this.entrySourceLoad(entry);
		this.measureVersion += 1;
		this.flowSet(this.pathCurrent);
	}

	// the box dropped or resized: it is the box of the scene from now on
	boxCommit(nodeId, params) {
		const node = this.nodeListFlow.find((item) => item.id === nodeId);
		if (!node) return;
		const rect = {
			x: Math.round(params?.x ?? node.position.x),
			y: Math.round(params?.y ?? node.position.y),
			width: Math.round(params?.width ?? node.width ?? node.measured?.width ?? node.style?.width),
			height: Math.round(params?.height ?? node.height ?? node.measured?.height ?? node.style?.height),
		};
		const entry = this.entryGet(this.pathCurrent);
		const diagram = entry.desc.diagram;
		const isAuthored = (diagram.nodes ?? []).some((item) => item.id === nodeId);
		entry.desc = {
			...entry.desc,
			box: rect,
			diagram: isAuthored ? { ...diagram, nodes: diagram.nodes.map((item) => (item.id === nodeId ? { ...item, position: { x: rect.x, y: rect.y }, size: { width: rect.width, height: rect.height } } : item)) } : diagram,
		};
		this.entrySourceLoad(entry);
		this.measureVersion += 1;
		this.cameraByPath.delete(this.pathCurrent);
		const save = this.provider.boxSave?.(this.pathCurrent, rect, nodeId);
		if (save?.then) {
			const failed = (text) => this.captureHintSet('failed', `The bounding box holds while the page is open: ${text}`);
			save.then((result) => { if (result && result.code !== undefined && result.code !== 0) failed(result.message); }, (error) => failed(String(error?.message ?? error)));
		}
	}

	// ---------- pictures ----------

	captureHintSet(status, text) {
		clearTimeout(this.captureHintTimer);
		this.captureHint = { status, text };
		if (status === 'working') return;
		this.captureHintTimer = setTimeout(() => runInAction(() => { this.captureHint = null; }), status === 'failed' ? 9000 : 2600);
	}
}
