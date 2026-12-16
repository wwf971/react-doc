import { comparer, computed, makeAutoObservable, observable } from 'mobx';
import { parseDocument, stringify } from 'yaml';
import { CONTAIN_DIRECTION_FREE, containFreePlaceOf, diagramGroupMapGet, diagramLegacyConvert, diagramNormalize, diagramPlacesGet, cardStandaloneNormalize, endpointIsDangling, handleRoleAccepts, lineTypeList, markerTypeList, attachPolicyList, nodeAnchorListOf } from './DiagramERData.js';
import { HANDLE_DIRECTION_LIST, handleAnchorWrite, handleIdNew, handleListOf, handleOffsetFreeOf, handleRemovePlanOf, handleSideFreeOf } from './DiagramNodeHandle.js';
import { cardSchemaGet, cardRowAnchorBuild, cardFooterProperty, nodePropertyListGet } from './TableCardSchema.js';
import { pathResolve, pathEquals, selectionPathBuild, selectionPathOf, tabPathGet, nodeLineListGet, cardTabList } from './DiagramEditPath.js';
import { diagramSelectPolicyOf, selectCountReasonGet, selectDataCompact, selectDataNormalize, selectKeyListManyOf, selectKeyListToggle, selectKeyOfConnection, selectKeyOfNode, selectRefuseReasonGet, selectGestureIsAllowed, selectTargetOfKey } from './DiagramSelect.js';
import { EditHistory } from './DiagramEditHistory.js';
import { nodeSizeModeIdListOf, nodeSizeModeOf, nodeSizeOfMode } from './DiagramNodeResize.js';
import { diagramArrangeRun } from './DiagramArrange.js';
import { cardRowDisplayIdListOf, cardRowDisplayWithout, cardViewDefaultGet, cardViewListGet, cardViewListPrune, cardViewRowListGet, cardViewSourceOf } from './TableCardData.js';
import { LABEL_ORIENTATION_LIST, routeAnchorCoupleSet, routeAnchorHandleSet, routeAnchorHandlesPull, routeAnchorIdNext, routeAnchorInsertAt, routeAnchorMove, routeAnchorPlaceOf, routeAnchorRemove, routeCompact, routeEndHandleSet, routeNormalize, routeTypeFamilyGet, routeTypeHasAnchors } from './DiagramRoute.js';
import { CARD_COMP_TYPE, CARD_COMP_WIDTH, cardCompDataOf, cardCompNodeCreate } from './CardCompData.js';
import { CARD_ASSET_CACHE_KEY, CARD_ASSET_PENDING_CREATE, CARD_ASSET_PENDING_KEY, DIAGRAM_CARD_DATA_KEY, cardCompPendingOf, cardCompReferenceOf, diagramCardDataModeOf } from './CardCompAssetHome.js';
import { cardIconTextStrip } from './CardIconTokenData.js';
import { containFooterWrite } from './DiagramContainFooter.js';
import { connectHandlePick, connectPlaceOf } from './DiagramConnectCreate.js';
import { nodeWordsOf } from './DiagramRemove.js';
import { DEPTH_MOVE_LIST, DEPTH_MOVE_NOTHING_REASON, depthKeyOfTarget, depthRectIsOverlapping, depthTargetOfKey, diagramDepthMove, diagramDepthOrderListGet } from './DiagramDepth.js';

export { cardTabList };

// one number per step made of several commands (stepJoin), for its group key
let stepJoinCount = 0;

// how long a pause in the typing of a value is before the canvas draws what follows from it (rawShown)
export const SHOWN_LATER_MS = 300;

export const diagramEditModeList = [{ id: 'visual', label: 'Visual', description: 'Edit cards, rows, handles and connections on the canvas', isDefault: true }];

// the dash presets of a line, offered by name in the edit card
export const strokeDashList = [
	{ id: 'solid', label: 'Solid', value: '' },
	{ id: 'dashed', label: 'Dashed', value: '6 4' },
	{ id: 'dotted', label: 'Dotted', value: '2 3' },
];

// The draft of a diagram (or of one card) while its visual edit mode is open
// (card-diagram-impl.md#card-editing). The YAML document is the draft; every
// command changes it through the YAML document api (changeApply), validates
// the result with the same normalization the view uses, and keeps the
// previous draft when the change is invalid (the message says why).
//
// changeApply is also where the history is recorded (DiagramEditHistory.js,
// card-diagram-impl.md#history): the state of the draft before and after
// every accepted change, so undo and redo exist for every command, the ones
// below and the ones a series adds, as long as they change the draft through
// changeApply. A command that is typing passes a group key, so the
// keystrokes in one cell or field are one step. The history belongs to the
// session: it starts empty with the store and is dropped with it when a
// save closes the session; nothing of it is written with the data.
//
// Beside the draft the store holds what the editor shows but never saves,
// and none of which the history records:
//
//   path         where the author is in the principal of the edit card
//                (DiagramEditPath.js): a card with one of its rows, fields,
//                cells, properties or lines, a line selected by itself, or
//                many things selected at once (a root selection of their
//                keys: DiagramSelect.js, card-diagram-impl.md#selecting-many);
//                [] when nothing is selected. The path is kept canonical
//                (ids), and every change of the draft re-resolves it, so a
//                subject that is gone redirects to its list. selection and
//                cardTab are read off it for the cards and the edit card
//   redirectRuleList   rules of the host, (display, path, store) => path |
//                null, applied after the built-in redirects
//   cell         the cell being typed, with the value it had, so Escape restores it
//   interaction  a drag in progress (a connection being drawn, an end being
//                moved, a node being dragged, the create panel): the edit
//                card is hidden while it lasts
//   create       the create panel, at a canvas position
//   routeDraft   { connectionId, route }: the route of a line while one of its
//                anchors or handles is dragged, drawn in place of the draft's
//                until the drop writes it as one step (changeApply)
//   rawShown     the draft the canvas draws: the draft itself, except while a value is typed,
//                when it follows the draft only after a pause in the typing (SHOWN_LATER_MS) or
//                when the typing ends (cellEnd, cellCancel, any other change, an undo). The words
//                typed are shown at once by the field they are typed in; what follows from them
//                elsewhere (the copies a repeat spawns, a line's label, the nodes a layout places)
//                is drawn then. Every keystroke still reaches the draft, its history and the page
//
// scope: what of the draft may change, for a diagram whose structure is given (a scene made
// from data and edited where it is drawn: card-diagram-flexible-switch.md#a-scene-edited-in-place).
// Absent, everything may, as in a document.
//
//   isStructureFixed   the nodes, their rows, fields and handles, where they stand and how they
//                      look are what they are: values (cells, properties) and lines are edited.
//                      The cards draw no toolbar and no handle adder, the edit card offers the
//                      values alone, and a line let go off a handle is taken away
//   fieldIsEditable(node, rowId, fieldId) -> boolean   which values; every one when absent
//   nodeDataIsEditable(node, keyPath) -> boolean   a value the host keeps in the data of a node, set
//                      by nodeDataSet (what a scene stands for, held on one of its nodes); none when absent
//   react(value, valueBefore) -> value | undefined     after every change, what follows from it
//                      (a line from a cell, a cell from a line, the look of a line): written
//                      with the change as one step of the history
export class DiagramEditStore {
	rawInitial;
	rawDraft;
	valueInitial;
	valueCurrent;
	documentDraft;
	kind;
	history;
	path = [];
	redirectRuleList = [];
	cell = null;
	interaction = null;
	create = null;
	// the component held by a card open in its own edit mode (a card-comp node: CardComp.jsx,
	// card-diagram-impl.md#a-component-in-a-card): { nodeId, modeId, dataInitial, draft }. Like the
	// cell, the state of the editor, never a step. What the component reports while it is open is its
	// draft, kept here and not in the diagram ({ raw?, lang?, props?, isAsset? }, null while nothing
	// was reported): written once, as one step, when the session ends with it (Save, the card left),
	// dropped by a cancel
	compEdit = null;
	// a removal waiting for the author to confirm it (DiagramRemove.js: what Delete takes away and
	// what depends on it): the state of the editor, never a step; the removal itself is one
	removal = null;
	routeDraft = null;
	cardViewIdByNode = {};
	// a cell asked to open its menu once it is drawn (an editor opened on it): { nodeId, rowId, field }
	cellOpenWanted = null;
	saveTarget = 'asset';
	// where the data of the cards of the diagram may lie (CardCompAssetHome.js): the host's home, set by
	// the editor (assetHomeSet); null where none is known (the cards hold their data inline)
	assetHome = null;
	message = '';
	rawShown = '';
	valueShownCurrent = '';
	shownTimer = null;
	// one computed per node and per line, compared by content (nodeGet, connectionGet)
	itemComputedByKey = new Map();
	// the host's rule of selecting over the diagram's (config.selectPolicy, DiagramSelect.js): a
	// regular layer, {} for none
	selectPolicyHost = {};
	// the group key every change takes while several commands are one step (stepJoin)
	stepJoinKey = null;

	// kind: 'diagram', or 'card' for one card outside a canvas. registry: the
	// node registry of the component (node-registry.js): what the draft may
	// hold and what the create panel offers
	constructor(raw, kind = 'diagram', resolve, registry, scope = null) {
		this.scope = scope ?? null;
		this.rawInitial = String(raw ?? '');
		this.rawDraft = this.rawInitial;
		this.rawShown = this.rawInitial;
		this.kind = kind;
		this.resolve = resolve;
		this.registry = registry;
		this.documentDraft = parseDocument(this.rawInitial);
		if (this.documentDraft.errors.length) throw this.documentDraft.errors[0];
		let value = this.documentDraft.toJS();
		if (!value?.version) {
			value = kind === 'diagram' ? diagramLegacyConvert(value) : registry?.cardLegacyConvert ? registry.cardLegacyConvert(value) : value;
			this.documentDraft = parseDocument(stringify(value));
		}
		this.validate(value);
		this.valueInitial = JSON.stringify(value);
		this.valueCurrent = this.valueInitial;
		this.valueShownCurrent = this.valueInitial;
		// two states are one draft when their values are: the text may differ
		// (the initial text keeps its comments and layout) and is restored with it
		this.history = new EditHistory({ isSame: (a, b) => a.valueCurrent === b.valueCurrent });
		// what is read off the path is compared by content: a change of the draft that leaves the
		// selection as it was notifies nobody (every node reads the selection)
		makeAutoObservable(this, { assetHome: observable.ref, documentDraft: false, resolve: false, registry: false, scope: false, history: false, path: observable.ref, redirectRuleList: false, routeDraft: observable.ref, removal: observable.ref, shownTimer: false, itemComputedByKey: false, selectPolicyHost: observable.ref, stepJoinKey: false, selectPolicy: computed.struct, selectData: computed.struct, display: computed.struct, selection: computed.struct, selectKeyList: computed.struct, arrangerUnavailableIdList: computed.struct, depthOrderList: computed.struct }, { autoBind: true });
	}

	// ---------- the draft ----------

	get isDirty() { return this.valueCurrent !== this.valueInitial || this.saveTarget === 'inline'; }
	get value() { return JSON.parse(this.valueCurrent); }
	get nodes() { const value = this.value; return this.kind === 'diagram' ? value.nodes ?? [] : [value.node]; }
	get connections() { return this.kind === 'diagram' ? this.value.connections ?? [] : []; }
	// the canvas is behind the draft: a value is being typed (the canvas keeps its places meanwhile)
	get isShownBehind() { return this.rawShown !== this.rawDraft; }
	get report() { return { raw: this.rawDraft, lang: 'yaml', saveTarget: this.saveTarget, isDirty: this.isDirty }; }
	// the arrangers of the registry that cannot act on the draft: compared by content, so a word
	// typed notifies nobody (the menu that lists them is drawn by the editor as a whole)
	get arrangerUnavailableIdList() { return (this.registry?.arrangerList ?? []).filter(arranger => arranger.isApplicable && !arranger.isApplicable(this.value)).map(arranger => arranger.id); }

	validate(value) {
		return this.kind === 'diagram' ? diagramNormalize(value, this.registry, this.resolve) : cardStandaloneNormalize(value, this.registry);
	}

	// the draft as a state of the history: the YAML document (never changed in
	// place after it became the draft, so an older one can be the draft again),
	// its value and its text
	stateGet() { return { documentDraft: this.documentDraft, valueCurrent: this.valueCurrent, rawDraft: this.rawDraft }; }

	// every change of the draft, the commands below and those of a series:
	// the change is made on a clone of the document, validated, and recorded
	// (groupKey: the typing it is part of, see DiagramEditHistory.js). a
	// refused change leaves the draft and the history as they were
	// isShownLater: a value being typed (rawShown follows after a pause)
	changeApply(change, { groupKey: groupKeyGiven = null, isShownLater = false } = {}) {
		// several commands made one step (stepJoin): every change of them joins it
		const groupKey = this.stepJoinKey ?? groupKeyGiven;
		const documentNext = this.documentDraft.clone();
		try {
			change(documentNext);
			let value = documentNext.toJS();
			// what follows from the change, in the terms of whoever the diagram is of (scope.react)
			const reacted = this.scope?.react?.(value, this.value);
			if (reacted && reacted !== value) {
				documentNext.contents = documentNext.createNode(reacted);
				value = documentNext.toJS();
			}
			this.validate(value);
			const stateBefore = this.stateGet();
			this.documentDraft = documentNext;
			this.valueCurrent = JSON.stringify(value);
			this.rawDraft = this.valueCurrent === this.valueInitial ? this.rawInitial : documentNext.toString();
			this.history.record(stateBefore, this.stateGet(), groupKey);
			if (isShownLater) this.shownLaterSchedule(); else this.shownNow();
			this.message = '';
			this.pathNormalize();
			return true;
		} catch (error) {
			this.message = error.message;
			return false;
		}
	}

	// ---------- undo and redo ----------

	// the draft put back to an earlier (undo) or later (redo) state. not
	// during a gesture, whose end would write into the restored draft. the
	// cell being typed is dropped (its value may be gone), the path is
	// re-resolved against the restored draft, never restored itself
	undo() { return this.historyStep(this.history.undo); }
	redo() { return this.historyStep(this.history.redo); }

	historyStep(step) {
		if (this.interaction) return false;
		const state = step(this.stateGet());
		if (!state) return false;
		this.documentDraft = state.documentDraft;
		this.valueCurrent = state.valueCurrent;
		this.rawDraft = state.rawDraft;
		this.shownNow();
		this.cell = null;
		// the editor of a component drew a draft of its own: the data put back is drawn anew
		this.compEdit = null;
		this.message = '';
		this.pathNormalize();
		return true;
	}

	historyClear() { this.history.clear(); }

	// several commands as one step of the history: what is done to many things selected at once (they
	// go, move, or change depth together), also through the commands of a feature, which know nothing
	// of it. Every change inside takes one group key and nothing closes the group meanwhile (a command
	// moving the path does elsewhere); an undo then takes them all back. -> what run answers
	stepJoin(run) {
		if (this.stepJoinKey) return run();
		this.history.groupClose();
		this.stepJoinKey = `step-join:${stepJoinCount += 1}`;
		try { return run(); } finally {
			this.stepJoinKey = null;
			this.history.groupClose();
		}
	}

	// ---------- the data of cards in asset items (card-diagram-impl.md#cards-in-asset-items) ----------

	assetHomeSet(home) { this.assetHome = home ?? null; }

	// what the editor says beside its Save (a failure of the host or of the items of its cards)
	messageSet(message) { this.message = String(message ?? ''); }

	// where the data of a new card goes, as the diagram says (cardData: asset, the default, | inline)
	get cardDataMode() { return this.kind === 'diagram' ? diagramCardDataModeOf(this.value) : 'inline'; }

	// whether a new card gets an item the diagram manages on Save: the diagram says asset and the host
	// lets it manage items
	get isCardAssetDefault() { return this.cardDataMode === 'asset' && Boolean(this.assetHome?.isAvailable); }

	// one step: absent (asset) or inline
	cardDataModeSet(mode) {
		if (this.kind !== 'diagram' || this.isStructureFixed || !['asset', 'inline'].includes(mode) || mode === this.cardDataMode) return false;
		return this.changeApply(documentNext => {
			if (mode === 'inline') documentNext.set(DIAGRAM_CARD_DATA_KEY, 'inline');
			else documentNext.delete(DIAGRAM_CARD_DATA_KEY);
		});
	}

	// the data of a new card: to be an item of the diagram's folder on Save, where that is the default
	cardDataOfNew(data) {
		if (!this.isCardAssetDefault || !data?.comp || cardCompReferenceOf(data)) return data;
		return { ...data, [CARD_ASSET_PENDING_KEY]: CARD_ASSET_PENDING_CREATE };
	}

	// the data of the item a managed card names, changed (its component's report, a text typed): kept in
	// the card until Save writes it into the item (assetPending: { lang, raw }); the reference stays
	nodeCompAssetDataSet(nodeId, { raw, lang } = {}, { groupKey = `comp:${nodeId}` } = {}) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || !cardCompReferenceOf(node.data) || raw === undefined) return false;
		const pendingBefore = cardCompPendingOf(node.data);
		const langNext = String(lang || (typeof pendingBefore === 'object' && pendingBefore ? pendingBefore.lang : '') || 'yaml');
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data', CARD_ASSET_PENDING_KEY], documentNext.createNode({ lang: langNext, raw: String(raw) })), { groupKey });
	}

	// an inline card's data into an item of the diagram's folder, on Save (one step; undone as any)
	nodeCompAssetMove(nodeId) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || !node.data?.comp || this.isStructureFixed || cardCompReferenceOf(node.data) || !this.assetHome?.isAvailable) return false;
		if (cardCompPendingOf(node.data) === CARD_ASSET_PENDING_CREATE) return false;
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data', CARD_ASSET_PENDING_KEY], CARD_ASSET_PENDING_CREATE));
	}

	// a card waiting to become an item kept inline after all (one step)
	nodeCompAssetMoveDrop(nodeId) {
		const node = this.nodeGet(nodeId);
		if (!node || cardCompPendingOf(node.data) !== CARD_ASSET_PENDING_CREATE) return false;
		return this.changeApply(documentNext => documentNext.deleteIn([...this.nodePathGet(nodeId), 'data', CARD_ASSET_PENDING_KEY]));
	}

	// a link made the diagram's own: the data it shows (the item as read, or the copy it keeps) written
	// in the card, an item of the diagram's folder on Save where that is the default (one step)
	nodeCompLinkCopy(nodeId, { lang, raw }) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || !cardCompReferenceOf(node.data) || this.isStructureFixed || raw === undefined) return false;
		const dataNext = this.cardDataOfNew({ comp: node.data.comp, lang: String(lang || 'yaml'), raw: String(raw), ...(node.data.props ? { props: node.data.props } : {}) });
		delete dataNext[CARD_ASSET_CACHE_KEY];
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data'], documentNext.createNode(dataNext)));
	}

	// ---------- a component held by a card (card-comp: card-diagram-impl.md#a-component-in-a-card) ----------

	// the component of a card chosen (an entry of cardCompEntryListBuild), its data as the source of
	// the component starts it; null: none, an empty card. The data of the former component goes with it
	nodeCompChoose(nodeId, entry) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || this.isStructureFixed) return false;
		if (this.compEdit?.nodeId === nodeId) this.compEdit = null;
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data'], documentNext.createNode(this.cardDataOfNew(cardCompDataOf(entry)))));
	}

	// the component of a card switched to another of its family (comp-family.js: Meeting › Instance ›
	// Zoom to Teams, or to Reservation), its data kept as it is: the other reads it its way
	nodeCompSwitch(nodeId, compName) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || !node.data?.comp || this.isStructureFixed || !compName || node.data.comp === compName) return false;
		if (this.compEdit?.nodeId === nodeId) this.compEdit = null;
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data', 'comp'], String(compName)));
	}

	// the data of the component of a card, as its editor reports it (editDraftChange, editSubmitRequest:
	// { raw, lang?, props? }), or as typed in the edit card. Written into the draft at once, so a save of
	// the diagram carries it; the reports of one session of its editor are one step (its groupKey), and
	// so is a text typed in the edit card
	nodeCompDataSet(nodeId, { raw, lang, props } = {}, { groupKey = `comp:${nodeId}` } = {}) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || !node.data?.comp) return false;
		const dataPath = [...this.nodePathGet(nodeId), 'data'];
		return this.changeApply(documentNext => {
			if (raw !== undefined) documentNext.setIn([...dataPath, 'raw'], String(raw));
			if (lang !== undefined && lang !== '') documentNext.setIn([...dataPath, 'lang'], String(lang));
			if (props !== undefined) {
				if (props && Object.keys(props).length) documentNext.setIn([...dataPath, 'props'], documentNext.createNode(props));
				else if (documentNext.hasIn([...dataPath, 'props'])) documentNext.deleteIn([...dataPath, 'props']);
			}
		}, { groupKey });
	}

	// the view of the block a card holds (its props, view= written or not), one step: a view drawing a
	// tile makes the card as wide as the tile (width auto: the kind fits its width), another one gives a
	// card that was so its width again (card-diagram-impl.md#a-component-in-a-card)
	nodeCompViewSet(nodeId, props = {}, { isTile = false } = {}) {
		const node = this.nodeGet(nodeId);
		if (!node || node.renderer?.type !== CARD_COMP_TYPE || !node.data?.comp || this.isStructureFixed) return false;
		const nodePath = this.nodePathGet(nodeId);
		return this.changeApply(documentNext => {
			const widthOld = documentNext.getIn([...nodePath, 'size', 'width']);
			if (props && Object.keys(props).length) documentNext.setIn([...nodePath, 'data', 'props'], documentNext.createNode(props));
			else if (documentNext.hasIn([...nodePath, 'data', 'props'])) documentNext.deleteIn([...nodePath, 'data', 'props']);
			if (isTile && widthOld !== 'auto') documentNext.setIn([...nodePath, 'size', 'width'], 'auto');
			else if (!isTile && widthOld === 'auto') documentNext.setIn([...nodePath, 'size', 'width'], CARD_COMP_WIDTH);
		});
	}

	// the component of a card opened in one of its edit modes, the card selected; what it held is kept,
	// for a cancel
	compEditStart(nodeId, modeId) {
		const node = this.nodeGet(nodeId);
		if (this.kind !== 'diagram' || this.isStructureFixed || !node?.data?.comp || node.renderer?.type !== CARD_COMP_TYPE) return false;
		if (this.cell) this.cellEnd();
		if (this.compEdit && this.compEdit.nodeId !== nodeId) this.compEditEnd();
		if (this.selection?.nodeId !== nodeId || this.selection?.rowId || this.selection?.connectionId) this.select(nodeId);
		this.history.groupClose();
		this.compEdit = { nodeId, modeId: String(modeId ?? ''), dataInitial: JSON.parse(JSON.stringify(node.data)), draft: null };
		return true;
	}

	// what the component open reports as its draft (editDraftChange: { raw?, lang?, props? }), kept by
	// the session until it ends: the diagram, and whatever holds it, sees the data change once, when the
	// session is saved, never at every key typed. isAsset: the data of the item the card names (a managed
	// card: nodeCompAssetDataSet), not the card's own
	compEditDraftSet({ raw, lang, props } = {}, { isAsset = false } = {}) {
		if (!this.compEdit) return false;
		const draft = { ...(this.compEdit.draft ?? {}), isAsset };
		if (raw !== undefined) draft.raw = String(raw);
		if (lang !== undefined && lang !== '') draft.lang = String(lang);
		if (props !== undefined) draft.props = props;
		// the session itself stays: only what reads its draft is drawn again
		this.compEdit.draft = draft;
		return true;
	}

	// whether the component open reported a draft that differs from what the card holds
	get compEditIsDirty() {
		const draft = this.compEdit?.draft;
		if (!draft) return false;
		const data = this.nodeGet(this.compEdit.nodeId)?.data ?? {};
		const held = draft.isAsset ? (cardCompPendingOf(data) ?? {}) : data;
		return (draft.raw !== undefined && draft.raw !== String(held.raw ?? ''))
			|| (draft.lang !== undefined && draft.lang !== String(held.lang ?? ''))
			|| (draft.props !== undefined && JSON.stringify(draft.props ?? {}) !== JSON.stringify(held.props ?? {}));
	}

	// the session ends (Save, the card left): its draft, when it differs, written into the diagram as
	// one step, with what the last report adds (change: the payload of editSubmitRequest)
	compEditEnd(change = null) {
		if (!this.compEdit) return;
		const { nodeId, draft: draftHeld } = this.compEdit;
		const draft = change && (change.raw !== undefined || change.lang !== undefined || change.props !== undefined)
			? { ...(draftHeld ?? {}), ...Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined)), isAsset: draftHeld?.isAsset ?? Boolean(change.isAsset) }
			: draftHeld;
		this.compEdit = null;
		this.history.groupClose();
		if (draft) {
			const { isAsset, ...dataChange } = draft;
			if (isAsset) { if (dataChange.raw !== undefined) this.nodeCompAssetDataSet(nodeId, dataChange, { groupKey: null }); }
			else this.nodeCompDataSet(nodeId, dataChange, { groupKey: null });
		}
	}

	// the session given up: the card holds again what it held, and the session leaves no step (its
	// group ends where it started, as a cell restored by Escape: DiagramEditHistory.js); its draft is
	// dropped
	compEditCancel() {
		if (!this.compEdit) return;
		const { nodeId, dataInitial } = this.compEdit;
		this.compEdit = null;
		const node = this.nodeGet(nodeId);
		if (node && JSON.stringify(node.data) !== JSON.stringify(dataInitial)) {
			this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data'], documentNext.createNode(dataInitial)), { groupKey: `comp:${nodeId}` });
		}
		this.history.groupClose();
	}

	// ---------- a node holding others (card-diagram-impl.md#a-node-holding-others, DiagramNodeTake.js) ----------

	// what a node something is dragged over says: { reason } ('' it takes it), or null. Each node reads
	// its own (a computed of its own), so a drag passing over a card draws that card alone
	nodeTakeMarkGet(nodeId) {
		return this.itemComputedGet(`take:${nodeId}`, () => {
			const take = this.interaction?.take;
			return take?.nodeId === nodeId ? { reason: take.reason ?? '', isContain: Boolean(take.isContain), index: take.index ?? null } : null;
		});
	}

	// a node dropped on a holder that takes it: the holder's data with it (its kind's nodeTake), the
	// node gone, its lines detached with their ends free where they were; one step, the holder selected
	nodeTake(holderId, holderData, droppedId, { positionGet } = {}) {
		if (this.kind !== 'diagram' || this.isStructureFixed || holderId === droppedId) return false;
		if (!this.nodeGet(holderId) || !this.nodeGet(droppedId)) return false;
		const isChanged = this.changeApply(documentNext => {
			// the holder first: removing the node dropped shifts the places of the nodes after it
			documentNext.setIn([...this.nodePathGet(holderId), 'data'], documentNext.createNode(holderData));
			this.nodeRemoveWrite(documentNext, droppedId, { positionGet });
		});
		if (isChanged) this.select(holderId);
		return isChanged;
	}

	// a holder letting go of what it held: its data without it; what it held taken by another holder
	// (takerId, takerData: that one's data with it), or a node of its own at a position (released: the
	// node without id and place, { idPrefix, renderer, size, data, handles }). One step; what it went
	// to is selected. -> the id of that node, null when refused
	// containerId, index: a node of its own put at once into a container, at that index of what it holds
	// (a container laid out freely: position is its place in the body; another places it itself)
	nodeRelease(holderId, holderData, released, { position = null, takerId = null, takerData = null, containerId = null, index = null } = {}) {
		if (this.kind !== 'diagram' || this.isStructureFixed || !this.nodeGet(holderId)) return null;
		if (takerId && (!this.nodeGet(takerId) || takerId === holderId)) return null;
		if (!takerId && (!released || !position)) return null;
		const { idPrefix = 'node', ...nodeRest } = released ?? {};
		const container = !takerId && containerId ? this.nodeGet(containerId) : null;
		const isPlaceOwn = !container || this.containIsFree(containerId);
		const node = takerId ? null : { id: idNext(idPrefix, this.nodes), ...nodeRest, ...(nodeRest.renderer?.type === CARD_COMP_TYPE ? { data: this.cardDataOfNew(nodeRest.data) } : {}), ...(isPlaceOwn ? { position: { x: Math.round(position.x), y: Math.round(position.y) } } : {}) };
		const isChanged = this.changeApply(documentNext => {
			documentNext.setIn([...this.nodePathGet(holderId), 'data'], documentNext.createNode(holderData));
			if (takerId) documentNext.setIn([...this.nodePathGet(takerId), 'data'], documentNext.createNode(takerData));
			else documentNext.addIn(['nodes'], documentNext.createNode(node));
			if (container) {
				const list = container.contain?.nodeIdList ?? [];
				const at = Math.max(0, Math.min(list.length, index ?? list.length));
				documentNext.setIn([...this.nodePathGet(containerId), 'contain'], documentNext.createNode({ ...(container.contain ?? {}), nodeIdList: [...list.slice(0, at), node.id, ...list.slice(at)] }));
			}
		});
		if (!isChanged) return null;
		const idTo = takerId ?? node.id;
		this.select(idTo);
		return idTo;
	}

	saveTargetSet(value) { if (['asset', 'inline'].includes(value)) this.saveTarget = value; }

	// ---------- queries ----------

	// a node, a line of the draft. Read while drawing, each is a computed of its own compared by
	// content, so a card is drawn again only when its own node changed, never on every change of the
	// draft (a letter typed in one card redrew every card of the diagram)
	nodeGet(nodeId) { return this.itemComputedGet(`node:${nodeId}`, () => this.nodes.find(node => node.id === nodeId)); }
	connectionGet(connectionId) { return this.itemComputedGet(`connection:${connectionId}`, () => this.connections.find(connection => connection.id === connectionId)); }
	// a node and a line as the canvas draws them (rawShown): for what shows them elsewhere (a list
	// of a panel) and may follow the typing a moment later, as the canvas does
	get valueShown() { return JSON.parse(this.valueShownCurrent); }
	nodeShownGet(nodeId) { return this.itemComputedGet(`node-shown:${nodeId}`, () => (this.kind === 'diagram' ? this.valueShown.nodes ?? [] : [this.valueShown.node]).find(node => node?.id === nodeId)); }
	connectionShownGet(connectionId) { return this.itemComputedGet(`connection-shown:${connectionId}`, () => (this.kind === 'diagram' ? this.valueShown.connections ?? [] : []).find(connection => connection.id === connectionId)); }
	itemComputedGet(key, read) {
		let box = this.itemComputedByKey.get(key);
		if (!box) {
			box = computed(read, { equals: comparer.structural });
			this.itemComputedByKey.set(key, box);
		}
		return box.get();
	}
	schemaGet(nodeId) { return cardSchemaGet(this.nodeGet(nodeId), this.registry); }
	rowsGet(node) { const schema = cardSchemaGet(node, this.registry); return schema ? node.data?.[schema.rowListKey] ?? [] : []; }
	rowGet(nodeId, rowId) { return this.rowsGet(this.nodeGet(nodeId)).find(row => row.id === rowId); }
	handleGet(nodeId, handleId) { return (this.nodeGet(nodeId)?.handles ?? []).find(handle => handle.id === handleId); }
	nodePathGet(nodeId) {
		const index = this.nodes.findIndex(node => node.id === nodeId);
		if (index < 0) throw new Error('Unknown node.');
		return this.kind === 'diagram' ? ['nodes', index] : ['node'];
	}

	get nodeSelected() { return this.selection?.nodeId ? this.nodeGet(this.selection.nodeId) : undefined; }
	get rowSelected() { return this.selection?.rowId ? this.rowGet(this.selection.nodeId, this.selection.rowId) : undefined; }
	get connectionSelected() { return this.selection?.connectionId ? this.connectionGet(this.selection.connectionId) : undefined; }
	get isCardShown() { return Boolean(this.display) && !this.cell && !this.interaction && !this.create && !this.removal; }
	// a removal asked for and waiting for the author's word (DiagramVisualEdit.jsx: removeAsk); null: none
	removalSet(removal) { this.removal = removal ?? null; }
	get isStructureFixed() { return Boolean(this.scope?.isStructureFixed); }

	// the definition of a value of a node (rowId null) or of one of its rows: a field, a property
	fieldDefinitionGet(node, rowId, field) {
		const schema = cardSchemaGet(node, this.registry);
		const definitionList = schema ? rowId ? [...schema.fieldList, ...schema.rowPropertyList] : [...schema.nodePropertyList, ...(schema.displayPropertyList ?? []), cardFooterProperty] : rowId ? [] : nodePropertyListGet(node, this.registry);
		return definitionList.find(item => item.id === field);
	}

	// whether a value may be changed: not one its definition only shows, nor one the scope of the
	// draft keeps as it is
	fieldIsEditable(nodeId, rowId, field) {
		const node = this.nodeGet(nodeId);
		const definition = node ? this.fieldDefinitionGet(node, rowId, field) : undefined;
		if (!definition || definition.isReadOnly) return false;
		return this.scope?.fieldIsEditable ? this.scope.fieldIsEditable(node, rowId ?? null, field) !== false : true;
	}
	nodeLineListGet(nodeId) { return nodeLineListGet(this, nodeId); }

	// the connections attached to a handle, with the role each has there
	// how many lines a handle takes, read by its node as it is drawn: a word typed changes no count,
	// so no node is drawn again for it
	handleConnectionCountGet(nodeId, handleId) { return this.itemComputedGet(`handle-count:${nodeId}:${handleId}`, () => this.handleConnectionListGet(nodeId, handleId).length); }
	handleConnectionListGet(nodeId, handleId) {
		const result = [];
		for (const connection of this.connections) {
			for (const role of ['source', 'target']) {
				const endpoint = connection[role];
				if (!endpointIsDangling(endpoint) && endpoint.nodeId === nodeId && endpoint.handleId === handleId) result.push({ connection, role });
			}
		}
		return result;
	}

	// the row a handle sits on, by its anchor; null for a header or body handle
	handleRowIdGet(nodeId, handleId) {
		const handle = this.handleGet(nodeId, handleId);
		const schema = this.schemaGet(nodeId);
		if (!handle || !schema) return null;
		const prefix = `${schema.anchorPrefix}/`;
		return handle.anchor.target.startsWith(prefix) ? handle.anchor.target.slice(prefix.length) : null;
	}

	// the handles standing on an anchor (a row, the header, the body), read with their defaults
	anchorHandleListGet(nodeId, target) {
		return handleListOf(this.nodeGet(nodeId)).filter(handle => handle.anchor.target === target);
	}
	// the handles of a node read with their defaults (DiagramNodeHandle.js), and the anchors it offers
	// them: the parts a handle may stand on, each with its sides, as validation reads them
	nodeHandleListGet(nodeId) { return handleListOf(this.nodeGet(nodeId)); }
	nodeAnchorListGet(nodeId) { return this.itemComputedGet(`anchors:${nodeId}`, () => nodeAnchorListOf(this.nodeGet(nodeId), this.registry, this.resolve)); }
	// the mode of a node's handles (the tab Handles of its card, card-diagram-impl.md#the-handles-of-a-node):
	// { handleId } (the one open, or null for the list) while it is shown, else null. Read per node, so
	// a node is drawn again only when its own mode changes
	handleModeGet(nodeId) {
		return this.itemComputedGet(`handle-mode:${nodeId}`, () => {
			const display = this.display;
			return display?.nodeId === nodeId && display.tab === 'handle' ? { handleId: display.handleId ?? null } : null;
		});
	}

	// why an endpoint cannot be attached to a handle in a role, or '' when it can.
	// connectionId names the connection the endpoint belongs to (its own
	// attachment at the handle does not count against a single-attach policy)
	endpointAttachReasonGet(connectionId, role, endpoint) {
		if (endpointIsDangling(endpoint)) return '';
		const handle = this.handleGet(endpoint.nodeId, endpoint.handleId);
		if (!handle) return 'Unknown handle.';
		if (!handleRoleAccepts(handle, role)) return `The handle takes no ${role === 'source' ? 'outgoing' : 'incoming'} connection.`;
		const other = this.connectionGet(connectionId)?.[role === 'source' ? 'target' : 'source'];
		if (other && !endpointIsDangling(other) && other.nodeId === endpoint.nodeId && other.handleId === endpoint.handleId) return 'Both ends of a connection cannot be on the same handle.';
		const attached = this.handleConnectionListGet(endpoint.nodeId, endpoint.handleId).filter(item => item.connection.id !== connectionId);
		if (handle.attachPolicy === 'single' && attached.length) return 'The handle takes one connection.';
		return '';
	}

	// the orientation of a new connection between two handles: the first as
	// the source when it can be, else the other way round; null when neither
	connectionOrient(a, b) {
		if (a.nodeId === b.nodeId && a.handleId === b.handleId) return null;
		for (const [source, target] of [[a, b], [b, a]]) {
			if (!this.endpointAttachReasonGet(null, 'source', source) && !this.endpointAttachReasonGet(null, 'target', target)) return { source, target };
		}
		return null;
	}

	// ---------- the path ----------

	// the path resolved against the draft: its canonical form and the display
	// it stands for (DiagramEditPath.js). what the draft no longer has is
	// redirected away, so the display is always of things that exist
	get route() { return pathResolve(this.path, this, this.redirectRuleList); }
	get display() { return this.route.display; }

	// the selection the cards highlight, read off the display: { nodeId,
	// rowId, fieldId, connectionId, propId, anchorId } for a card,
	// { connectionId, anchorId } for a line selected by itself, null for none
	get selection() {
		const display = this.display;
		if (!display) return null;
		if (display.principal === 'connection') return { connectionId: display.connectionId, ...(display.anchorId ? { anchorId: display.anchorId } : {}) };
		if (display.principal === 'selection') return { keyList: display.keyList };
		return { nodeId: display.nodeId, rowId: display.rowId, fieldId: display.fieldId, connectionId: display.connectionId, propId: display.propId, ...(display.anchorId ? { anchorId: display.anchorId } : {}) };
	}

	get cardTab() { return this.display?.tab ?? 'table'; }

	pathSet(path) {
		const route = pathResolve(path, this, this.redirectRuleList);
		const previous = this.display;
		const next = route.display;
		if (this.cell && (this.cell.nodeId !== next?.nodeId || this.cell.rowId !== (next?.rowId ?? null))) this.cell = null;
		// going elsewhere ends the typing step in progress (not the step several commands make
		// together: stepJoin); the path itself is not a step of the history
		if (!pathEquals(route.path, this.path)) { this.path = route.path; if (!this.stepJoinKey) this.history.groupClose(); }
		if (next?.viewId) this.cardViewSet(next.nodeId, next.viewId);
		if (previous?.nodeId !== next?.nodeId || previous?.connectionId !== next?.connectionId) this.message = '';
	}

	// the path cut at a segment (a click on the path bar), and one level up (Escape)
	pathGo(index) { this.pathSet(this.path.slice(0, index + 1)); }
	pathUp() { this.pathSet(this.path.slice(0, -1)); }

	// the canonical form of the path after the draft changed: a removed row
	// takes its segment away, a row renamed keeps its id
	pathNormalize() {
		const route = this.route;
		if (!pathEquals(route.path, this.path)) this.path = route.path;
	}

	// ---------- selection (the path in the terms of the cards) ----------

	select(nodeId, { rowId = null, fieldId = null, connectionId = null, propId = null } = {}) {
		this.pathSet(selectionPathBuild(nodeId, { rowId, fieldId, connectionId, propId }));
		this.message = '';
	}

	selectConnection(connectionId) {
		this.cell = null;
		this.pathSet(connectionId ? [{ kind: 'connection', id: connectionId }] : []);
		this.message = '';
	}

	selectionClear() {
		this.pathSet([]);
		this.cell = null;
		this.message = '';
	}

	// ---------- many things selected (DiagramSelect.js, card-diagram-impl.md#selecting-many) ----------

	// what may be selected, how many at once, by which gesture (DiagramSelect.js): the framework's
	// rule, the diagram's own (select of the draft), the host's over them
	get selectData() {
		if (this.kind !== 'diagram') return {};
		try { return selectDataNormalize(this.value.select); } catch { return {}; }
	}
	get selectPolicy() { return diagramSelectPolicyOf([this.selectData, this.selectPolicyHost]); }

	// the host's layer (config.selectPolicy), in the grammar of select; a wrong one is said and dropped
	selectPolicyHostSet(value) {
		try { this.selectPolicyHost = selectDataNormalize(value, { where: 'config.selectPolicy' }); } catch (error) { this.selectPolicyHost = {}; this.message = error.message; }
	}

	// the type of the node a key names (its kind in the registry), for a rule of its type
	selectTypeOf(key) {
		const target = selectTargetOfKey(key);
		return target?.kind === 'node' ? this.nodeGet(target.nodeId)?.renderer?.type ?? null : null;
	}

	selectGestureIsAllowed(key, gesture) { return selectGestureIsAllowed(this.selectPolicy, key, gesture, this.selectTypeOf); }
	selectRefuseReasonGet(key, gesture) { return selectRefuseReasonGet(this.selectPolicy, key, gesture, this.selectTypeOf); }

	// the diagram's own rule of selecting changed (the card of the diagram): patch over what it says,
	// written as short as it says (DiagramSelect.js: selectDataCompact), one step; a part undefined goes
	selectDataSet(patch) {
		if (this.kind !== 'diagram' || this.isStructureFixed) return false;
		const layer = { ...this.selectData };
		for (const [key, value] of Object.entries(patch ?? {})) { if (value === undefined) delete layer[key]; else layer[key] = value; }
		const written = selectDataCompact(selectDataNormalize(selectDataCompact(layer) ?? null));
		return this.changeApply((documentNext) => {
			if (written === undefined) { if (documentNext.has('select')) documentNext.delete('select'); }
			else documentNext.set('select', documentNext.createNode(written));
		});
	}

	// the keys of what is selected (node:<id>, connection:<id>), in the order they were: of many, all
	// of them; of one, its own (a card with a row of it focused is the card); [] for none
	get selectKeyList() {
		const display = this.display;
		if (!display) return [];
		if (display.principal === 'selection') return display.keyList;
		if (display.principal === 'connection') return [selectKeyOfConnection(display.connectionId)];
		return display.nodeId ? [selectKeyOfNode(display.nodeId)] : [];
	}

	get isSelectMany() { return this.display?.principal === 'selection'; }

	// whether a thing is one of many selected: read by its node or line as it is drawn, a computed of
	// its own, so a thing joining or leaving the selection draws that thing alone
	selectManyHas(key) { return this.itemComputedGet(`select-many:${key}`, () => this.isSelectMany && this.display.keyList.includes(key)); }

	// what is selected made a list of keys: none, the one thing (its path), or many. What may not be
	// one of many (DiagramSelect.js: a line, by the policy) leaves a list of several
	selectKeyListSet(keyList) {
		this.cell = null;
		this.pathSet(selectionPathOf(selectKeyListManyOf(this.selectPolicy, keyList ?? [], this.selectTypeOf)));
		this.message = '';
	}

	// a thing put in or taken out of what is selected (a Shift or Ctrl/⌘ + click). A thing the policy
	// does not let a gesture of many reach is not: the selection stays and the store says why
	selectToggle(key, { gesture = 'toggle' } = {}) {
		if (!this.selectGestureIsAllowed(key, gesture)) { this.message = this.selectRefuseReasonGet(key, gesture); return false; }
		const listBefore = this.selectKeyList;
		const isAdded = !listBefore.includes(key);
		const listNext = selectKeyListToggle(this.selectPolicy, listBefore, key, this.selectTypeOf);
		if (isAdded && !listNext.includes(key)) { this.message = selectCountReasonGet(this.selectPolicy, listBefore.length); return false; }
		this.selectKeyListSet(listNext);
		return true;
	}

	// a tab is a place in the path: the subject the display has for it, or
	// its list (tabPathGet); a tab without a place is not switched to
	cardTabSet(tab) {
		if (!cardTabList.includes(tab)) return false;
		const path = tabPathGet(this.display, tab);
		if (!path) return false;
		this.pathSet(path);
		return true;
	}

	// a click on a handle rotates through the connections attached to it:
	// the first, the second ..., then the list of the card's lines (none
	// chosen), and the first again
	handleClick(nodeId, handleId) {
		const list = this.handleConnectionListGet(nodeId, handleId).map(item => item.connection.id);
		const display = this.display;
		const current = display?.nodeId === nodeId && display.connectionId ? list.indexOf(display.connectionId) : -1;
		const next = current + 1 < list.length ? list[current + 1] : null;
		this.pathSet(next ? selectionPathBuild(nodeId, { connectionId: next }) : [{ kind: 'node', id: nodeId }, { kind: 'lines' }]);
		this.message = '';
	}

	interactionSet(interaction) { this.interaction = interaction; }
	// option.actionId: the panel opens in the state of that action of the host (DiagramCreatePanel.jsx)
	// target: what the panel is of, when it is of a thing ({ kind: node | line | canvas, ... }: a right-click)
	// connect: a line let go on the empty canvas, which what is made there takes (DiagramConnectCreate.js)
	createOpen(position, { actionId, target, param, connect } = {}) { this.create = { position, actionId, ...(target ? { target } : {}), ...(param !== undefined ? { param } : {}), ...(connect ? { connect } : {}) }; this.cell = null; }
	createClose() { this.create = null; }

	// ---------- cells ----------

	cellOpenWantedSet(cell) { this.cellOpenWanted = cell; }
	// taken by the cell it names, once: true when it is that cell
	cellOpenWantedTake(nodeId, rowId, field) {
		const wanted = this.cellOpenWanted;
		if (!wanted || wanted.nodeId !== nodeId || (wanted.rowId ?? null) !== (rowId ?? null) || wanted.field !== field) return false;
		this.cellOpenWanted = null;
		return true;
	}

	// typing in a cell focuses it: a cell of a row, or a property of the card
	cellStart(nodeId, rowId, field) {
		const selection = this.selection;
		if (rowId ? selection?.nodeId !== nodeId || selection?.rowId !== rowId || selection?.fieldId !== field : selection?.nodeId !== nodeId || selection?.propId !== field) this.select(nodeId, rowId ? { rowId, fieldId: field } : { propId: field });
		const node = this.nodeGet(nodeId);
		const item = rowId ? this.rowGet(nodeId, rowId) : node.data;
		this.cell = { nodeId, rowId, field, valueInitial: item[field], isPresent: Object.hasOwn(item, field) };
	}

	// the typing in the cell is one step of the history, closed with the
	// cell; a cell restored by Escape leaves no step (the group ends where
	// it started, DiagramEditHistory.js)
	cellEnd() { this.cell = null; this.history.groupClose(); this.shownNow(); }
	cellCancel() {
		if (!this.cell) return;
		const { nodeId, rowId, field, valueInitial, isPresent } = this.cell;
		this.fieldSet(nodeId, rowId, field, valueInitial, !isPresent);
		this.cell = null;
		this.history.groupClose();
		this.shownNow();
	}

	// the canvas draws the draft now; or a moment after the typing pauses
	shownNow() {
		if (this.shownTimer) { clearTimeout(this.shownTimer); this.shownTimer = null; }
		if (this.rawShown !== this.rawDraft) this.rawShown = this.rawDraft;
		if (this.valueShownCurrent !== this.valueCurrent) this.valueShownCurrent = this.valueCurrent;
	}

	shownLaterSchedule() {
		if (this.shownTimer) clearTimeout(this.shownTimer);
		this.shownTimer = setTimeout(this.shownNow, SHOWN_LATER_MS);
	}

	// a value of the card (rowId null) or of one of its rows. a typed value
	// (every keystroke reaches the draft) is grouped in the history under its
	// field; a picked one (an enum, a boolean) is a step of its own
	fieldSet(nodeId, rowId, field, value, isDelete = false) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		const definition = this.fieldDefinitionGet(node, rowId, field);
		if (!definition || !this.fieldIsEditable(nodeId, rowId, field)) return false;
		const isTyped = !['enum', 'bool'].includes(definition.kind);
		const groupKey = isTyped ? `field:${nodeId}/${rowId ?? ''}/${field}` : null;
		return this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'data'];
			if (rowId) {
				const rowIndex = this.rowsGet(node).findIndex(row => row.id === rowId);
				if (rowIndex < 0) throw new Error('Unknown row.');
				path.push(schema.rowListKey, rowIndex);
			}
			path.push(field);
			if (isDelete) documentNext.deleteIn(path);
			else documentNext.setIn(path, value);
		}, { groupKey, isShownLater: isTyped });
	}

	// a value inside the data of a node, by its path there (['itemList', 2, 'text']): for what a card
	// draws that is no field of a schema (the labels of a color block). value undefined takes it away
	// (an item of a list: the list closes up); a path one past the end of a list adds to it. Validated
	// by the kind like every change, as one step (groupKey: a text being typed)
	nodeDataSet(nodeId, keyPath, value, { groupKey = null } = {}) {
		// a draft whose structure is given takes a value its host keeps in the data of a node, where the
		// scope says so (nodeDataIsEditable), as it takes one kept on a line
		if (this.isStructureFixed && !(this.nodeGet(nodeId) && this.scope?.nodeDataIsEditable?.(this.nodeGet(nodeId), keyPath))) return false;
		return this.changeApply((documentNext) => {
			const path = [...this.nodePathGet(nodeId), 'data', ...keyPath];
			if (value === undefined) { if (documentNext.hasIn(path)) documentNext.deleteIn(path); }
			else documentNext.setIn(path, value !== null && typeof value === 'object' ? documentNext.createNode(value) : value);
		}, { groupKey });
	}

	// a key of the style of a node (DiagramNodeStyle.js: fill, stroke): a color, or undefined for the
	// look of its kind; an empty style goes. A key its kind does not draw is refused by the
	// validation, naming the node. groupKey: a color being picked (a drag of the picker is one step)
	nodeStyleSet(nodeId, key, value, { groupKey = null } = {}) {
		if (this.isStructureFixed || !this.nodeGet(nodeId)) return false;
		return this.changeApply((documentNext) => {
			const path = [...this.nodePathGet(nodeId), 'style'];
			if (value === undefined || value === null || value === '') {
				if (documentNext.hasIn([...path, key])) documentNext.deleteIn([...path, key]);
				const style = documentNext.getIn(path);
				if (style && style.items?.length === 0) documentNext.deleteIn(path);
			} else documentNext.setIn([...path, key], value);
		}, { groupKey });
	}

	// a key of the style of many nodes at once, as nodeStyleSet does it to one: one step (a color picked
	// by dragging, under its groupKey); a node whose kind draws no such key is left as it is
	nodeStyleSetMany(nodeIdList, key, value, { groupKey = null } = {}) {
		const idList = (nodeIdList ?? []).filter(id => this.nodeGet(id));
		if (this.isStructureFixed || !idList.length) return false;
		return this.changeApply((documentNext) => {
			for (const nodeId of idList) {
				const path = [...this.nodePathGet(nodeId), 'style'];
				if (value === undefined || value === null || value === '') {
					if (documentNext.hasIn([...path, key])) documentNext.deleteIn([...path, key]);
					const style = documentNext.getIn(path);
					if (style && style.items?.length === 0) documentNext.deleteIn(path);
				} else documentNext.setIn([...path, key], value);
			}
		}, { groupKey });
	}

	// ---------- rows ----------

	rowInsert(nodeId, index) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema) return null;
		const rows = this.rowsGet(node);
		const id = idNext(schema.anchorPrefix, rows);
		const row = { id, ...schema.rowNew(schema.fieldList) };
		const at = Math.max(0, Math.min(rows.length, index ?? rows.length));
		const isChanged = this.changeApply(documentNext => {
			const next = [...rows];
			next.splice(at, 0, row);
			documentNext.setIn([...this.nodePathGet(nodeId), 'data', schema.rowListKey], documentNext.createNode(next));
			// a row added to a card choosing its rows is one the author wants to see
			if (node.data?.rowDisplay) documentNext.setIn([...this.nodePathGet(nodeId), 'data', 'rowDisplay'], documentNext.createNode([...node.data.rowDisplay, id]));
		});
		if (isChanged) this.select(nodeId, { rowId: id });
		return isChanged ? id : null;
	}

	// ---------- which rows a card shows, and its row breaks (../power-platform/comp-diagram-er.md#table-card-views) ----------

	// the view a card shows while it is edited: not a step, and not saved. a view that went
	// away falls back to the default
	cardViewSet(nodeId, viewId) { this.cardViewIdByNode = { ...this.cardViewIdByNode, [nodeId]: viewId }; }

	cardViewGet(nodeId) {
		const data = this.nodeGet(nodeId)?.data;
		return cardViewListGet(data).find(view => view.id === this.cardViewIdByNode[nodeId]) ?? cardViewDefaultGet(data);
	}

	// the rows the view shown chooses among
	cardViewRowsGet(nodeId) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		return cardViewRowListGet(this.cardViewGet(nodeId), cardViewSourceOf(node.data, schema?.rowListKey));
	}

	// the list of the view shown as a whole: null shows all the rows. a wrong list is refused
	// by the validation
	rowDisplaySet(nodeId, rowDisplay, { groupKey = null } = {}) {
		const view = this.cardViewGet(nodeId);
		return this.changeApply(documentNext => {
			const dataPath = [...this.nodePathGet(nodeId), 'data'];
			const path = view.isImplicit ? [...dataPath, 'rowDisplay'] : [...dataPath, 'viewList', this.nodeGet(nodeId).data.viewList.findIndex(item => item.id === view.id), 'rowDisplay'];
			if (rowDisplay) documentNext.setIn(path, documentNext.createNode(rowDisplay));
			else if (documentNext.hasIn(path)) documentNext.deleteIn(path);
		}, { groupKey });
	}

	// the list as it stands, or, for a view showing all its rows, the list saying just that
	rowDisplayCurrentGet(nodeId) {
		return this.cardViewGet(nodeId).rowDisplay ?? this.cardViewRowsGet(nodeId).map(row => row.id);
	}

	// ---------- the views of a card ----------

	viewListWrite(nodeId, viewList, { groupKey = null } = {}) {
		return this.changeApply(documentNext => {
			const dataPath = [...this.nodePathGet(nodeId), 'data'];
			const data = this.nodeGet(nodeId).data;
			if (viewList.length) documentNext.setIn([...dataPath, 'viewList'], documentNext.createNode(viewList));
			else documentNext.deleteIn([...dataPath, 'viewList']);
			// the card's own list becomes that of its plain view when it declares views
			if (viewList.length && data.rowDisplay !== undefined) documentNext.deleteIn([...dataPath, 'rowDisplay']);
			if (data.viewDefault !== undefined && !viewList.some(view => view.id === data.viewDefault)) documentNext.deleteIn([...dataPath, 'viewDefault']);
		}, { groupKey });
	}

	// a new view. the first declared keeps the plain view the card had, so nothing it showed is lost
	viewAdd(nodeId, mode = 'plain') {
		const data = this.nodeGet(nodeId).data;
		const declared = data.viewList?.length ? data.viewList : [{ id: 'plain', label: 'Plain', mode: 'plain', ...(data.rowDisplay ? { rowDisplay: data.rowDisplay } : {}) }];
		const id = idNext('view', declared);
		const isChanged = this.viewListWrite(nodeId, [...declared, { id, label: `View ${declared.length + 1}`, mode }]);
		if (!isChanged) return null;
		this.pathSet([{ kind: 'node', id: nodeId }, { kind: 'views' }, { kind: 'view', id }]);
		return id;
	}

	// a change of some parameters of a view; undefined removes one. another mode chooses
	// among other rows, so what the view had chosen goes
	viewSet(nodeId, viewId, patch, { groupKey = null } = {}) {
		const viewList = this.nodeGet(nodeId).data.viewList ?? [];
		return this.viewListWrite(nodeId, viewList.map(view => {
			if (view.id !== viewId) return view;
			const { rowDisplay, fieldDisplay, valueRowId, ...rest } = view;
			const base = patch.mode && patch.mode !== view.mode ? rest : view;
			return Object.fromEntries(Object.entries({ ...base, ...patch }).filter(([, value]) => value !== undefined));
		}), { groupKey });
	}

	viewRemove(nodeId, viewId) {
		const isChanged = this.viewListWrite(nodeId, (this.nodeGet(nodeId).data.viewList ?? []).filter(view => view.id !== viewId));
		if (isChanged) this.pathSet([{ kind: 'node', id: nodeId }, { kind: 'views' }]);
		return isChanged;
	}

	viewMove(nodeId, indexFrom, indexTo) {
		const list = [...(this.nodeGet(nodeId).data.viewList ?? [])];
		const [view] = list.splice(indexFrom, 1);
		list.splice(indexTo, 0, view);
		return this.viewListWrite(nodeId, list);
	}

	// null: the first view
	viewDefaultSet(nodeId, viewId) {
		return this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'data', 'viewDefault'];
			if (viewId) documentNext.setIn(path, viewId);
			else if (documentNext.hasIn(path)) documentNext.deleteIn(path);
		});
	}

	viewSwitcherShownSet(nodeId, isShown) {
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data', 'isViewSwitcherHidden'], !isShown));
	}

	// why a row cannot be left out, or ''
	rowHideReasonGet(nodeId, rowId) {
		const node = this.nodeGet(nodeId);
		// a card of many views already draws a line to a row that a view leaves out, on its side
		if (node.data?.viewList?.length) return '';
		const schema = cardSchemaGet(node, this.registry);
		return schema && this.anchorHandleListGet(nodeId, cardRowAnchorBuild(schema, rowId)).length ? 'A handle is on this row: remove it first, or the line would have nowhere to end.' : '';
	}

	rowShownSet(nodeId, rowId, isShown, index) {
		const list = this.rowDisplayCurrentGet(nodeId);
		if (!isShown) {
			const reason = this.rowHideReasonGet(nodeId, rowId);
			if (reason) { this.message = reason; return false; }
			return this.rowDisplaySet(nodeId, cardRowDisplayWithout(list, rowId));
		}
		if (cardRowDisplayIdListOf(list).includes(rowId)) return false;
		const next = [...list];
		next.splice(index ?? next.length, 0, rowId);
		return this.rowDisplaySet(nodeId, next);
	}

	// why no row break can go at a place of the list, or '': two side by side say nothing more
	// than one, and their marks would run into each other
	rowBreakInsertReasonGet(nodeId, at) {
		const list = this.rowDisplayCurrentGet(nodeId);
		const isBreak = entry => entry !== undefined && (typeof entry !== 'string' || entry === '...');
		return isBreak(list[at - 1]) || isBreak(list[at]) ? 'A row break is already there.' : '';
	}

	// a row break after a row, at a place of the list, or at its end
	rowBreakInsert(nodeId, { afterRowId, index, text = '' } = {}) {
		const list = this.rowDisplayCurrentGet(nodeId);
		const at = afterRowId !== undefined ? list.indexOf(afterRowId) + 1 : index ?? list.length;
		if (afterRowId !== undefined && at === 0) { this.message = `The row ${afterRowId} is not shown.`; return null; }
		const reason = this.rowBreakInsertReasonGet(nodeId, at);
		if (reason) { this.message = reason; return null; }
		const next = [...list];
		next.splice(at, 0, text ? { break: text } : '...');
		return this.rowDisplaySet(nodeId, next) ? at : null;
	}

	rowBreakTextSet(nodeId, index, text) {
		const list = [...this.rowDisplayCurrentGet(nodeId)];
		const { rowList, isExpanded } = typeof list[index] === 'object' ? list[index] : {};
		list[index] = rowList ? { break: text, rowList, ...(isExpanded === undefined ? {} : { isExpanded }) } : text ? { break: text } : '...';
		return this.rowDisplaySet(nodeId, list, { groupKey: `rowBreak:${nodeId}/${index}` });
	}

	// the rows behind a row break: they leave the places they had in the list. none: only the mark.
	// isExpanded: open at first, undefined to keep what it says
	rowBreakFoldSet(nodeId, index, { rowList, isExpanded } = {}) {
		const entry = this.rowDisplayCurrentGet(nodeId)[index];
		if (entry === undefined || (typeof entry === 'string' && entry !== '...')) { this.message = 'There is no row break at that place.'; return false; }
		const rowListNext = rowList ?? entry.rowList ?? [];
		const text = typeof entry === 'object' ? entry.break : '';
		const isExpandedNext = isExpanded ?? entry.isExpanded;
		const entryNext = rowListNext.length ? { break: text, rowList: rowListNext, ...(isExpandedNext === undefined ? {} : { isExpanded: isExpandedNext }) } : text ? { break: text } : '...';
		const list = this.rowDisplayCurrentGet(nodeId).map((item, position) => (position === index ? entryNext : item));
		return this.rowDisplaySet(nodeId, list.filter((item) => item === entryNext || !rowListNext.includes(item)));
	}

	rowDisplayMove(nodeId, indexFrom, indexTo) {
		const list = [...this.rowDisplayCurrentGet(nodeId)];
		const [entry] = list.splice(indexFrom, 1);
		list.splice(indexTo, 0, entry);
		return this.rowDisplaySet(nodeId, list);
	}

	rowDisplayEntryRemove(nodeId, index) {
		const list = this.rowDisplayCurrentGet(nodeId);
		if (typeof list[index] === 'string' && list[index] !== '...') return this.rowShownSet(nodeId, list[index], false);
		return this.rowDisplaySet(nodeId, list.filter((_, position) => position !== index));
	}

	rowMove(nodeId, rowId, indexTo) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema) return false;
		const rows = this.rowsGet(node);
		const indexFrom = rows.findIndex(row => row.id === rowId);
		const at = Math.max(0, Math.min(rows.length - 1, indexTo));
		if (indexFrom < 0 || indexFrom === at) return false;
		return this.changeApply(documentNext => {
			const next = [...rows];
			const [row] = next.splice(indexFrom, 1);
			next.splice(at, 0, row);
			documentNext.setIn([...this.nodePathGet(nodeId), 'data', schema.rowListKey], documentNext.createNode(next));
		});
	}

	// a row goes with its handles; their connections are detached (the end
	// stays where the handle was, as a dangling end)
	rowRemove(nodeId, rowId, positionGet) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema) return false;
		const target = cardRowAnchorBuild(schema, rowId);
		const removed = this.anchorHandleListGet(nodeId, target);
		const isChanged = this.changeApply(documentNext => {
			this.endpointsDetach(documentNext, endpoint => endpoint.nodeId === nodeId && removed.some(handle => handle.id === endpoint.handleId), positionGet);
			const path = this.nodePathGet(nodeId);
			documentNext.setIn([...path, 'data', schema.rowListKey], documentNext.createNode(this.rowsGet(node).filter(row => row.id !== rowId)));
			if (node.data?.rowDisplay) documentNext.setIn([...path, 'data', 'rowDisplay'], documentNext.createNode(cardRowDisplayWithout(node.data.rowDisplay, rowId)));
			if (node.data?.viewList) documentNext.setIn([...path, 'data', 'viewList'], documentNext.createNode(cardViewListPrune(node.data.viewList, schema.kind === 'table' ? { plainId: rowId, recordId: rowId } : { plainId: rowId, columnId: rowId })));
			documentNext.setIn([...path, 'handles'], documentNext.createNode((node.handles ?? []).filter(handle => !removed.some(item => item.id === handle.id))));
		});
		if (isChanged) this.pathSet([{ kind: 'node', id: nodeId }, { kind: 'rows' }]);
		return isChanged;
	}

	// ---------- columns (the fields of a generic table) ----------

	columnInsert(nodeId, index) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema?.isFieldListEditable) return null;
		const fields = node.data.fields ?? [];
		const id = idNext('field', fields);
		const at = Math.max(0, Math.min(fields.length, index ?? fields.length));
		const isChanged = this.changeApply(documentNext => {
			const next = [...fields];
			next.splice(at, 0, { id, label: 'Field' });
			documentNext.setIn([...this.nodePathGet(nodeId), 'data', 'fields'], documentNext.createNode(next));
		});
		if (isChanged) this.select(nodeId, { fieldId: id });
		return isChanged ? id : null;
	}

	columnMove(nodeId, fieldId, indexTo) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema?.isFieldListEditable) return false;
		const fields = node.data.fields ?? [];
		const indexFrom = fields.findIndex(field => field.id === fieldId);
		const at = Math.max(0, Math.min(fields.length - 1, indexTo));
		if (indexFrom < 0 || indexFrom === at) return false;
		return this.changeApply(documentNext => {
			const next = [...fields];
			const [field] = next.splice(indexFrom, 1);
			next.splice(at, 0, field);
			documentNext.setIn([...this.nodePathGet(nodeId), 'data', 'fields'], documentNext.createNode(next));
		});
	}

	columnRemove(nodeId, fieldId) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema?.isFieldListEditable) return false;
		const fields = node.data.fields ?? [];
		if (fields.length <= 1) { this.message = 'A table keeps at least one column.'; return false; }
		const isChanged = this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'data'];
			documentNext.setIn([...path, 'fields'], documentNext.createNode(fields.filter(field => field.id !== fieldId)));
			documentNext.setIn([...path, 'rows'], documentNext.createNode(this.rowsGet(node).map(({ [fieldId]: _, ...row }) => row)));
			if (node.data.viewList) documentNext.setIn([...path, 'viewList'], documentNext.createNode(cardViewListPrune(node.data.viewList, { columnId: fieldId })));
		});
		if (isChanged) this.pathSet([{ kind: 'node', id: nodeId }, { kind: 'fields' }]);
		return isChanged;
	}

	columnLabelSet(nodeId, fieldId, label) {
		const node = this.nodeGet(nodeId);
		const schema = cardSchemaGet(node, this.registry);
		if (!schema?.isFieldListEditable) return false;
		const index = (node.data.fields ?? []).findIndex(field => field.id === fieldId);
		if (index < 0) return false;
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'data', 'fields', index, 'label'], label), { groupKey: `column:${nodeId}/${fieldId}`, isShownLater: true });
	}

	// ---------- handles ----------

	// adds or removes the handle on one side of an anchor (a row, the header): the switches of a
	// row's handles. Removing one moves its lines as handleRemove does
	handleSideSet(nodeId, target, side, isPresent, positionGet) {
		const node = this.nodeGet(nodeId);
		if (!node) return false;
		const existing = this.anchorHandleListGet(nodeId, target).find(handle => handle.anchor.side === side);
		if (isPresent === Boolean(existing)) return true;
		if (isPresent) return Boolean(this.handleAdd(nodeId, { target, side, offset: 0.5 }));
		return this.handleRemove(nodeId, existing.id, positionGet);
	}

	handleAttachPolicySet(nodeId, handleId, policy) {
		if (!attachPolicyList.includes(policy)) return false;
		const index = (this.nodeGet(nodeId)?.handles ?? []).findIndex(handle => handle.id === handleId);
		if (index < 0) return false;
		return this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'handles', index, 'attachPolicy'];
			if (policy === 'multiple') documentNext.deleteIn(path);
			else documentNext.setIn(path, policy);
		});
	}

	// ---------- the handles of a node (card-diagram-impl.md#the-handles-of-a-node) ----------
	// Every command is one step of the history; what validation refuses (a side the part does not
	// offer, a line on a handle that no longer takes it) is refused with its reason

	// a handle added on a part of the node: on a side it offers (the freest when none is given), at a
	// place along it (the middle of the widest gap when none is given), taking lines both ways.
	// -> its id, or null
	handleAdd(nodeId, { target = 'body', side = null, offset = null, direction = 'both' } = {}) {
		const node = this.nodeGet(nodeId);
		if (!node || this.kind !== 'diagram') return null;
		const anchor = this.nodeAnchorListGet(nodeId).find(item => item.id === target);
		if (!anchor) { this.message = `The node has no part "${target}" to put a handle on.`; return null; }
		const handleList = handleListOf(node);
		const sideTaken = side ?? handleSideFreeOf(handleList, target, anchor.sideList);
		if (!anchor.sideList.includes(sideTaken)) { this.message = `A handle on this part stands on its ${anchor.sideList.join(', ')} side.`; return null; }
		const id = handleIdNew(handleList, target, sideTaken);
		const handle = { id, direction, anchor: handleAnchorWrite({ target, side: sideTaken, offset: offset ?? handleOffsetFreeOf(handleList, target, sideTaken) }) };
		const isChanged = this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'handles'], documentNext.createNode([...(node.handles ?? []), handle])));
		return isChanged ? id : null;
	}

	// a handle put elsewhere: another part (its side kept when the part offers it, else the first it
	// offers), another side, another place along it. Its id and its lines stay. groupKey: a value typed
	// or dragged in steps, one step of the history
	handleAnchorSet(nodeId, handleId, { target, side, offset } = {}, { groupKey = null } = {}) {
		const node = this.nodeGet(nodeId);
		const index = (node?.handles ?? []).findIndex(handle => handle.id === handleId);
		if (index < 0) return false;
		const before = handleListOf(node)[index].anchor;
		const targetNext = target ?? before.target;
		const anchor = this.nodeAnchorListGet(nodeId).find(item => item.id === targetNext);
		if (!anchor) { this.message = `The node has no part "${targetNext}" to put a handle on.`; return false; }
		let sideNext = side ?? before.side;
		if (!anchor.sideList.includes(sideNext)) {
			if (side) { this.message = `A handle on this part stands on its ${anchor.sideList.join(', ')} side.`; return false; }
			sideNext = anchor.sideList[0];
		}
		const offsetNext = Math.round(Math.min(1, Math.max(0, Number(offset ?? before.offset))) * 100) / 100;
		if (!Number.isFinite(offsetNext)) return false;
		if (targetNext === before.target && sideNext === before.side && offsetNext === before.offset) return true;
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'handles', index, 'anchor'], documentNext.createNode(handleAnchorWrite({ target: targetNext, side: sideNext, offset: offsetNext }))), { groupKey });
	}

	// which way lines go through a handle: in (they arrive), out (they leave), both. A line the handle
	// would no longer take refuses the change, saying which
	handleDirectionSet(nodeId, handleId, direction) {
		if (!HANDLE_DIRECTION_LIST.includes(direction)) return false;
		const index = (this.nodeGet(nodeId)?.handles ?? []).findIndex(handle => handle.id === handleId);
		if (index < 0) return false;
		const refused = this.handleConnectionListGet(nodeId, handleId).find(({ role }) => !handleRoleAccepts({ direction }, role));
		if (refused) { this.message = `The line "${refused.connection.label?.text || refused.connection.id}" ${refused.role === 'source' ? 'leaves' : 'arrives at'} this handle: move it first.`; return false; }
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'handles', index, 'direction'], direction));
	}

	// whether its square is drawn when the diagram is read (isMarkerHidden: a line leaving what is no
	// place to connect); the editor always draws it
	handleMarkerHiddenSet(nodeId, handleId, isHidden) {
		const index = (this.nodeGet(nodeId)?.handles ?? []).findIndex(handle => handle.id === handleId);
		if (index < 0) return false;
		return this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'handles', index, 'isMarkerHidden'];
			if (isHidden) documentNext.setIn(path, true);
			else documentNext.deleteIn(path);
		});
	}

	// where the lines on a handle would go if it were taken away (DiagramNodeHandle.js):
	// [{ connection, role, handleIdTo | null }], null being a free end where the handle was
	handleRemovePlanGet(nodeId, handleId) {
		return handleRemovePlanOf(handleListOf(this.nodeGet(nodeId)), handleId, this.handleConnectionListGet(nodeId, handleId),
			(connection, role, other) => this.endpointAttachReasonGet(connection.id, role, { nodeId, handleId: other.id }));
	}

	// a handle taken away: each of its lines moves to another handle of the same part that takes it,
	// else keeps a free end where the handle was. Nothing is refused for being connected
	handleRemove(nodeId, handleId, positionGet) {
		const node = this.nodeGet(nodeId);
		const handles = node?.handles ?? [];
		if (!handles.some(handle => handle.id === handleId)) return false;
		const plan = this.handleRemovePlanGet(nodeId, handleId);
		return this.changeApply(documentNext => {
			for (const { connection, role, handleIdTo } of plan) {
				if (!handleIdTo) continue;
				const index = this.connections.findIndex(item => item.id === connection.id);
				documentNext.setIn(['connections', index, role], documentNext.createNode({ nodeId, handleId: handleIdTo }));
			}
			const detachKeyList = plan.filter(item => !item.handleIdTo).map(item => `${item.connection.id}/${item.role}`);
			if (detachKeyList.length) this.endpointsDetachOf(documentNext, (connection, role) => detachKeyList.includes(`${connection.id}/${role}`), positionGet);
			documentNext.setIn([...this.nodePathGet(nodeId), 'handles'], documentNext.createNode(handles.filter(handle => handle.id !== handleId)));
		});
	}

	// the ends of lines a predicate picks set free where their handles are drawn (48 out from the side),
	// else at the place of their node
	endpointsDetach(documentNext, predicate, positionGet) {
		this.endpointsDetachOf(documentNext, (connection, role) => predicate(connection[role]), positionGet);
	}
	endpointsDetachOf(documentNext, predicate, positionGet) {
		this.connections.forEach((connection, index) => {
			for (const role of ['source', 'target']) {
				const endpoint = connection[role];
				if (endpointIsDangling(endpoint) || !predicate(connection, role)) continue;
				const placed = positionGet?.(endpoint.nodeId, endpoint.handleId);
				const node = this.nodeGet(endpoint.nodeId);
				const position = placed
					? { x: Math.round(placed.x + (placed.side === 'left' ? -48 : placed.side === 'right' ? 48 : 0)), y: Math.round(placed.y + (placed.side === 'top' ? -48 : placed.side === 'bottom' ? 48 : 0)) }
					: { x: node?.position?.x ?? 0, y: node?.position?.y ?? 0 };
				documentNext.setIn(['connections', index, role], documentNext.createNode({ position }));
			}
		});
	}

	// ---------- nodes ----------

	// a node from the create entries of the registry, at a canvas position
	nodeAdd(entryId, position) {
		if (this.kind !== 'diagram') return null;
		const entry = this.registry?.createEntryList.find(item => item.id === entryId);
		if (!entry || entry.isConnection) return null;
		const node = { ...entry.create(prefix => idNext(prefix, this.nodes)), position: { x: Math.round(position.x), y: Math.round(position.y) } };
		const isChanged = this.changeApply(documentNext => {
			if (!documentNext.has('nodes')) documentNext.set('nodes', documentNext.createNode([]));
			documentNext.addIn(['nodes'], documentNext.createNode(node));
		});
		if (isChanged) this.select(node.id);
		return isChanged ? node.id : null;
	}

	// a card holding a component of the page (card-comp), at a place: the component of an entry of
	// cardCompEntryListBuild, started as its source starts it (null: an empty card); selected
	nodeCompAdd(entry, position) {
		if (this.kind !== 'diagram' || this.isStructureFixed) return null;
		const nodeNew = cardCompNodeCreate(prefix => idNext(prefix, this.nodes), entry);
		const node = { ...nodeNew, data: this.cardDataOfNew(nodeNew.data), position: { x: Math.round(position.x), y: Math.round(position.y) } };
		const isChanged = this.changeApply(documentNext => {
			if (!documentNext.has('nodes')) documentNext.set('nodes', documentNext.createNode([]));
			documentNext.addIn(['nodes'], documentNext.createNode(node));
		});
		if (isChanged) this.select(node.id);
		return isChanged ? node.id : null;
	}

	// a node drawn by a registered component (renderer.component), with its
	// data and an in handle on the left and an out handle on the right of its
	// body: what the create panel adds for an object found by the search
	// (compName ObjectView, data { object }). the engine knows the component
	// only by its name; the normalization checks it draws visualizationNode
	nodeComponentAdd(compName, data, position, idPrefix = 'node') {
		if (this.kind !== 'diagram') return null;
		const node = {
			id: idNext(idPrefix, this.nodes),
			renderer: { component: compName },
			position: { x: Math.round(position.x), y: Math.round(position.y) },
			data,
			handles: [
				{ id: 'in', direction: 'in', anchor: { side: 'left' } },
				{ id: 'out', direction: 'out', anchor: { side: 'right' } },
			],
		};
		const isChanged = this.changeApply(documentNext => {
			if (!documentNext.has('nodes')) documentNext.set('nodes', documentNext.createNode([]));
			documentNext.addIn(['nodes'], documentNext.createNode(node));
		});
		if (isChanged) this.select(node.id);
		return isChanged ? node.id : null;
	}

	// the nodes and the connections replaced whole by what a generator made of them (a
	// source of the create panel bringing a piece of graph with its lines, a diagram
	// made again from its data): one step of the history, validated like any change.
	// the generator answers for what it leaves out; the path is re-resolved, and with
	// selectId that node is focused
	graphSet({ nodes, connections }, { selectId } = {}) {
		if (this.kind !== 'diagram') return false;
		const isChanged = this.changeApply(documentNext => {
			documentNext.set('nodes', documentNext.createNode(nodes ?? []));
			documentNext.set('connections', documentNext.createNode(connections ?? []));
		});
		if (isChanged && selectId && this.nodeGet(selectId)) this.select(selectId);
		return isChanged;
	}

	// a node goes alone: the connections on its handles stay, their ends dangling where the handles
	// were; a background drawn around it (around) no longer frames it, and one that framed it alone
	// keeps the box it has (boxGet(nodeId): its box as drawn, else estimated from the sizes written)
	nodeRemove(nodeId, positionGet, { boxGet } = {}) {
		if (this.kind !== 'diagram') return false;
		const isChanged = this.changeApply(documentNext => this.nodeRemoveWrite(documentNext, nodeId, { positionGet, boxGet }));
		// the node is the principal of the card it was removed from; another
		// card's path is only re-resolved (its lines may have come loose)
		if (isChanged && !(this.display?.nodeId && this.display.nodeId !== nodeId)) this.selectionClear();
		return isChanged;
	}

	// ---------- containers (card-diagram-impl.md#a-container) ----------
	// A container (a stack) holds nodes in place: they stay nodes of the diagram, edited, selected and
	// connected as ever, and it lays them out (contain.nodeIdList, in their order). One step each

	// the container holding a node, as written: its id, or null
	containerOfGet(nodeId) { return this.nodes.find(node => node.contain?.nodeIdList?.includes(nodeId))?.id ?? null; }
	nodeIsContainer(nodeId) { return typeof this.registry?.kindByType[this.nodeGet(nodeId)?.renderer?.type]?.contract.containLayoutOf === 'function'; }
	// whether a container lays out what it holds freely (each where it is put: the position of a node
	// it holds is its place in the body), as its kind says of its data now
	containIsFree(containerId) {
		const node = this.nodeGet(containerId);
		const contract = this.registry?.kindByType[node?.renderer?.type]?.contract;
		if (typeof contract?.containLayoutOf !== 'function') return false;
		try {
			return contract.containLayoutOf(node.data ?? {})?.direction === CONTAIN_DIRECTION_FREE;
		} catch {
			return false;
		}
	}
	// a container in words: its title without its icons, '' when it has none
	containerNameGet(containerId) { return cardIconTextStrip(this.nodeGet(containerId)?.data?.title ?? ''); }

	// the footer of a container (DiagramContainFooter.js), as written: { mode, text } or null (none)
	containFooterGet(nodeId) {
		const footer = this.nodeGet(nodeId)?.contain?.footer;
		return footer && typeof footer === 'object' ? { mode: footer.mode ?? 'text', text: typeof footer.text === 'string' ? footer.text : '' } : null;
	}

	// a footer written (its mode, its words; words emptied leave an empty footer) or taken away (null)
	containFooterSet(nodeId, footer) {
		if (!this.nodeIsContainer(nodeId)) { this.message = 'Only a container has a footer.'; return false; }
		return this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'contain', 'footer'];
			if (footer) documentNext.setIn(path, documentNext.createNode(containFooterWrite(footer)));
			else if (documentNext.hasIn(path)) documentNext.deleteIn(path);
		});
	}

	// an empty footer, a message its words are typed into (the canvas opens them); false: it has one
	containFooterAdd(nodeId) { return !this.containFooterGet(nodeId) && this.containFooterSet(nodeId, { mode: 'text', text: '' }); }
	containFooterRemove(nodeId) { return Boolean(this.containFooterGet(nodeId)) && this.containFooterSet(nodeId, null); }

	// why a node cannot go into a container, or '' when it can: itself, one holding it, a background
	// drawn around others, a node pinned to the viewport
	nodeContainReasonGet(containerId, nodeId) {
		if (!this.nodeIsContainer(containerId)) return 'It holds nothing.';
		const node = this.nodeGet(nodeId);
		if (!node || nodeId === containerId) return 'It cannot hold itself.';
		if (node.around) return 'A block drawn around others is not held.';
		if (node.pin !== undefined) return 'A node pinned to the view is not held.';
		for (let id = this.holdParentGet(containerId); id; id = this.holdParentGet(id)) if (id === nodeId) return 'It holds this container.';
		if (this.nodeIsGroup(nodeId) && !this.containIsFree(containerId)) return 'A group stands only in a container laying out freely (each where it is put): this one arranges what it holds.';
		// what the kind of the container says it takes (contract.containReasonOf: '' when it takes it)
		const container = this.nodeGet(containerId);
		const contract = this.registry?.kindByType[container?.renderer?.type]?.contract;
		if (typeof contract?.containReasonOf === 'function') {
			const reason = contract.containReasonOf({ container, node, isGroup: this.nodeIsGroup(nodeId), isContainer: this.nodeIsContainer(nodeId) });
			if (reason) return String(reason);
		}
		return '';
	}

	// a node put into a container at an index of what it holds (the end when absent): taken out of the
	// container it was in, so the same command reorders and moves from one container to another.
	// option.position: where it stands in the body of a container laid out freely (from the body's top
	// left corner: containFreePlaceOf), written as its position; moved there, it is a move inside it.
	// A node coming in without one has its position taken away: a container places it itself (a free
	// one where its grid would), so a container later laid out freely shows it where its grid put it
	nodeContainSet(containerId, nodeId, index = null, { position = null } = {}) {
		if (this.kind !== 'diagram' || this.isStructureFixed) return false;
		const reason = this.nodeContainReasonGet(containerId, nodeId);
		if (reason) { this.message = reason; return false; }
		const container = this.nodeGet(containerId);
		const node = this.nodeGet(nodeId);
		const isFree = this.containIsFree(containerId);
		const listBefore = container.contain?.nodeIdList ?? [];
		const listWithout = listBefore.filter(id => id !== nodeId);
		const at = Math.max(0, Math.min(listWithout.length, index ?? listWithout.length));
		const listNext = [...listWithout.slice(0, at), nodeId, ...listWithout.slice(at)];
		const fromId = this.containerOfGet(nodeId);
		const place = isFree && position ? { x: Math.max(0, Math.round(position.x)), y: Math.max(0, Math.round(position.y)) } : null;
		const isPlaceSame = !place || (node.position && node.position !== 'auto' && node.position.x === place.x && node.position.y === place.y);
		if (fromId === containerId && listNext.join('\u0000') === listBefore.join('\u0000') && isPlaceSame) return true;
		return this.changeApply(documentNext => {
			if (fromId && fromId !== containerId) {
				const from = this.nodeGet(fromId);
				documentNext.setIn([...this.nodePathGet(fromId), 'contain', 'nodeIdList'], documentNext.createNode(from.contain.nodeIdList.filter(id => id !== nodeId)));
			}
			documentNext.setIn([...this.nodePathGet(containerId), 'contain'], documentNext.createNode({ ...(container.contain ?? {}), nodeIdList: listNext }));
			const positionPath = [...this.nodePathGet(nodeId), 'position'];
			if (place) documentNext.setIn(positionPath, documentNext.createNode(place));
			else if (fromId !== containerId && !node.isPositionLocked && documentNext.hasIn(positionPath)) documentNext.deleteIn(positionPath);
			// held by one at most: out of the group it was in (a group around what it holds left with nothing goes)
			if (this.groupOfGet(nodeId)) {
				const parentOfNext = new Map(this.groupMap);
				parentOfNext.delete(nodeId);
				this.nodeDeleteWrite(documentNext, [...this.groupMembershipWrite(documentNext, parentOfNext)]);
			}
		});
	}

	// a node taken out of its container, standing where it was let go (position), a node of its own
	// on the canvas. One lying in its body through a group (holdSpaceGet) leaves that group
	nodeContainRelease(nodeId, position) {
		const containerId = this.containerOfGet(nodeId);
		if (!containerId && this.holdSpaceGet(nodeId) && position) {
			return this.changeApply(documentNext => {
				documentNext.setIn([...this.nodePathGet(nodeId), 'position'], documentNext.createNode({ x: Math.round(position.x), y: Math.round(position.y) }));
				const parentOfNext = new Map(this.groupMap);
				parentOfNext.delete(nodeId);
				this.nodeDeleteWrite(documentNext, [...this.groupMembershipWrite(documentNext, parentOfNext)]);
			});
		}
		if (!containerId || !position) return false;
		const container = this.nodeGet(containerId);
		return this.changeApply(documentNext => {
			documentNext.setIn([...this.nodePathGet(containerId), 'contain', 'nodeIdList'], documentNext.createNode(container.contain.nodeIdList.filter(id => id !== nodeId)));
			documentNext.setIn([...this.nodePathGet(nodeId), 'position'], documentNext.createNode({ x: Math.round(position.x), y: Math.round(position.y) }));
		});
	}

	// the backgrounds drawn around a node (their around names it): [{ node, isAlone }], isAlone when
	// it is the only one they frame
	nodeAroundListOf(nodeId) {
		return this.nodes.filter(node => node.around?.nodeIdList?.includes(nodeId)).map(node => ({ node, isAlone: node.around.nodeIdList.length === 1 }));
	}

	// ---------- groups (card-diagram-impl.md#groups, GroupCard.jsx) ----------
	// A group holds nodes by membership (group.nodeIdList of its node), other groups among them; each
	// node is in one group at most. Its nodes keep their own places: a group around what it holds
	// (fit) has its box from theirs, one with a box of its own (box) its place and size written

	nodeIsGroup(nodeId) { return this.registry?.kindByType[this.nodeGet(nodeId)?.renderer?.type]?.contract.isGroup === true; }
	// the group holding each node (Map nodeId -> groupId), as written
	get groupMap() { return diagramGroupMapGet(this.nodes); }
	groupOfGet(nodeId) { return this.groupMap.get(nodeId) ?? null; }
	// the groups holding a node, the nearest first
	groupAncestorIdListGet(nodeId) {
		const list = [];
		for (let id = this.groupOfGet(nodeId); id && !list.includes(id); id = this.groupOfGet(id)) list.push(id);
		return list;
	}
	// everything a group holds, at every depth (the groups in it too), in the order of the nodes
	groupDescendantIdListGet(groupId) {
		const idSet = new Set();
		const visit = (id) => { for (const child of this.nodeGet(id)?.group?.nodeIdList ?? []) if (!idSet.has(child)) { idSet.add(child); visit(child); } };
		visit(groupId);
		return this.nodes.filter(node => idSet.has(node.id)).map(node => node.id);
	}
	// the nodes that move with what is selected: those selected, and everything a group selected holds
	get selectMoveIdSet() {
		const idSet = new Set();
		for (const key of this.selectKeyList) {
			if (!key.startsWith('node:')) continue;
			const id = key.slice('node:'.length);
			idSet.add(id);
			if (this.nodeIsGroup(id)) for (const child of this.groupDescendantIdListGet(id)) idSet.add(child);
		}
		return idSet;
	}
	// a list of keys without what a group in it holds (a box taking a group takes it as one thing)
	selectKeyListGroupCollapse(keyList) {
		const nodeIdSet = new Set(keyList.filter(key => key.startsWith('node:')).map(key => key.slice('node:'.length)));
		return keyList.filter(key => !key.startsWith('node:') || !this.groupAncestorIdListGet(key.slice('node:'.length)).some(id => nodeIdSet.has(id)));
	}

	// the group a node of a change is at (its place in the nodes being written): by id, as the change
	// may have moved the others
	nodeIndexIn(documentNext, nodeId) { return (documentNext.get('nodes')?.items ?? []).findIndex(item => item.get?.('id') === nodeId); }

	// the lists of the groups written as a map says (parentOfNext: Map nodeId -> groupId of what is held),
	// inside a change and before any node of it is deleted or added: what stays keeps its order, what
	// joins comes after it in the order of the nodes; a group around what it holds left with nothing
	// goes, and leaves its own group, and so up. groupNewIdSet: groups being made by the change (their
	// lists written by the caller); replaceById: Map id -> ids taking its place in the list it was in (a
	// group let go of: what it held stands where it stood). -> the ids of the groups that go
	groupMembershipWrite(documentNext, parentOfNext, { groupNewIdSet = new Set(), replaceById = new Map() } = {}) {
		const nodeOrder = this.nodes.map(node => node.id);
		const orderOf = id => { const at = nodeOrder.indexOf(id); return at < 0 ? nodeOrder.length : at; };
		const listById = new Map();
		const listBeforeById = new Map();
		for (const node of this.nodes) {
			if (!this.nodeIsGroup(node.id)) continue;
			const before = node.group?.nodeIdList ?? [];
			const kept = before.flatMap(id => (parentOfNext.get(id) === node.id ? [id] : (replaceById.get(id) ?? []).filter(other => parentOfNext.get(other) === node.id)));
			const joined = [...parentOfNext.entries()].filter(([id, groupId]) => groupId === node.id && !kept.includes(id)).map(([id]) => id).sort((a, b) => orderOf(a) - orderOf(b));
			listById.set(node.id, [...kept, ...joined]);
			listBeforeById.set(node.id, before);
		}
		const goneSet = new Set();
		const isFitOf = id => !groupNewIdSet.has(id) && nodeSizeModeOf(this.nodeGet(id)) === 'fit';
		for (let isChanged = true; isChanged;) {
			isChanged = false;
			for (const [groupId, list] of listById) {
				if (goneSet.has(groupId) || list.length || !isFitOf(groupId)) continue;
				goneSet.add(groupId);
				const parentId = parentOfNext.get(groupId);
				parentOfNext.delete(groupId);
				if (parentId && listById.has(parentId)) listById.set(parentId, listById.get(parentId).filter(id => id !== groupId));
				isChanged = true;
			}
		}
		for (const [groupId, list] of listById) {
			if (goneSet.has(groupId) || JSON.stringify(list) === JSON.stringify(listBeforeById.get(groupId))) continue;
			documentNext.setIn([...this.nodePathGet(groupId), 'group', 'nodeIdList'], documentNext.createNode(list));
		}
		return goneSet;
	}

	// nodes deleted from a change, the last first (deleting one shifts the places of those after it),
	// their lines detached where they were
	nodeDeleteWrite(documentNext, idList, positionGet) {
		const idSet = new Set(idList);
		this.endpointsDetach(documentNext, endpoint => idSet.has(endpoint.nodeId), positionGet);
		// no container names what goes (a group left with nothing, in a container: holding things is one tree)
		for (const container of this.nodes) {
			if (!container.contain || idSet.has(container.id)) continue;
			const path = [...this.nodePathGet(container.id), 'contain', 'nodeIdList'];
			const now = documentNext.getIn(path)?.toJSON?.() ?? container.contain.nodeIdList ?? [];
			if (now.some(id => idSet.has(id))) documentNext.setIn(path, documentNext.createNode(now.filter(id => !idSet.has(id))));
		}
		for (const index of idList.map(id => this.nodes.findIndex(node => node.id === id)).filter(index => index >= 0).sort((a, b) => b - a)) documentNext.deleteIn(['nodes', index]);
	}

	// why nodes cannot be grouped ('' when they can): a node pinned to the viewport is on no canvas
	// the kind of a group in the registry of the diagram (contract.isGroup), null where it has none
	get groupType() { return Object.values(this.registry?.kindByType ?? {}).find(kind => kind.contract?.isGroup === true)?.type ?? null; }

	groupCreateReasonGet(nodeIdList) {
		if (!this.groupType) return 'This diagram has no groups.';
		return this.holdReasonGet(nodeIdList, { type: this.groupType });
	}

	// a new group holding nodes, as one step, selected (Ctrl/⌘ + G): holdNew of the group
	groupCreate(nodeIdListGiven, { name = '', geometry = {} } = {}) {
		if (!this.groupType) { this.message = 'This diagram has no groups.'; return null; }
		return this.holdNew(nodeIdListGiven, { type: this.groupType, name, geometry });
	}

	// a group let go of, as one step: what it held goes into the group it was in (or stands alone), the
	// group goes; what it held is selected. -> the ids it held, null when refused
	groupUngroup(groupId) {
		if (this.isStructureFixed || !this.nodeIsGroup(groupId)) return null;
		const childList = [...(this.nodeGet(groupId).group?.nodeIdList ?? [])];
		const parentId = this.groupOfGet(groupId);
		// in a container: what it held takes its place among what the container holds, where it lies
		const containerId = this.containerOfGet(groupId);
		const isChanged = this.changeApply((documentNext) => {
			if (containerId) {
				const list = this.nodeGet(containerId).contain.nodeIdList;
				documentNext.setIn([...this.nodePathGet(containerId), 'contain', 'nodeIdList'], documentNext.createNode(list.flatMap(id => (id === groupId ? childList : [id]))));
			}
			const parentOfNext = new Map(this.groupMap);
			parentOfNext.delete(groupId);
			for (const id of childList) { if (parentId) parentOfNext.set(id, parentId); else parentOfNext.delete(id); }
			const goneSet = this.groupMembershipWrite(documentNext, parentOfNext, { replaceById: new Map([[groupId, childList]]) });
			this.nodeDeleteWrite(documentNext, [groupId, ...[...goneSet].filter(id => id !== groupId)]);
		});
		if (!isChanged) return null;
		this.selectKeyListSet(childList.map(selectKeyOfNode));
		return childList;
	}

	// a thing taken out of its group, as one step: it goes into the group that one is in (or stands
	// alone); a group around what it holds left with nothing goes
	groupLeave(nodeId) {
		const groupId = this.groupOfGet(nodeId);
		if (this.isStructureFixed || !groupId) return false;
		const parentId = this.groupOfGet(groupId);
		// a group in a container: the thing joins what the container holds, where it lies
		const containerId = this.containerOfGet(groupId);
		return this.changeApply((documentNext) => {
			if (containerId) documentNext.setIn([...this.nodePathGet(containerId), 'contain', 'nodeIdList'], documentNext.createNode([...this.nodeGet(containerId).contain.nodeIdList, nodeId]));
			const parentOfNext = new Map(this.groupMap);
			if (parentId) parentOfNext.set(nodeId, parentId); else parentOfNext.delete(nodeId);
			// a group around it left with nothing goes (and leaves what held it: nodeDeleteWrite)
			this.nodeDeleteWrite(documentNext, [...this.groupMembershipWrite(documentNext, parentOfNext)]);
		});
	}

	// a group taken away with everything it holds, as one step (Delete on a group): the lines of what
	// goes keep a free end, as for any node taken away
	groupRemoveWith(groupId, positionGet, { boxGet } = {}) {
		if (this.isStructureFixed || !this.nodeIsGroup(groupId)) return false;
		const idList = [...this.groupDescendantIdListGet(groupId).filter(id => !this.nodeIsGroup(id)), ...this.groupDescendantIdListGet(groupId).filter(id => this.nodeIsGroup(id)).reverse(), groupId];
		return this.stepJoin(() => idList.reduce((isAny, id) => (this.nodeGet(id) ? this.nodeRemove(id, positionGet, { boxGet }) || isAny : isAny), false));
	}

	// whether a group's frame is drawn while it is read and while it is not selected (hidden by default)
	groupFrameSet(groupId, isShown) {
		if (this.isStructureFixed || !this.nodeIsGroup(groupId)) return false;
		if (Boolean(this.nodeGet(groupId).group?.isFrameShown) === Boolean(isShown)) return true;
		return this.changeApply((documentNext) => {
			const path = [...this.nodePathGet(groupId), 'group', 'isFrameShown'];
			if (isShown) documentNext.setIn(path, true);
			else if (documentNext.hasIn(path)) documentNext.deleteIn(path);
		});
	}

	// ---------- holding things: one tree (card-diagram-impl.md#holding-things) ----------
	// A node is held by one holding node at most: a container (its own space: what it holds lies in its
	// body, laid out by it) or a group (no space of its own: what it holds lies where the group lies).
	// They nest either way (a group stands in a container laying out freely). Things are put together
	// only side by side: things chosen go under a new holding node, or into one beside them, when they
	// are all held by the same one (or none: the canvas)

	// the holding node of a node, as written: a container or a group, null for none
	holdParentGet(nodeId) { return this.containerOfGet(nodeId) ?? this.groupOfGet(nodeId); }
	nodeIsHold(nodeId) { return this.nodeIsGroup(nodeId) || this.nodeIsContainer(nodeId); }
	// the holding nodes holding a node, the nearest first (containers and groups)
	holdAncestorIdListGet(nodeId) {
		const idList = [];
		for (let id = this.holdParentGet(nodeId); id && !idList.includes(id) && idList.length < 256; id = this.holdParentGet(id)) idList.push(id);
		return idList;
	}
	// what a holding node holds, in order
	holdChildIdListGet(nodeId) { const node = this.nodeGet(nodeId); return [...(node?.contain?.nodeIdList ?? node?.group?.nodeIdList ?? [])]; }
	// what lies directly on the canvas (held by nothing), in the order of the nodes
	get holdRootIdList() { return this.nodes.filter(node => node.pin === undefined && !this.holdParentGet(node.id)).map(node => node.id); }
	// the container whose body a node lies in (through the groups holding it), null: the canvas
	holdSpaceGet(nodeId) {
		const seen = new Set([nodeId]);
		for (let id = this.holdParentGet(nodeId); id && !seen.has(id); id = this.holdParentGet(id)) {
			seen.add(id);
			if (this.nodeIsContainer(id)) return id;
		}
		return null;
	}
	// everything under a holding node, at every depth
	holdDescendantIdSetGet(nodeId) {
		const idSet = new Set();
		const visit = (id) => { for (const child of this.holdChildIdListGet(id)) if (!idSet.has(child)) { idSet.add(child); visit(child); } };
		visit(nodeId);
		return idSet;
	}
	// the kinds a new holding node may be of: the group of the registry, and each container whose kind
	// says how one is made of things chosen (contract.holdNew: { data (laying out freely), label?,
	// idPrefix? }). -> [{ type, label, isGroup, data, idPrefix }]
	get holdKindList() {
		const list = [];
		for (const kind of Object.values(this.registry?.kindByType ?? {})) {
			if (kind.contract?.isGroup === true) list.push({ type: kind.type, label: kind.label ?? 'Group', isGroup: true, data: {}, idPrefix: 'group' });
			else if (typeof kind.contract?.containLayoutOf === 'function' && kind.contract.holdNew) list.push({ type: kind.type, label: kind.contract.holdNew.label ?? kind.label ?? 'Container', isGroup: false, data: { ...(kind.contract.holdNew.data ?? {}) }, idPrefix: kind.contract.holdNew.idPrefix ?? 'container' });
		}
		return list.sort((a, b) => Number(b.isGroup) - Number(a.isGroup));
	}
	// the things chosen, as they go: each once, without what a holding node among them holds (it goes
	// with it), in the order of the nodes
	holdChosenIdListGet(idList) {
		const givenSet = new Set((idList ?? []).filter(id => this.nodeGet(id)));
		const isUnderChosen = (id) => {
			const seen = new Set([id]);
			for (let parentId = this.holdParentGet(id); parentId && !seen.has(parentId); parentId = this.holdParentGet(parentId)) {
				if (givenSet.has(parentId)) return true;
				seen.add(parentId);
			}
			return false;
		};
		return this.nodes.map(node => node.id).filter(id => givenSet.has(id) && !isUnderChosen(id));
	}
	// the holding nodes beside the things chosen (held where they are held) that they may go into: groups
	// (isGroup) or containers. -> [id]
	holdSiblingIdListGet(idList, { isGroup }) {
		const chosen = this.holdChosenIdListGet(idList);
		if (!chosen.length) return [];
		const parentId = this.holdParentGet(chosen[0]);
		const siblingList = parentId ? this.holdChildIdListGet(parentId) : this.holdRootIdList;
		return siblingList.filter(id => !chosen.includes(id) && (isGroup ? this.nodeIsGroup(id) : this.nodeIsContainer(id)) && !this.holdReasonGet(chosen, { into: id }));
	}
	// why things chosen cannot be put under a new holding node of a type (type), or into one (into); ''
	// when they can. Only things side by side go together: all held by the same one, or by none
	holdReasonGet(idList, { type = null, into = null } = {}) {
		if (this.kind !== 'diagram' || this.isStructureFixed) return 'The structure of this diagram is given here.';
		const chosen = this.holdChosenIdListGet(idList);
		if (!chosen.length) return 'Select what to put together first.';
		const nodeList = chosen.map(id => this.nodeGet(id));
		if (nodeList.some(node => node.pin !== undefined)) return 'A node pinned to the viewport is on no canvas.';
		if (nodeList.some(node => node.isDerived)) return 'A node a feature makes is placed by it, and is not held.';
		const parentSet = new Set(chosen.map(id => this.holdParentGet(id) ?? ''));
		if (parentSet.size > 1) return 'They are not side by side: only things held where the others are (on the canvas, or in one group or container) are put together.';
		const parentId = [...parentSet][0];
		if (into !== null) {
			if (!this.nodeIsHold(into)) return 'It holds nothing.';
			if (chosen.includes(into)) return 'It cannot hold itself.';
			if ((this.holdParentGet(into) ?? '') !== parentId) return 'It is not beside them: things go into a group or a container standing where they are.';
			if (this.nodeIsContainer(into)) for (const id of chosen) { const reason = this.nodeContainReasonGet(into, id); if (reason) return reason; }
			return '';
		}
		const kindNew = this.holdKindList.find(kind => kind.type === type);
		if (!kindNew) return 'This diagram makes none of these.';
		if (kindNew.isGroup && parentId && this.nodeIsContainer(parentId) && !this.containIsFree(parentId)) return 'A group stands only in a container laying out freely (each where it is put): theirs arranges what it holds.';
		// the new one stands where they are: in a container, as that container's kind takes it
		if (parentId && this.nodeIsContainer(parentId)) {
			const container = this.nodeGet(parentId);
			const contract = this.registry?.kindByType[container?.renderer?.type]?.contract;
			const reason = typeof contract?.containReasonOf === 'function' ? contract.containReasonOf({ container, node: { id: '', renderer: { type }, data: { ...kindNew.data } }, isGroup: kindNew.isGroup, isContainer: !kindNew.isGroup }) : '';
			if (reason) return String(reason);
		}
		return '';
	}
	// the box of things as drawn (geometry.boxGet), their union; null when none is known
	holdBoxOf(idList, geometry) {
		const boxList = idList.map(id => geometry?.boxGet?.(id)).filter(Boolean);
		if (!boxList.length) return null;
		const x = Math.min(...boxList.map(box => box.x));
		const y = Math.min(...boxList.map(box => box.y));
		return { x, y, width: Math.max(...boxList.map(box => box.x + box.width)) - x, height: Math.max(...boxList.map(box => box.y + box.height)) - y };
	}
	// where things chosen lie in another space, as they lie to each other: each placed thing among them
	// (a group around what it holds places nothing of its own: what it holds, at every depth, is placed
	// in its stead), from where it is drawn (geometry.boxGet) less the corner of their box (from), plus
	// offset. -> Map id -> position
	//   isClamped   kept at 0 or more (a body); not on the canvas
	holdPositionMapOf(chosen, geometry, from, offset = { x: 0, y: 0 }, { isClamped = true } = {}) {
		const positionById = new Map();
		if (!from) return positionById;
		const clamp = value => (isClamped ? Math.max(0, value) : value);
		const visit = (id) => {
			const node = this.nodeGet(id);
			if (!node || positionById.has(id)) return;
			const isFitGroup = Boolean(node.group) && nodeSizeModeOf(node) === 'fit';
			const drawn = isFitGroup ? null : geometry.boxGet?.(id);
			if (drawn) positionById.set(id, { x: clamp(Math.round(drawn.x - from.x + offset.x)), y: clamp(Math.round(drawn.y - from.y + offset.y)) });
			if (node.group) for (const child of node.group.nodeIdList ?? []) visit(child);
		};
		for (const id of chosen) visit(id);
		return positionById;
	}
	// things chosen put under a new holding node of a type, as one step, the new one selected: a group
	// (each keeps its place) or a container drawn around them, laying them out where they are (its kind's
	// holdNew data). It stands where they were held (on the canvas, in their group or container), before
	// the first of them among the nodes, so it is drawn under them.
	//   geometry   { boxGet(id) -> { x, y, width, height } as drawn, placedGet(containerId) -> as placed }
	// -> its id, null when refused
	holdNew(idList, { type, name = '', geometry = {} } = {}) {
		const reason = this.holdReasonGet(idList, { type });
		if (reason) { this.message = reason; return null; }
		const kindNew = this.holdKindList.find(kind => kind.type === type);
		const chosen = this.holdChosenIdListGet(idList);
		const parentId = this.holdParentGet(chosen[0]);
		const parentIsContainer = Boolean(parentId) && this.nodeIsContainer(parentId);
		const newId = idNext(kindNew.idPrefix, this.nodes);
		let nodeNew;
		const positionByChosen = new Map();
		if (kindNew.isGroup) {
			nodeNew = { id: newId, renderer: { type }, data: name ? { name } : {}, group: { nodeIdList: chosen } };
		} else {
			const contract = this.registry.kindByType[type].contract;
			const layout = contract.containLayoutOf(kindNew.data);
			const insetInput = layout.inset ?? 0;
			const inset = typeof insetInput === 'number' ? { top: insetInput, right: insetInput, bottom: insetInput, left: insetInput } : { top: 0, right: 0, bottom: 0, left: 0, ...insetInput };
			const box = this.holdBoxOf(chosen, geometry) ?? { x: 0, y: 0, width: contract.sizeDefault?.width ?? 300, height: contract.sizeDefault?.height ?? 140 };
			const at = { x: Math.round(box.x - inset.left), y: Math.round(box.y - inset.top) };
			const size = { width: Math.max(contract.sizeMin?.width ?? 0, Math.round(box.width + inset.left + inset.right)), height: Math.max(contract.sizeMin?.height ?? 0, Math.round(box.height + inset.top + inset.bottom)) };
			// where it stands: on the canvas, in the body of the container its things lay in (laying out
			// freely), or where a container arranging them puts it
			const spaceId = this.holdSpaceGet(chosen[0]);
			const position = !spaceId ? at : this.containIsFree(spaceId) ? containFreePlaceOf(geometry.placedGet?.(spaceId), at, size.width) : null;
			// each where it was, in its body (what a group among them holds too)
			for (const [id, position] of this.holdPositionMapOf(chosen, geometry, box)) positionByChosen.set(id, position);
			nodeNew = { id: newId, renderer: { type }, data: { ...kindNew.data, ...(name ? { title: name } : {}) }, ...(position ? { position } : {}), size, contain: { nodeIdList: chosen }, handles: [] };
		}
		const isChanged = this.changeApply((documentNext) => {
			for (const [id, position] of positionByChosen) documentNext.setIn([...this.nodePathGet(id), 'position'], documentNext.createNode(position));
			if (parentIsContainer) {
				// it takes their place among what the container holds (at the first of them)
				const list = this.nodeGet(parentId).contain.nodeIdList;
				const at = Math.min(...chosen.map(id => list.indexOf(id)).filter(index => index >= 0));
				const listNext = list.filter(id => !chosen.includes(id));
				listNext.splice(Math.max(0, Math.min(listNext.length, at)), 0, newId);
				documentNext.setIn([...this.nodePathGet(parentId), 'contain', 'nodeIdList'], documentNext.createNode(listNext));
			}
			const parentOfNext = new Map(this.groupMap);
			for (const id of chosen) { if (kindNew.isGroup) parentOfNext.set(id, newId); else parentOfNext.delete(id); }
			if (parentId && !parentIsContainer) parentOfNext.set(newId, parentId);
			const goneSet = this.groupMembershipWrite(documentNext, parentOfNext, { groupNewIdSet: new Set([newId]) });
			this.nodeDeleteWrite(documentNext, [...goneSet]);
			const at = Math.max(0, this.nodeIndexIn(documentNext, chosen[0]));
			documentNext.get('nodes').items.splice(at, 0, documentNext.createNode(nodeNew));
		});
		if (!isChanged) return null;
		this.select(newId);
		return newId;
	}
	// things chosen put into a holding node beside them, as one step: a group holds them where they are;
	// a container laying out freely takes them as they lie to each other, under what it holds, one
	// arranging them takes them at its end. -> true when done
	holdPut(idList, into, { geometry = {} } = {}) {
		const reason = this.holdReasonGet(idList, { into });
		if (reason) { this.message = reason; return false; }
		const chosen = this.holdChosenIdListGet(idList);
		const parentId = this.holdParentGet(chosen[0]);
		const parentIsContainer = Boolean(parentId) && this.nodeIsContainer(parentId);
		const isIntoGroup = this.nodeIsGroup(into);
		const positionByChosen = new Map();
		// a container of a size given grows to show what goes into it (never shrinks)
		let sizeNext = null;
		if (!isIntoGroup && this.containIsFree(into)) {
			const box = this.holdBoxOf(chosen, geometry);
			const placed = geometry.placedGet?.(into);
			const gap = Number(placed?.gap) || 8;
			const top = this.holdChildIdListGet(into).length && placed ? Math.round(placed.contentHeight + gap) : 0;
			for (const [id, position] of this.holdPositionMapOf(chosen, geometry, box, { x: 0, y: top })) positionByChosen.set(id, position);
			const size = this.nodeGet(into)?.size;
			if (box && size && typeof size.width === 'number' && typeof size.height === 'number') {
				const insetInput = this.registry?.kindByType[this.nodeGet(into).renderer?.type]?.contract.containLayoutOf(this.nodeGet(into).data ?? {})?.inset ?? 0;
				const inset = typeof insetInput === 'number' ? { top: insetInput, right: insetInput, bottom: insetInput, left: insetInput } : { top: 0, right: 0, bottom: 0, left: 0, ...insetInput };
				const width = Math.max(size.width, Math.round(Math.max(placed?.innerWidth ?? 0, box.width) + inset.left + inset.right));
				const height = Math.max(size.height, Math.round(top + box.height + inset.top + inset.bottom));
				if (width !== size.width || height !== size.height) sizeNext = { ...size, width, height };
			}
		}
		return this.changeApply((documentNext) => {
			for (const id of chosen) {
				const path = [...this.nodePathGet(id), 'position'];
				if (!positionByChosen.has(id) && !isIntoGroup && !this.nodeGet(id).isPositionLocked && documentNext.hasIn(path)) documentNext.deleteIn(path);
			}
			for (const [id, position] of positionByChosen) documentNext.setIn([...this.nodePathGet(id), 'position'], documentNext.createNode(position));
			if (parentIsContainer) {
				documentNext.setIn([...this.nodePathGet(parentId), 'contain', 'nodeIdList'], documentNext.createNode(this.nodeGet(parentId).contain.nodeIdList.filter(id => !chosen.includes(id))));
			}
			if (!isIntoGroup) {
				const into_ = this.nodeGet(into);
				documentNext.setIn([...this.nodePathGet(into), 'contain'], documentNext.createNode({ ...(into_.contain ?? {}), nodeIdList: [...(into_.contain?.nodeIdList ?? []), ...chosen] }));
				if (sizeNext) documentNext.setIn([...this.nodePathGet(into), 'size'], documentNext.createNode(sizeNext));
			}
			const parentOfNext = new Map(this.groupMap);
			for (const id of chosen) { if (isIntoGroup) parentOfNext.set(id, into); else parentOfNext.delete(id); }
			this.nodeDeleteWrite(documentNext, [...this.groupMembershipWrite(documentNext, parentOfNext)]);
		});
	}

	// why things chosen cannot be moved under a holding node wherever it stands (into: its id; '' the
	// canvas, held by none), '' when they can. A move of the tree (a row dropped on another): holdPut is
	// the command of things side by side, this one moves them from wherever they are
	holdMoveReasonGet(idList, into = '') {
		if (this.kind !== 'diagram' || this.isStructureFixed) return 'The structure of this diagram is given here.';
		const chosen = this.holdChosenIdListGet(idList);
		if (!chosen.length) return 'Select what to move first.';
		const nodeList = chosen.map(id => this.nodeGet(id));
		if (nodeList.some(node => node.pin !== undefined)) return 'A node pinned to the viewport is on no canvas.';
		if (nodeList.some(node => node.isDerived)) return 'A node a feature makes is placed by it, and is not held.';
		if (!into) return '';
		if (!this.nodeIsHold(into)) return 'It holds nothing.';
		if (chosen.includes(into)) return 'It cannot hold itself.';
		for (let id = this.holdParentGet(into), count = 0; id && count < 256; id = this.holdParentGet(id), count++) if (chosen.includes(id)) return 'It lies inside what is moved.';
		if (this.nodeIsContainer(into)) for (const id of chosen) { const reason = this.nodeContainReasonGet(into, id); if (reason) return reason; }
		return '';
	}
	// things chosen moved under a holding node wherever they are, as one step (into '' : onto the canvas,
	// held by none). Onto the canvas each stands where it is drawn; into a container laying out freely they
	// stand as they lie to each other under what it holds (a size given grows), into one arranging them at
	// its end (beforeId: before that one of what it holds); into a group, what lies where the group lies
	// keeps its place, the rest stands under the group as they lie to each other. -> true when done
	holdMove(idList, into = '', { geometry = {}, beforeId = null } = {}) {
		const reason = this.holdMoveReasonGet(idList, into);
		if (reason) { this.message = reason; return false; }
		const chosen = this.holdChosenIdListGet(idList);
		const isIntoGroup = Boolean(into) && this.nodeIsGroup(into);
		const isIntoContainer = Boolean(into) && !isIntoGroup;
		const isThere = chosen.every(id => (this.holdParentGet(id) ?? '') === (into || ''));
		if (isThere && !(isIntoContainer && beforeId !== null)) return false;
		const positionById = new Map();
		let isPositionDropped = false;
		let sizeNext = null;
		const gapBelow = 16;
		if (!into) {
			// onto the canvas, where each is drawn (what a group among them holds too)
			if (!isThere) for (const [id, position] of this.holdPositionMapOf(chosen, geometry, { x: 0, y: 0 }, { x: 0, y: 0 }, { isClamped: false })) positionById.set(id, position);
		} else if (isIntoContainer) {
			const movingList = chosen.filter(id => this.holdParentGet(id) !== into);
			if (this.containIsFree(into) && movingList.length) {
				const box = this.holdBoxOf(movingList, geometry);
				const placed = geometry.placedGet?.(into);
				const gap = Number(placed?.gap) || 8;
				const heldList = this.holdChildIdListGet(into).filter(id => !chosen.includes(id));
				const top = heldList.length && placed ? Math.round(placed.contentHeight + gap) : 0;
				for (const [id, position] of this.holdPositionMapOf(movingList, geometry, box, { x: 0, y: top })) positionById.set(id, position);
				const size = this.nodeGet(into)?.size;
				if (box && size && typeof size.width === 'number' && typeof size.height === 'number') {
					const insetInput = this.registry?.kindByType[this.nodeGet(into).renderer?.type]?.contract.containLayoutOf(this.nodeGet(into).data ?? {})?.inset ?? 0;
					const inset = typeof insetInput === 'number' ? { top: insetInput, right: insetInput, bottom: insetInput, left: insetInput } : { top: 0, right: 0, bottom: 0, left: 0, ...insetInput };
					const width = Math.max(size.width, Math.round(Math.max(placed?.innerWidth ?? 0, box.width) + inset.left + inset.right));
					const height = Math.max(size.height, Math.round(top + box.height + inset.top + inset.bottom));
					if (width !== size.width || height !== size.height) sizeNext = { ...size, width, height };
				}
			} else if (!this.containIsFree(into)) isPositionDropped = true;
		} else {
			// into a group: the rest stands under it, in the space it lies in
			const spaceNew = this.holdSpaceGet(into);
			const movingList = chosen.filter(id => (this.holdSpaceGet(id) ?? null) !== (spaceNew ?? null));
			const groupBox = geometry.boxGet?.(into);
			const box = this.holdBoxOf(movingList, geometry);
			if (movingList.length && groupBox && box) {
				const corner = spaceNew ? containFreePlaceOf(geometry.placedGet?.(spaceNew), groupBox) : { x: groupBox.x, y: groupBox.y };
				if (corner) for (const [id, position] of this.holdPositionMapOf(movingList, geometry, box, { x: corner.x, y: corner.y + groupBox.height + gapBelow }, { isClamped: Boolean(spaceNew) })) positionById.set(id, position);
			}
		}
		return this.changeApply((documentNext) => {
			for (const [id, position] of positionById) documentNext.setIn([...this.nodePathGet(id), 'position'], documentNext.createNode(position));
			if (isPositionDropped) {
				for (const id of chosen) {
					const path = [...this.nodePathGet(id), 'position'];
					if (!this.nodeGet(id).isPositionLocked && documentNext.hasIn(path)) documentNext.deleteIn(path);
				}
			}
			// out of the containers holding them; into the one asked, before beforeId (else at its end)
			for (const node of this.nodes) {
				if (node.id === into || !node.contain?.nodeIdList?.some(id => chosen.includes(id))) continue;
				documentNext.setIn([...this.nodePathGet(node.id), 'contain', 'nodeIdList'], documentNext.createNode(node.contain.nodeIdList.filter(id => !chosen.includes(id))));
			}
			if (isIntoContainer) {
				const into_ = this.nodeGet(into);
				const rest = (into_.contain?.nodeIdList ?? []).filter(id => !chosen.includes(id));
				const at = beforeId !== null && rest.includes(beforeId) ? rest.indexOf(beforeId) : rest.length;
				rest.splice(at, 0, ...chosen);
				documentNext.setIn([...this.nodePathGet(into), 'contain'], documentNext.createNode({ ...(into_.contain ?? {}), nodeIdList: rest }));
				if (sizeNext) documentNext.setIn([...this.nodePathGet(into), 'size'], documentNext.createNode(sizeNext));
			}
			const parentOfNext = new Map(this.groupMap);
			for (const id of chosen) { if (isIntoGroup) parentOfNext.set(id, into); else parentOfNext.delete(id); }
			this.nodeDeleteWrite(documentNext, [...this.groupMembershipWrite(documentNext, parentOfNext)]);
		});
	}

	// a group as a diagram of its own (a scene made from it: card-diagram-flexible-switch.md#a-scene-from-a-group):
	// everything it holds as written (its groups too), and the lines between them; how many of its
	// lines run out of it. -> { nodeList, connectionList, lineOutCount }
	groupSubgraphGet(groupId) {
		const idSet = new Set(this.groupDescendantIdListGet(groupId));
		const nodeList = this.nodes.filter(node => idSet.has(node.id)).map(node => JSON.parse(JSON.stringify(node)));
		const isIn = endpoint => !endpointIsDangling(endpoint) && idSet.has(endpoint.nodeId);
		const connectionList = this.connections.filter(connection => isIn(connection.source) && isIn(connection.target)).map(connection => JSON.parse(JSON.stringify(connection)));
		const lineOutCount = this.connections.filter(connection => isIn(connection.source) !== isIn(connection.target)).length;
		return { nodeList, connectionList, lineOutCount };
	}

	// what taking a node away writes, inside a change (nodeRemove, and a feature removing a node of
	// its own: a member of a parametric group): its lines detached, the backgrounds around it told,
	// the node deleted. The backgrounds first: deleting the node shifts the places of those after it
	nodeRemoveWrite(documentNext, nodeId, { positionGet, boxGet } = {}) {
		const aroundList = this.nodeAroundListOf(nodeId);
		let estimate = null;
		const boxOf = (id) => {
			const drawn = boxGet?.(id);
			if (drawn && Number.isFinite(drawn.x) && Number.isFinite(drawn.width)) return drawn;
			if (!estimate) {
				const graph = diagramNormalize(this.value, this.registry, this.resolve);
				estimate = diagramPlacesGet(graph.nodes, graph.layout, {});
			}
			return { ...(estimate.positions.get(id) ?? { x: 0, y: 0 }), ...(estimate.sizeById.get(id) ?? { width: 200, height: 120 }) };
		};
		for (const { node, isAlone } of aroundList) {
			const path = this.nodePathGet(node.id);
			if (!isAlone) {
				documentNext.setIn([...path, 'around', 'nodeIdList'], documentNext.createNode(node.around.nodeIdList.filter(id => id !== nodeId)));
				continue;
			}
			// framing nothing any more: it stands where it is drawn, at its size, as a block of its own
			const box = boxOf(node.id);
			const sizeMin = this.registry?.kindByType[node.renderer?.type]?.contract.sizeMin ?? {};
			documentNext.deleteIn([...path, 'around']);
			documentNext.setIn([...path, 'position'], documentNext.createNode({ x: Math.round(box.x), y: Math.round(box.y) }));
			documentNext.setIn([...path, 'size'], documentNext.createNode({ width: Math.max(sizeMin.width ?? 1, Math.round(box.width)), height: Math.max(sizeMin.height ?? 1, Math.round(box.height)) }));
		}
		// a node held by a container leaves its list; a container taken away leaves what it held where it
		// is drawn, each a node of its own (nothing moves)
		const containerId = this.containerOfGet(nodeId);
		if (containerId) documentNext.setIn([...this.nodePathGet(containerId), 'contain', 'nodeIdList'], documentNext.createNode(this.nodeGet(containerId).contain.nodeIdList.filter(id => id !== nodeId)));
		for (const heldId of this.nodeGet(nodeId)?.contain?.nodeIdList ?? []) {
			if (!this.nodeGet(heldId)) continue;
			const box = boxOf(heldId);
			documentNext.setIn([...this.nodePathGet(heldId), 'position'], documentNext.createNode({ x: Math.round(box.x), y: Math.round(box.y) }));
		}
		// the group holding it lets it go (a group around what it holds left with nothing goes with it);
		// a group taken away alone leaves what it held in the group it was in (as Ungroup does)
		const groupMap = this.groupMap;
		if (groupMap.has(nodeId) || this.nodeGet(nodeId)?.group) {
			const parentOfNext = new Map(groupMap);
			const parentId = groupMap.get(nodeId);
			parentOfNext.delete(nodeId);
			const childList = this.nodeGet(nodeId)?.group?.nodeIdList ?? [];
			for (const id of childList) { if (parentId) parentOfNext.set(id, parentId); else parentOfNext.delete(id); }
			const goneSet = this.groupMembershipWrite(documentNext, parentOfNext, { replaceById: new Map([[nodeId, childList]]) });
			goneSet.delete(nodeId);
			this.nodeDeleteWrite(documentNext, [nodeId, ...goneSet], positionGet);
			return;
		}
		this.endpointsDetach(documentNext, endpoint => endpoint.nodeId === nodeId, positionGet);
		documentNext.deleteIn(this.nodePathGet(nodeId));
	}

	positionRememberSet(nodeId, isRemembered, position) {
		const node = this.nodeGet(nodeId);
		if (node?.isPositionLocked) return false;
		return this.changeApply(documentNext => {
			if (isRemembered && !position) throw new Error('The current node position is not available.');
			documentNext.setIn([...this.nodePathGet(nodeId), 'position'], isRemembered ? { x: Math.round(position.x), y: Math.round(position.y) } : 'auto');
		});
	}

	positionLockSet(nodeId, isLocked, position) {
		return this.changeApply(documentNext => {
			const path = this.nodePathGet(nodeId);
			if (isLocked) {
				if (!position) throw new Error('The current node position is not available.');
				documentNext.setIn([...path, 'position'], { x: Math.round(position.x), y: Math.round(position.y) });
			}
			documentNext.setIn([...path, 'isPositionLocked'], isLocked);
		});
	}

	// the footer of a card shown or not (data.footer); a footer a handle stands on is drawn anyway
	cardFooterSet(nodeId, isShown) {
		return this.changeApply(documentNext => {
			const path = [...this.nodePathGet(nodeId), 'data', 'footer'];
			if (isShown && !documentNext.hasIn(path)) documentNext.setIn(path, true);
			if (!isShown && documentNext.hasIn(path)) documentNext.deleteIn(path);
		});
	}

	nodeMove(nodeId, position) {
		const node = this.nodeGet(nodeId);
		if (!node || node.isPositionLocked || !node.position || node.position === 'auto') return false;
		return this.changeApply(documentNext => documentNext.setIn([...this.nodePathGet(nodeId), 'position'], { x: Math.round(position.x), y: Math.round(position.y) }));
	}

	// whether a node's place is written and may change (what a move writes): not auto, not locked
	nodeIsMovable(nodeId) {
		const node = this.nodeGet(nodeId);
		return Boolean(node) && !node.isPositionLocked && Boolean(node.position) && node.position !== 'auto';
	}

	// many nodes moved at once (dragged together, lined up), as one step: moveList [{ nodeId, position }].
	// A node locked in place, or drawn around others, is left as it is; one placed by the layout (auto)
	// too, unless isAutoWritten (lining up writes where it goes)
	nodeMoveList(moveList, { isAutoWritten = false } = {}) {
		const isMovable = (nodeId) => {
			const node = this.nodeGet(nodeId);
			return isAutoWritten ? Boolean(node) && !node.isPositionLocked && !node.around && node.pin === undefined : this.nodeIsMovable(nodeId);
		};
		const list = (moveList ?? []).filter(item => item?.position && isMovable(item.nodeId));
		if (!list.length) return false;
		return this.changeApply((documentNext) => {
			for (const { nodeId, position } of list) documentNext.setIn([...this.nodePathGet(nodeId), 'position'], { x: Math.round(position.x), y: Math.round(position.y) });
		});
	}

	// a node resized by its resize handles (DiagramResizeHandles.jsx): its new box, as one step.
	// axisList: what of the size is written (a node as high as its content keeps its height auto);
	// isMoved: the place is written only when it moved (a left or top edge), so a node placed by the
	// layout stays so; a node locked in place takes no move. A size below the minimum of the kind is
	// refused by the validation of the draft
	nodeResize(nodeId, { x, y, width, height, isMoved = true, axisList = ['width', 'height'] }) {
		const node = this.nodeGet(nodeId);
		if (!node) return false;
		if (isMoved && node.isPositionLocked) {
			this.message = `${nodeId} is locked in place: resize it from its right or bottom edge.`;
			return false;
		}
		return this.changeApply((documentNext) => {
			const path = this.nodePathGet(nodeId);
			if (isMoved) documentNext.setIn([...path, 'position'], documentNext.createNode({ x: Math.round(x), y: Math.round(y) }));
			for (const axis of axisList) documentNext.setIn([...path, 'size', axis], Math.round(axis === 'width' ? width : height));
		});
	}

	// the way a node takes its box (DiagramNodeResize.js: its size modes), as one step. boxNow: its
	// box as drawn, so a width set at the switch is the width it had (nothing moves)
	nodeSizeModeSet(nodeId, mode, boxNow) {
		const node = this.nodeGet(nodeId);
		if (!node) return false;
		const contract = this.registry?.kindByType[node.renderer?.type]?.contract;
		if (!nodeSizeModeIdListOf(contract).includes(mode)) {
			this.message = `A ${node.renderer?.type ?? 'node'} node does not take its box that way.`;
			return false;
		}
		const sizeOf = axis => (typeof node.size?.[axis] === 'number' ? node.size[axis] : contract.sizeDefault?.[axis] ?? 100);
		// a group: a box of its own is the box drawn, its place written too (so nothing moves); around
		// what it holds, neither (both follow what it holds)
		const isGroup = contract?.isGroup === true;
		const boxGiven = boxNow?.width ? boxNow : { width: sizeOf('width'), height: sizeOf('height') };
		const size = isGroup
			? (mode === 'fit' ? undefined : { width: Math.max(1, Math.round(boxGiven.width)), height: Math.max(1, Math.round(boxGiven.height)) })
			: nodeSizeOfMode(mode, boxNow ?? { width: sizeOf('width'), height: sizeOf('height') });
		return this.changeApply((documentNext) => {
			const path = this.nodePathGet(nodeId);
			if (size) documentNext.setIn([...path, 'size'], documentNext.createNode(size));
			else documentNext.deleteIn([...path, 'size']);
			if (isGroup && size) documentNext.setIn([...path, 'position'], documentNext.createNode({ x: Math.round(boxNow?.x ?? 0), y: Math.round(boxNow?.y ?? 0) }));
			else if (isGroup && documentNext.hasIn([...path, 'position'])) documentNext.deleteIn([...path, 'position']);
		});
	}

	// ---------- depth: what is drawn over what (card-diagram-impl.md#depth, DiagramDepth.js) ----------

	// the nodes and the lines of the draft in drawing order, bottom to top. Read by content: a word
	// typed changes nothing of it, so what reads it (the edit card) is told of nothing
	get depthOrderList() {
		if (this.kind !== 'diagram') return [];
		return diagramDepthOrderListGet({ nodes: this.nodes, connections: this.connections }, { isBackgroundOf: node => this.registry?.kindByType[node.renderer?.type]?.contract.isBackground === true });
	}

	// target: { nodeId } or { connectionId }
	depthItemGet(target) { return target?.connectionId !== undefined && target?.nodeId === undefined ? this.connectionGet(target.connectionId) : this.nodeGet(target?.nodeId); }
	depthGet(target) { const depth = this.depthItemGet(target)?.depth; return typeof depth === 'number' ? depth : 0; }

	depthPathGet(target) {
		if (target?.connectionId !== undefined && target?.nodeId === undefined) {
			const index = this.connections.findIndex(connection => connection.id === target.connectionId);
			if (index < 0) throw new Error('Unknown connection.');
			return ['connections', index, 'depth'];
		}
		return [...this.nodePathGet(target?.nodeId), 'depth'];
	}

	// a depth written into a document being changed: the key taken away for 0, what a thing has when it writes none
	depthWrite(documentNext, target, depth) {
		const path = this.depthPathGet(target);
		if (depth === 0) { if (documentNext.hasIn(path)) documentNext.deleteIn(path); } else documentNext.setIn(path, depth);
	}

	// why a thing takes no depth here; '' when it does
	depthRefuseReasonGet(target) {
		if (this.kind !== 'diagram') return 'A standalone card has no depth.';
		if (this.isStructureFixed) return 'What this diagram holds is given: nothing of it is put over or under.';
		const item = this.depthItemGet(target);
		if (!item) return 'Unknown node or line.';
		return item.pin !== undefined ? 'A node pinned to the viewport is not on the canvas: it has no depth.' : '';
	}

	// the depth of a node or a line: a higher one is drawn over a lower one. groupKey: a number being typed
	depthSet(target, depth, { groupKey = null } = {}) {
		const reason = this.depthRefuseReasonGet(target);
		if (reason || typeof depth !== 'number' || !Number.isFinite(depth)) { this.message = reason || 'A depth is a number.'; return false; }
		return this.changeApply(documentNext => this.depthWrite(documentNext, target, depth), { groupKey });
	}

	// why a move in depth has nothing to do, from the order alone; '' when it may have
	depthMoveReasonGet(target, how) {
		const reason = this.depthRefuseReasonGet(target);
		if (reason) return reason;
		const orderList = this.depthOrderList;
		const at = orderList.findIndex(item => item.key === depthKeyOfTarget(target));
		const isAtEnd = how === 'front' || how === 'forward' ? at === orderList.length - 1 : at === 0;
		return isAtEnd ? DEPTH_MOVE_NOTHING_REASON[how] : '';
	}

	// a node or a line moved in the drawing order, as one step: front (over everything), back (under
	// everything), forward (just over the nearest thing lying on it), backward (just under the
	// nearest under it). The depths written are those that give exactly that order, as few as possible
	// (diagramDepthMove). geometry: { rectOf(key) -> { x, y, width, height } | null }, the boxes as
	// drawn, keyed as DiagramDepth.js keys them: with it a step passes the nearest thing that
	// overlaps the target (a thing whose box is not known counts), without it the next thing at all
	depthMove(target, how, { geometry } = {}) {
		const reason = this.depthRefuseReasonGet(target);
		if (reason || !DEPTH_MOVE_LIST.includes(how)) { this.message = reason || `A move in depth is one of ${DEPTH_MOVE_LIST.join(', ')}.`; return false; }
		const key = depthKeyOfTarget(target);
		const orderList = this.depthOrderList;
		const rect = geometry?.rectOf?.(key);
		const overlapKeySet = rect ? new Set(orderList.filter((item) => {
			const rectOther = item.key === key ? null : geometry.rectOf(item.key);
			return item.key !== key && (!rectOther || depthRectIsOverlapping(rect, rectOther));
		}).map(item => item.key)) : undefined;
		const depthByKey = diagramDepthMove(orderList, key, how, { overlapKeySet });
		if (!depthByKey.size) { this.message = DEPTH_MOVE_NOTHING_REASON[how]; return false; }
		return this.changeApply((documentNext) => {
			for (const [keyChanged, depth] of depthByKey) this.depthWrite(documentNext, depthTargetOfKey(keyChanged), depth);
		});
	}

	// many things moved in depth together, as one step: their order among themselves kept. To the
	// front the one drawn lowest goes first (each next one over it), to the back the highest first; a
	// step forward starts from the highest, a step backward from the lowest, so none passes another of
	// them. targetList: [{ nodeId } | { connectionId }]. -> whether any moved
	depthMoveMany(targetList, how, { geometry } = {}) {
		const orderList = this.depthOrderList;
		const indexOf = target => orderList.findIndex(item => item.key === depthKeyOfTarget(target));
		const list = (targetList ?? []).filter(target => !this.depthRefuseReasonGet(target)).sort((a, b) => indexOf(a) - indexOf(b));
		if (how === 'back' || how === 'forward') list.reverse();
		if (!list.length) return false;
		let isChanged = false;
		this.stepJoin(() => { for (const target of list) if (this.depthMove(target, how, { geometry })) isChanged = true; });
		if (isChanged) this.message = '';
		return isChanged;
	}

	// ---------- connections ----------

	// option.label: the words of its label (a label with no words: '')
	connectionCreate(source, target, { label } = {}) {
		if (this.kind !== 'diagram') return null;
		const id = idNext('connection', this.connections);
		const connection = { id, source, target, ...(typeof label === 'string' ? { label: { text: label } } : {}) };
		const isChanged = this.changeApply(documentNext => {
			for (const role of ['source', 'target']) {
				const reason = this.endpointAttachReasonGet(id, role, connection[role]);
				if (reason) throw new Error(reason);
			}
			if (!documentNext.has('connections')) documentNext.set('connections', documentNext.createNode([]));
			documentNext.addIn(['connections'], documentNext.createNode(connection));
		});
		return isChanged ? id : null;
	}

	// a connection with two free ends, from the create panel
	connectionCreateDangling(position) {
		const x = Math.round(position.x);
		const y = Math.round(position.y);
		const id = this.connectionCreate({ position: { x, y } }, { position: { x: x + 160, y } });
		if (id) this.selectConnection(id);
		return id;
	}

	// a line let go on the empty canvas joined to a node made there for it (DiagramConnectCreate.js,
	// card-diagram-impl.md#a-line-let-go-where-nothing-takes-it): the node moved so that its handle taking
	// the line stands where the line was let go (a node whose place is written and free), then the line
	// drawn from the handle it left. answer: { nodeId, handleId?, label? } (a handle named, else the one
	// connectHandlePick finds). Called in the step that made the node (stepJoin), an undo takes both.
	// -> the id of the line, or null (said in message: the node takes no such line, the line is refused)
	connectJoin(connect, { nodeId, handleId, label } = {}) {
		const node = this.nodeGet(nodeId);
		if (!connect || !node) return null;
		const pick = handleId ? (() => {
			const handle = handleListOf(node).find(item => String(item.id) === String(handleId));
			const role = handle ? (connect.roleList ?? []).find(one => handleRoleAccepts(handle, one)) : null;
			return role ? { handleId: String(handleId), role } : null;
		})() : connectHandlePick(node, connect);
		if (!pick) { this.message = `${nodeWordsOf(node)} has no handle that takes this line.`; return null; }
		if (this.nodeIsMovable(nodeId) && !this.containerOfGet(nodeId)) {
			const contract = this.registry?.kindByType[node.renderer?.type]?.contract ?? null;
			const place = connectPlaceOf(node, pick.handleId, connect.position, contract);
			if (place.x !== node.position.x || place.y !== node.position.y) this.nodeMove(nodeId, place);
		}
		const end = { nodeId, handleId: pick.handleId };
		const [source, target] = pick.role === 'target' ? [connect.from, end] : [end, connect.from];
		return this.connectionCreate(source, target, { label });
	}

	// one end of a connection: attached to a handle { nodeId, handleId }, or
	// dangling { position }
	connectionEndpointSet(connectionId, role, endpoint) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		const reason = this.endpointAttachReasonGet(connectionId, role, endpoint);
		if (reason) { this.message = reason; return false; }
		const value = endpointIsDangling(endpoint) ? { position: { x: Math.round(endpoint.position.x), y: Math.round(endpoint.position.y) } } : { nodeId: endpoint.nodeId, handleId: endpoint.handleId };
		return this.changeApply(documentNext => documentNext.setIn(['connections', index, role], documentNext.createNode(value)));
	}

	// ---------- the label of a line (card-diagram-impl.md#the-label-of-a-line) ----------
	// A line has a label or has none, and a label may have no words: two states, kept apart. A label is
	// added empty (its words typed in place after), its words changed by connectionSet(..., 'label', text)
	// (emptied, it stays), and taken away whole, its place along the line with it
	connectionLabelIsPresent(connectionId) { return this.connectionGet(connectionId)?.label != null; }
	connectionLabelAdd(connectionId) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		if (this.connections[index].label != null) return true;
		return this.changeApply(documentNext => documentNext.setIn(['connections', index, 'label'], documentNext.createNode({ text: '' })));
	}
	connectionLabelRemove(connectionId) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		if (this.connections[index].label == null) return true;
		return this.changeApply(documentNext => documentNext.deleteIn(['connections', index, 'label']));
	}

	// where its label stands along the line: free (no isPositionSet: where it was written or last placed,
	// an arranger may place it again) or set by the author (isPositionSet, a part of the line's length
	// from 0 at its start to 1 at its end), which no arranger changes (diagramArrangeRun). Setting writes
	// the part and drops a distance a band gave it; freeing keeps where it stands. groupKey: typed in steps
	connectionLabelPositionIsSet(connectionId) { return this.connectionGet(connectionId)?.label?.isPositionSet === true; }
	connectionLabelPositionSet(connectionId, position, { groupKey = null } = {}) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		const label = this.connections[index].label;
		if (label == null) { this.message = 'The line has no label: add one first.'; return false; }
		const value = Number(position);
		if (!Number.isFinite(value)) { this.message = 'The position is a number from 0 to 1.'; return false; }
		const part = Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
		if (label.isPositionSet === true && label.position === part && label.distance === undefined) return true;
		return this.changeApply(documentNext => {
			const path = ['connections', index, 'label'];
			documentNext.setIn([...path, 'position'], part);
			documentNext.setIn([...path, 'isPositionSet'], true);
			if (documentNext.hasIn([...path, 'distance'])) documentNext.deleteIn([...path, 'distance']);
		}, { groupKey });
	}
	connectionLabelPositionFree(connectionId) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		if (this.connections[index].label?.isPositionSet !== true) return true;
		return this.changeApply(documentNext => documentNext.deleteIn(['connections', index, 'label', 'isPositionSet']));
	}

	// how the words of the label are turned (label.orientation): level, written as nothing (as every
	// label was before it could be turned), along the line where they stand when they fit there, or
	// along it always (alongForce)
	connectionLabelOrientationGet(connectionId) { const orientation = this.connectionGet(connectionId)?.label?.orientation; return LABEL_ORIENTATION_LIST.includes(orientation) ? orientation : 'horizontal'; }
	connectionLabelOrientationSet(connectionId, orientation) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		if (this.connections[index].label == null) { this.message = 'The line has no label: add one first.'; return false; }
		if (!LABEL_ORIENTATION_LIST.includes(orientation)) { this.message = `The words of a label are ${LABEL_ORIENTATION_LIST.slice(0, -1).join(', ')} or ${LABEL_ORIENTATION_LIST.at(-1)}.`; return false; }
		if (this.connectionLabelOrientationGet(connectionId) === orientation) return true;
		return this.changeApply(documentNext => {
			const path = ['connections', index, 'label', 'orientation'];
			if (orientation !== 'horizontal') documentNext.setIn(path, orientation);
			else documentNext.deleteIn(path);
		});
	}

	// the presentation of a connection: label, lineType, stroke, strokeWidth,
	// strokeDash (a preset name), markerStart, markerEnd, isAnimated. the
	// typed and dragged values (the label, the color picker, the width) are
	// grouped in the history; a picked one is a step of its own
	// option.groupKey: the drag of a color picker (a color picked from a swatch is a step of its own)
	connectionSet(connectionId, field, value, option = {}) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0) return false;
		const groupKey = ['label', 'strokeWidth'].includes(field) ? `connection:${connectionId}/${field}` : option.groupKey ?? null;
		// a label typed: the line draws it after a pause in the typing (rawShown)
		const isShownLater = field === 'label';
		return this.changeApply(documentNext => {
			const path = ['connections', index];
			switch (field) {
				case 'label': documentNext.setIn([...path, 'label', 'text'], String(value ?? '')); break;
				case 'lineType': {
					if (!lineTypeList.includes(value)) throw new Error('Unknown line type.');
					// a route belongs to its family of line types: anchors are not
					// carried over to another family (an undo brings them back)
					const family = routeTypeFamilyGet(value);
					const isRouteKept = value === this.connectionLineTypeGet(this.connections[index]) || (family !== '' && family === routeTypeFamilyGet(this.connectionLineTypeGet(this.connections[index])));
					documentNext.setIn([...path, 'renderer'], documentNext.createNode({ type: value }));
					if (!isRouteKept) documentNext.deleteIn([...path, 'route']);
					break;
				}
				case 'stroke': documentNext.setIn([...path, 'style', 'stroke'], String(value)); break;
				case 'strokeWidth': {
					const width = Number(value);
					if (!Number.isFinite(width) || width <= 0) throw new Error('The width must be a positive number.');
					documentNext.setIn([...path, 'style', 'strokeWidth'], width);
					break;
				}
				case 'strokeDash': {
					const preset = strokeDashList.find(item => item.id === value);
					if (!preset) throw new Error('Unknown dash preset.');
					if (preset.value) documentNext.setIn([...path, 'style', 'strokeDasharray'], preset.value);
					else if (documentNext.hasIn([...path, 'style', 'strokeDasharray'])) documentNext.deleteIn([...path, 'style', 'strokeDasharray']);
					break;
				}
				case 'markerStart':
				case 'markerEnd':
					if (!markerTypeList.includes(value)) throw new Error('Unknown marker.');
					documentNext.setIn([...path, field], value);
					break;
				case 'isAnimated': documentNext.setIn([...path, 'isAnimated'], Boolean(value)); break;
				default: throw new Error(`Unknown connection field "${field}".`);
			}
		}, { groupKey, isShownLater });
	}

	// a value in the data of a line (connection.data.{key}): what a host keeps on a line beside how it is
	// drawn (db-migration-tool: the rule of a column a line of a check action stands for). value
	// undefined takes it away. One step, or one group while it is typed (groupKey). A draft whose
	// structure is given takes it too: its lines are its own (card-diagram-impl.md#a-draft-whose-structure-is-given)
	connectionDataSet(connectionId, key, value, { groupKey = null } = {}) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		if (index < 0 || !key) return false;
		return this.changeApply(documentNext => {
			const path = ['connections', index, 'data', key];
			if (value === undefined) { if (documentNext.hasIn(path)) documentNext.deleteIn(path); } else documentNext.setIn(path, documentNext.createNode(value));
		}, { groupKey });
	}

	connectionRemove(connectionId) {
		const isChanged = this.changeApply(documentNext => {
			const index = this.connections.findIndex(connection => connection.id === connectionId);
			if (index < 0) throw new Error('Unknown connection.');
			documentNext.deleteIn(['connections', index]);
		});
		if (isChanged) {
			const nodeId = this.display?.nodeId;
			if (nodeId) this.pathSet([{ kind: 'node', id: nodeId }, { kind: 'lines' }]);
			else this.selectionClear();
		}
		return isChanged;
	}

	// ---------- the route of a line (card-diagram-connection-line.md) ----------

	// the line type a connection is drawn with: its own, the default of the diagram,
	// or the default of the framework. '' for a line drawn by a component
	connectionLineTypeGet(connection) {
		const renderer = connection?.renderer ?? this.value.defaults?.connection?.renderer ?? { type: 'smoothstep' };
		return renderer.component ? '' : renderer.type;
	}

	// why this line takes no route, '' when it does
	connectionRouteReasonGet(connection) {
		if (!connection) return 'Unknown connection.';
		const type = this.connectionLineTypeGet(connection);
		if (routeTypeHasAnchors(type)) return '';
		return type ? `A ${type} line has no anchors: switch the line type to right-angled or curve.` : 'A line drawn by a component has no anchors.';
	}

	// the route of a line as the draft holds it, normalized; null when it has none
	connectionRouteGet(connectionId) {
		const connection = this.connectionGet(connectionId);
		if (this.connectionRouteReasonGet(connection)) return null;
		return routeNormalize(connection.route, this.connectionLineTypeGet(connection));
	}

	// the anchors of a connection of the draft; none when it has no route (or one that
	// does not read: the validation of the draft says so)
	connectionRouteAnchorListGet(connection) {
		if (this.connectionRouteReasonGet(connection)) return [];
		try {
			return routeNormalize(connection.route, this.connectionLineTypeGet(connection))?.anchorList ?? [];
		} catch {
			return [];
		}
	}

	// one change of the route of a line, as one step of the history. build gets the
	// line type and the route, and answers the route; a refusal says why, here
	connectionRouteChange(connectionId, build, { groupKey = null } = {}) {
		const index = this.connections.findIndex(connection => connection.id === connectionId);
		const connection = this.connections[index];
		const reason = this.connectionRouteReasonGet(connection);
		if (reason) { this.message = reason; return false; }
		return this.changeApply(documentNext => {
			const type = this.connectionLineTypeGet(connection);
			const route = routeCompact(routeNormalize(build(type, routeNormalize(connection.route, type)), type, `${connectionId}.route`));
			const path = ['connections', index, 'route'];
			if (route) documentNext.setIn(path, documentNext.createNode(route));
			else if (documentNext.hasIn(path)) documentNext.deleteIn(path);
		}, { groupKey });
	}

	// an arranger applied to the draft, as one step of the history: an undo puts every card
	// and every anchor back (card-diagram-arrange.md). answers its report, or null
	arrangeApply(arranger, { geometry, ...options } = {}) {
		let changes;
		try {
			changes = diagramArrangeRun(this.value, arranger, { registry: this.registry, geometry, ...options });
		} catch (error) {
			this.message = error.message;
			return null;
		}
		const isChanged = this.changeApply(documentNext => {
			for (const [nodeId, position] of Object.entries(changes.positionById)) documentNext.setIn([...this.nodePathGet(nodeId), 'position'], documentNext.createNode({ x: Math.round(position.x), y: Math.round(position.y) }));
			for (const { nodeId, handleId, side, offset } of changes.handleSideList) {
				const index = this.nodeGet(nodeId).handles.findIndex(handle => handle.id === handleId);
				documentNext.setIn([...this.nodePathGet(nodeId), 'handles', index, 'anchor', 'side'], side);
				if (offset !== undefined) documentNext.setIn([...this.nodePathGet(nodeId), 'handles', index, 'anchor', 'offset'], offset);
			}
			for (const [connectionId, route] of Object.entries(changes.routeById)) {
				const path = ['connections', this.connections.findIndex(connection => connection.id === connectionId), 'route'];
				if (route) documentNext.setIn(path, documentNext.createNode(route));
				else if (documentNext.hasIn(path)) documentNext.deleteIn(path);
			}
			for (const [connectionId, position] of Object.entries(changes.labelPositionById)) {
				const labelPath = ['connections', this.connections.findIndex(connection => connection.id === connectionId), 'label'];
				documentNext.setIn([...labelPath, 'position'], position);
				if (documentNext.hasIn([...labelPath, 'distance'])) documentNext.deleteIn([...labelPath, 'distance']);
			}
			for (const [connectionId, distance] of Object.entries(changes.labelDistanceById)) {
				documentNext.setIn(['connections', this.connections.findIndex(connection => connection.id === connectionId), 'label', 'distance'], distance);
			}
		});
		return isChanged ? changes.reportList : null;
	}

	// the path of a line: where the author is on it when they are, else the line by itself
	linePathGet(connectionId) {
		if (this.display?.connectionId !== connectionId) return [{ kind: 'connection', id: connectionId }];
		const index = this.path.findIndex(segment => segment.kind === 'anchors');
		return index < 0 ? this.path : this.path.slice(0, index);
	}

	anchorSelect(connectionId, anchorId) {
		this.pathSet([...this.linePathGet(connectionId), { kind: 'anchors' }, { kind: 'anchor', id: anchorId }]);
		this.message = '';
	}

	// a new anchor: where the line passes nearest to a point ({ point, ends }: the curve
	// is split there, so it keeps its shape), or at a place given as the data keeps it
	// ({ along, x, y, index?, id?, handleIn?, handleOut?, isCoupled? }). focused; returns its id
	connectionAnchorAdd(connectionId, input) {
		let anchorId = null;
		const isChanged = this.connectionRouteChange(connectionId, (type, route) => {
			if (input.point) {
				if (!input.ends) throw new Error('A point on the canvas needs where the ends of the line are.');
				const inserted = routeAnchorInsertAt(type, route, input.ends, input.point);
				anchorId = inserted.anchorId;
				return inserted.route;
			}
			const { index, ...anchor } = input;
			anchorId = anchor.id ?? routeAnchorIdNext(route);
			const anchorList = [...(route?.anchorList ?? [])];
			anchorList.splice(index ?? anchorList.length, 0, { ...anchor, id: anchorId });
			return { ...route, anchorList };
		});
		if (!isChanged) return null;
		this.anchorSelect(connectionId, anchorId);
		return anchorId;
	}

	// the place of an anchor: a point of the canvas ({ point, ends, along? }), or as the
	// data keeps it ({ along?, x?, y? }). along alone changes which end it follows and
	// keeps it where it is when the ends are known
	connectionAnchorMove(connectionId, anchorId, input, { groupKey = null } = {}) {
		return this.connectionRouteChange(connectionId, (_type, route) => routeAnchorMove(route, anchorId, input.point ? routeAnchorPlaceOf(input.point, input.ends, input.along) : input), { groupKey });
	}

	// the anchor goes; the neighbours keep their handles. the path goes back to the line
	connectionAnchorRemove(connectionId, anchorId) {
		const linePath = this.linePathGet(connectionId);
		const isChanged = this.connectionRouteChange(connectionId, (_type, route) => routeAnchorRemove(route, anchorId));
		if (isChanged && this.display?.connectionId === connectionId) this.pathSet(linePath);
		return isChanged;
	}

	// side: in | out. value: a direction, or null for auto (right-angled); a vector { x, y },
	// or null for none (curve). options.isDecouple: this handle moves alone from now on
	connectionAnchorHandleSet(connectionId, anchorId, side, value, { isDecouple = false, groupKey = null } = {}) {
		return this.connectionRouteChange(connectionId, (type, route) => routeAnchorHandleSet(type, route, anchorId, side, value, { isDecouple }), { groupKey });
	}

	connectionAnchorCoupleSet(connectionId, anchorId, isCoupled) {
		return this.connectionRouteChange(connectionId, (type, route) => routeAnchorCoupleSet(type, route, anchorId, isCoupled));
	}

	connectionAnchorHandlesPull(connectionId, anchorId, ends) {
		return this.connectionRouteChange(connectionId, (type, route) => routeAnchorHandlesPull(type, route, ends, anchorId));
	}

	// the one-sided handle of an end (role: source | target); null: none, the line
	// leaves and arrives perpendicular to the border of the card
	connectionEndHandleSet(connectionId, role, value, { groupKey = null } = {}) {
		return this.connectionRouteChange(connectionId, (type, route) => routeEndHandleSet(type, route, role, value), { groupKey });
	}

	// the whole route at once (what an agent computed, a dragged route dropped);
	// null: back to the route the line type draws by itself
	connectionRouteSet(connectionId, route) {
		return this.connectionRouteChange(connectionId, () => route);
	}

	routeDraftSet(connectionId, route) { this.routeDraft = { connectionId, route }; }
	routeDraftClear() { this.routeDraft = null; }
	// what was dragged, written as one step
	routeDraftCommit() {
		const draft = this.routeDraft;
		this.routeDraft = null;
		return draft ? this.connectionRouteSet(draft.connectionId, draft.route) : false;
	}

	// the dash preset a connection's style amounts to
	strokeDashGet(connection) {
		const value = String(connection?.style?.strokeDasharray ?? '');
		return (strokeDashList.find(item => item.value === value) ?? (value ? { id: 'dashed' } : strokeDashList[0])).id;
	}
}

function idNext(prefix, items) {
	let index = 1;
	while (items.some(item => item.id === `${prefix}-${index}`)) index += 1;
	return `${prefix}-${index}`;
}
