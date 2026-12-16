import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { BringToFront, ChevronDown, ChevronUp, FolderInput, Group, Lock, LockOpen, LogOut, PanelBottom, Plug, Plus, Rows3, SendToBack, TagIcon, Trash2, Undo2, Ungroup, Waypoints } from '../../../../main/frontend/UICommon.js';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { compDefinitionNormalize, compIdBuiltinByName, compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import { compMetaGet } from '../../../../main/comp-doc/registry/comp-expose.js';
import { compDefinitionGet } from '../../../../main/comp-doc/registry/comp-definition.js';
import { EditActions } from '../../../../main/comp-doc/edit/EditActions.jsx';
import { EditFloatingPanel } from '../../../../main/comp-doc/edit/EditFloatingPanel.jsx';
import { DiagramEditStore } from './DiagramEditStore.js';
import { DiagramEditCard } from './DiagramEditCard.jsx';
import { ActionMenu, ValueMenu } from './DiagramValueControls.jsx';
import { diagramCanvasListGet } from './DiagramCanvasRegistry.js';
import { DiagramPanelStore } from './DiagramPanelStore.js';
import { DiagramPanel, panelCardHeadActionListGet } from './DiagramPanel.jsx';
import { cardModelBuild, diagramCardModelBuild } from './DiagramEditCardModel.js';
import { cardAssetSaveApply, diagramAssetHomeOfPage, diagramCardAssetWorkIs } from './CardCompAssetHome.js';
import { containFooterFieldKey } from './DiagramContainFooter.js';
import { CONTAIN_DIRECTION_FREE, containFreePlaceOf, containIndexAt, endpointIsDangling, pointNodeIdBuild } from './DiagramERData.js';
import { diagramRemovalManyOf, diagramRemovalOf, diagramRemovalOfKey } from './DiagramRemove.js';
import { ALIGN_LABEL, ALIGN_LIST, DISTRIBUTE_LABEL, DISTRIBUTE_LIST, alignPlanOf, arrangeReasonGet, distributePlanOf, selectBoxIsAllowed, selectCountReasonGet, selectKeyListManyOf, selectKeyOfConnection, selectKeyOfNode, selectTargetOfKey } from './DiagramSelect.js';
import { createActionListForTarget, createActionListMadeFor } from './DiagramCreateTarget.js';
import { nodeTakeDataGet, nodeTakeTargetGet } from './DiagramNodeTake.js';
import { DiagramRemoveConfirm } from './DiagramRemoveConfirm.jsx';
import { DEPTH_MOVE_DESCRIPTION, DEPTH_MOVE_KEY, DEPTH_MOVE_LABEL, DEPTH_MOVE_LIST, depthTargetOfKey } from './DiagramDepth.js';
import { connectAnswerOf, connectEntryListOf, connectOf } from './DiagramConnectCreate.js';
import { groupNameOf } from './GroupCard.jsx';
import { cardCompEntryListBuild } from './CardCompEntry.js';
import { canvasPlaceIsEmpty, cardCompFileTakeApply, transferFileListGet, transferHasFiles } from './CardCompFileTake.js';
import './DiagramVisualEdit.css';

const saveTargetLabels = { asset: 'Asset item', inline: 'Inline YAML' };
const endpointOf = (nodeId, handleId) => ({ nodeId, handleId: handleId ?? null });
// a key pressed in a text being typed (a cell, a field of the edit card, the
// search of the create panel) belongs to the field
const isInTextField = target => Boolean(target?.isContentEditable) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);
const isPointNode = nodeId => String(nodeId).startsWith('~');
const DEPTH_MOVE_ICON = { front: BringToFront, forward: ChevronUp, backward: ChevronDown, back: SendToBack };
// the handle a dragged line was dropped on: the end of the React Flow
// connection that is not the handle the drag started from
const dropOf = (connection, from) => connection.source === from.nodeId && (connection.sourceHandle ?? null) === (from.handleId ?? null)
	? endpointOf(connection.target, connection.targetHandle)
	: endpointOf(connection.source, connection.sourceHandle);

// The visual edit mode of a card diagram and of a standalone card
// (card-diagram-impl.md#card-editing): the same renderer as the read view, given an
// `editor` that the cards, the handles and the canvas report to. The draft,
// its history and the path of the edit card live in DiagramEditStore; this
// component owns what belongs to the view: where the edit card stands
// (beside the principal of the path, anchorRectGet), the canvas api
// (positions of handles and nodes, the camera), the drag interactions of
// the canvas (connect, detach, reconnect, create), which it turns into
// store commands, and the keys of the editor (Escape, Ctrl/⌘ + Enter, undo
// and redo, Ctrl/⌘ + ] and [ for what is selected to go over or under what
// lies on it: card-diagram-impl.md#depth), handled here first so no keyboard
// map takes them from an open editor. The engine's own actions for a thing
// right-clicked (its place in depth) are listed here too, before the features'.
//
// What a host may say in config beside the edit session (a scene edited in place gives all of
// them: card-diagram-flexible-switch.md#a-scene-edited-in-place):
//   editScope     what of the draft may change (DiagramEditStore.js: scope); absent, everything
//   editLabel     the word of the bar, in the place of Diagram
//   editSelect    { nodeId, rowId?, fieldId?, propId?, connectionId?, isCell? }: what is focused
//                 when the editor opens (the thing clicked to start it); isCell: its value typed
//   onEditRest(report)   the author stepped out of everything: nothing is focused any more
//   createSourceList, createActionList, createRequest   of the panel of a double-click; an entry of
//                 createActionList naming a kind of target (targetKindList) is offered on a
//                 right-click of such a thing too, narrowed by its targetIs (DiagramCreateTarget.js)
//   createWordsGet(target, editor)   { heading?, placeholder? }: the words of the panel of a right-click on
//                 that target, in the host's language (else the editor's: Actions, What to do with it)
//   lineCardGet(connection, editor)   the edit card of a line, drawn by the host: { title, kindLabel?,
//                 width?, render() } or null (a draft whose structure is given: card-diagram-impl.md#the-card-of-a-line-drawn-by-the-host)
//   nodeCardGet(node, editor)   the same for a node of such a draft: its card drawn by the host, or
//                 null (the values its data declares)
//   connectEmpty({ from, position, connectionId?, role? }, editor)   a line let go where no handle
//                 takes it: true when the host took it (opened a search of what to join it to); else
//                 a new line opens the create panel there, offering what can take it (the sources'
//                 connectSearch beside the kinds: DiagramConnectCreate.js), and a line moved keeps a
//                 free end (card-diagram-impl.md#a-line-let-go-where-nothing-takes-it)
//   featureList   ids of features of the registry offered here, beside those the viewport of the
//                 draft names (viewport.featureList)
//   selectPolicy  what may be selected, how many at once, by which gesture, over what the diagram
//                 says (its select): the grammar of select (DiagramSelect.js, card-diagram-impl.md#selecting)
//   panel         the panel under the canvas (DiagramPanelStore), kept by a host that opens several
//                 diagrams one after another and draws it itself (a block of scenes); absent, the
//                 editor keeps one of its own and draws it (card-diagram-impl.md#the-panel)
//
// The features of the registry (node-registry.js: feature) join the editor of a diagram through a
// **session** each (feature.editCreate), which the editor asks before it does what it does by
// default. Everything is optional, and the editor knows no feature by name:
//   id, isOn                      the feature's id; whether this viewport offers it (read each render)
//   nodeDrop(node, position, editor)        a node dropped: true when the session took it
//   paneClick(position, editor)             a click on the empty canvas: true when taken
//   paneDragIsOwn()                         a drag on the empty canvas is the session's (a tool armed):
//                                           no box of selection starts (DiagramBoxSelect.jsx)
//   keyDown(event, editor)                  a key of the editor: true when taken
//   focusClear(), isFocused                 a focus of its own (what is not a node or a line)
//   nodeIsPlaced(nodeId)                    it places that node: the node's own position is not offered
//   nodeResize(nodeId, rect, editor)        a node resized by its resize handles (DiagramResizeHandles.jsx:
//                                           rect { x, y, width, height, isMoved, axisList }): true
//                                           when the session wrote it (a size and a place of its own)
//   createActionListGet(target, editor)     actions of the create panel, for the empty canvas or for
//                                           a thing right-clicked: { kind: canvas | node | line,
//                                           position, nodeId?, connectionId? }
//   createTextGet(target, editor)           { label, take(text, position) }: what words typed in the
//                                           create panel of the empty canvas make (a text), offered
//                                           first (DiagramCreatePanel.jsx: textTake); the first session's
//   cardSectionListGet(target, editor)      sections added to the edit card of a node or a line:
//                                           { kind: node, nodeId } | { kind: line, connectionId }
//   cardModelGet(display, editor)           the whole edit card of what the path focuses, while that
//                                           thing is in a mode of the session's own (a model of
//                                           DiagramEditCardModel.js whose segments and items say open());
//                                           nothing: the card of the editor
//   cardTabListGet(display, editor)         tabs of the session's own modes in the card of a node, beside
//                                           those of the path: [{ id, label, isActive, open(), isDisabled?,
//                                           disabledReason? }] (card-diagram-impl.md#object-first-then-its-mode)
//   modeLeave()                             leave a mode of its own: another tab of the card was chosen
//   removalGet(removal, editor, options)    what Delete takes away (DiagramRemove.js): removal is what
//                                           the path selects (or null); answer another removal (a focus
//                                           of the session, a node it places), null for nothing, or
//                                           undefined when it is not the session's
//   nodeResizeAxisListGet(nodeId, axisList) the axes the resize handles of a node change, less what
//                                           the session decides itself (DiagramRender.jsx)
//   cardGet(editor)                         { model, anchorRectGet, close }: the edit card of its focus
//   cardHeadActionListGet(editor)           buttons of the head of the card floating beside the
//                                           principal: [{ id, label, Icon, act }]
//   editorAttach(editorGet)                 the editor opened: editorGet answers it as it is now, for
//                                           what the session is asked from outside the editor
//   panelTabGet(editorGet)                  its tab of the panel under the canvas (DiagramPanel.jsx:
//                                           { id, label, Icon, rank, Head, Body }), registered while
//                                           the feature is on; editorGet: the editor as it is now
//   dropAccept(dataTransfer), drop(dataTransfer, position, editor)   something dragged from outside
//                                           the canvas (a row of a tree of the panel) and dropped on
//                                           it: whether the session takes it, and what it makes there
//   dispose()                               the editor is gone
//   CanvasLayer                             a component, { session, editor }: over the canvas (inside
//                                           React Flow)
//   flowClassName                           a class of the canvas (a pointer of its own)
// whether the draft changed, and its history: drawn by itself, so the first word typed (the draft
// turns dirty, an undo becomes possible) draws this and not the whole editor
const DiagramEditStatus = observer(function DiagramEditStatus({ store, editor, isLocked }) {
	return <>
		<span className={`doc-vis-dirty${store.isDirty ? ' is-dirty' : ''}`} role="status">{store.isDirty ? 'Unsaved changes' : 'No changes'}</span>
		{editor ? <span className="doc-vis-history" role="group" aria-label="History">
			<button type="button" className="doc-button-icon" title="Undo (Ctrl/⌘ + Z)" aria-label="Undo" disabled={isLocked || !store.history.isUndoAvailable} onClick={() => editor.undo({ isFromControl: true })}><Undo2 size={14} /></button>
			<button type="button" className="doc-button-icon is-mirrored" title="Redo (Ctrl/⌘ + Shift + Z)" aria-label="Redo" disabled={isLocked || !store.history.isRedoAvailable} onClick={() => editor.redo({ isFromControl: true })}><Undo2 size={14} /></button>
		</span> : null}
	</>;
});


// a dialog of the page over the editor (PanelPopup), not the block popup the editor may stand in itself
const PAGE_DIALOG_SELECTOR = '.text-panel.is-popup[aria-modal="true"]:not(.doc-block-popup)';
// whether the host lets the edit card stand beside what is selected (config.isEditCardShown): true (the
// default), false (never), or a function of what is selected (the display of the path: its principal
// node, connection or selection) answering whether it does there
function editCardIsShownByHost(config, display) {
	const rule = config?.isEditCardShown;
	if (typeof rule === 'function') return Boolean(display) && rule(display) === true;
	return rule !== false;
}

export const DiagramVisualEdit = observer(function DiagramVisualEdit({ data, config, onEvent, kind, registry, isInPopup = false, renderContent }) {
	const stores = useDocStores();
	const { compById, sourceStore } = stores;
	const [result] = useState(() => {
		try {
			const resolve = (name, placement) => {
				const definition = compDefinitionNormalize(compById[compIdResolve(sourceStore.configDoc, name)]);
				return definition?.placementList?.includes(placement) ? definition.expose?.[placement] : undefined;
			};
			return { store: new DiagramEditStore(data.source || data.raw, kind, resolve, registry, config.editScope) };
		} catch (error) { return { message: error.message }; }
	});
	const canvas = useRef(null);
	const root = useRef(null);
	const session = config.edit?.session ?? {};
	// the items of its cards being written by Save, before the diagram is
	const [isCardItemWriting, isCardItemWritingSet] = useState(false);
	const isLocked = session.status === 'submitting' || isCardItemWriting;
	const { store } = result;
	// the host's rule of selecting, over the diagram's (DiagramSelect.js); set again only when the
	// host gives another value
	const selectPolicyHostKey = JSON.stringify(config.selectPolicy ?? null);
	useMemo(() => { store?.selectPolicyHostSet(config.selectPolicy); }, [store, selectPolicyHostKey]); // eslint-disable-line react-hooks/exhaustive-deps
	// where the items of its cards lie (CardCompAssetHome.js, card-diagram-impl.md#cards-in-asset-items):
	// the host's home when it gives one (an app keeping its drawings itself), else the page's: the asset
	// store and the item the diagram itself is read from (config.assetInfo; none: written in its document)
	const docPathNow = stores.docStore?.docCurrentPath ?? '';
	const assetHome = useMemo(() => config.assetHome ?? (kind === 'diagram' ? diagramAssetHomeOfPage({ assetStore: stores.assetStore, assetInfo: config.assetInfo, docPath: docPathNow }) : null),
		[config.assetHome, kind, stores.assetStore, config.assetInfo?.isFromAsset, config.assetInfo?.itemId, config.assetInfo?.store, docPathNow]); // eslint-disable-line react-hooks/exhaustive-deps
	if (store && store.assetHome !== assetHome) store.assetHomeSet(assetHome);
	// the sessions of the features of the registry, kept with the editor; the ones this viewport offers
	// the panel under the canvas: the host's, or one of the editor's own (a diagram, not a card)
	const [panelOwn] = useState(() => (result.store && kind === 'diagram' && !config.panel ? new DiagramPanelStore() : null));
	const panel = config.panel ?? panelOwn;
	const [featureSessionList] = useState(() => (result.store && kind === 'diagram' ? (registry?.featureList ?? []).map(feature => feature.editCreate?.({
		store: result.store, registry, config, canvas, stores, panel,
		isOnGet: () => Boolean(config.featureList?.includes(feature.id) || result.store.value.viewport?.featureList?.includes(feature.id)),
	})).filter(Boolean) : []));
	const featureList = featureSessionList.filter(item => item.isOn);
	useEffect(() => () => featureSessionList.forEach(item => item.dispose?.()), [featureSessionList]);
	// inline data is edited like any block; the data of an asset reference
	// only at its head and while the object is not locked, since a save
	// writes the head (the mode list already refuses other references)
	const asset = config.assetInfo;
	const isFromAsset = Boolean(asset?.isFromAsset);
	const reasonRefused = !isFromAsset ? ''
		: asset.isHead === false ? 'This block reads an older version of its asset; visual editing writes the head version.'
		: asset.isLocked ? 'The asset item is locked.'
		: '';
	const isAllowed = !reasonRefused;
	const report = () => { if (store) void onEvent?.('editDraftChange', store.report); };
	const focusRoot = () => root.current?.focus({ preventScroll: true });
	// every command, then the draft reported to the page. a control that acts
	// may be gone once the draft rendered (the toolbar of a row that lost the
	// focus to the row it inserted), leaving the keyboard focus on the body:
	// the editor takes it back, so the next key (Escape, undo) reaches it; not while a dialog of the
	// page stands over it (the lines of a code block a card holds, saved from their dialog): its keys
	// are the dialog's
	const change = operation => {
		if (isLocked) return;
		operation();
		report();
		requestAnimationFrame(() => { if (document.activeElement === document.body && root.current && !document.querySelector(PAGE_DIALOG_SELECTOR)) focusRoot(); });
	};
	// Save: the items of its cards written first (an item made for a card, a change of a managed card's
	// item, the copy of a link taken anew), then the diagram without what the editor alone keeps
	const submit = async () => {
		if (isLocked || !store) return;
		canvas.current?.viewRemember();
		// the component of a card open in an edit mode: its draft written first, as its own Save would
		if (store.compEdit) store.compEditEnd();
		let report = store.report;
		if (diagramCardAssetWorkIs(report.raw)) {
			isCardItemWritingSet(true);
			const written = await cardAssetSaveApply({
				raw: report.raw,
				// a diagram saved into its document leaves its folder: its new cards stay inline
				home: report.saveTarget === 'inline' ? null : store.assetHome,
				saveModeOf: compName => compMetaGet(compDefinitionNormalize(compDefinitionGet(compById ?? {}, compIdResolve(sourceStore?.configDoc, compName))) ?? {}).assetSaveMode,
			});
			isCardItemWritingSet(false);
			if (written.code !== 0) { store.messageSet(written.message); return; }
			report = { ...report, raw: written.raw };
		}
		void onEvent?.('editSubmitRequest', report);
	};
	const cancel = () => { if (!isLocked) void onEvent?.('editCancelRequest'); };
	// a leave of the diagram's own session (a click elsewhere in the page, the edit mode turned off) saves
	// what it was last told: the draft of the component of a card open in an edit mode is written into
	// the diagram first, and told (doc_page_impl_edit.md#the-editor-contract: completing the draft)
	const submitPrepareSet = config.edit?.submitPrepareSet;
	useEffect(() => {
		if (!store || !submitPrepareSet) return undefined;
		return submitPrepareSet(async () => {
			if (store.compEdit) {
				store.compEditEnd();
				await onEvent?.('editDraftChange', store.report);
			}
			return { code: 0 };
		});
	}, [store, submitPrepareSet]); // eslint-disable-line react-hooks/exhaustive-deps
	const isFixed = Boolean(store?.isStructureFixed);
	// nothing is focused any more: said to a host that wants to know (a session with no change ends there)
	const restReport = () => { if (store && !store.display && !store.cell && !store.create && !featureList.some(item => item.isFocused)) config.onEditRest?.(store.report); };
	// a line whose end was let go off every handle: free where it was dropped, or, where the
	// structure is given and a line joins two things or is not there, taken away
	// the end of a line that a handle takes when a carried end is dropped on it: the end carried,
	// or, on a handle that takes only the other end, that other end (a line picked up where it
	// leaves and dropped on a handle taking arrivals is given a new target); null: neither
	const dropRoleGet = (connectionId, role, drop) => {
		if (!store.endpointAttachReasonGet(connectionId, role, drop)) return role;
		const other = role === 'source' ? 'target' : 'source';
		return store.endpointAttachReasonGet(connectionId, other, drop) ? null : other;
	};
	// a node as the canvas draws it ({ x, y, width, height }), or null before it is drawn
	const nodeBoxGet = (nodeId) => {
		const position = canvas.current?.positionGet(nodeId);
		const size = canvas.current?.nodeSizeGet?.(nodeId);
		return position && size ? { ...position, ...size } : null;
	};
	const endFreeSet = (connectionId, role, position) => change(() => (isFixed ? store.connectionRemove(connectionId) : store.connectionEndpointSet(connectionId, role, { position })));
	// Escape steps out one level at a time: the cell being typed (restoring
	// it), the create panel, then one segment of the path (a cell to its row,
	// a row to the list of rows, the list to the card, the card to nothing).
	// it never ends the session, so a stray key cannot discard the draft;
	// Save, Cancel or a click outside do.
	// Ctrl/⌘ + Z undoes and Ctrl/⌘ + Shift + Z (or Ctrl/⌘ + Y) redoes the last
	// step of the draft (card-diagram-impl.md#history), except in a text
	// being typed, where the keys stay the browser's: the typing it takes
	// back reaches the draft through the field's input event, as the typing did
	const keyDown = event => {
		// a key a control inside took is the control's (the field of a cell of the cell editing kit
		// takes Escape and Ctrl/⌘ + Enter for itself and lets them bubble): the editor does not act
		// on it again (step out, save the session)
		if (event.nativeEvent.isComposing || event.defaultPrevented) return;
		const isMod = (event.ctrlKey || event.metaKey) && !event.altKey;
		const key = event.key.toLowerCase();
		// a feature first: a key of its own (a tool let go, its focus stepped out of)
		if (editor && !store.cell && !store.create && featureList.some(item => item.keyDown?.(event, editor))) {
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		if (event.key === 'Enter' && isMod) {
			event.preventDefault();
			event.stopPropagation();
			submit();
		} else if (isMod && (key === 'z' || key === 'y')) {
			if (isInTextField(event.target) || !store || !editor) return;
			event.preventDefault();
			event.stopPropagation();
			if (key === 'y' || event.shiftKey) editor.redo(); else editor.undo();
		} else if (event.key === 'Escape') {
			event.stopPropagation();
			if (!store || !editor) return;
			event.preventDefault();
			if (store.removal) editor.removeCancel();
			else if (store.cell) editor.cancelCell();
			else if (store.create) editor.createClose();
			// a card of values alone shows no path to step along: Escape lets go of what is focused
			else if (store.display) { if (isFixed) editor.clearSelection(); else editor.stepOut(); }
			else restReport();
		} else if (isMod && key === 'g' && !isInTextField(event.target) && editor && kind === 'diagram' && !isFixed && !store.cell && !store.create) {
			// what is selected grouped, or (with Shift) the groups selected let go of (card-diagram-impl.md#groups)
			event.preventDefault();
			event.stopPropagation();
			if (event.shiftKey) editor.ungroupSelection(); else editor.groupSelection();
		} else if (isMod && key === 'a' && !event.shiftKey && !isInTextField(event.target) && editor && kind === 'diagram' && !store.cell && !store.create) {
			// everything a box may take, selected (card-diagram-impl.md#selecting-many)
			event.preventDefault();
			event.stopPropagation();
			editor.selectAll();
		} else if (isMod && ['[', ']', '{', '}'].includes(event.key) && !isInTextField(event.target) && editor && !isFixed && kind === 'diagram' && (store.selection?.nodeId || store.selection?.connectionId || store.isSelectMany)) {
			// what is selected moved in depth (card-diagram-impl.md#depth): ] forward, [ backward, with
			// Shift to the front and to the back. Read from the key, not its place on the keyboard; many
			// things selected move together
			event.preventDefault();
			event.stopPropagation();
			const isUp = event.key === ']' || event.key === '}';
			const how = event.shiftKey ? (isUp ? 'front' : 'back') : isUp ? 'forward' : 'backward';
			const selection = store.selection;
			if (store.isSelectMany) editor.depthMoveMany(store.selectKeyList.map(selectTargetOfKey).map(target => (target.kind === 'node' ? { nodeId: target.nodeId } : { connectionId: target.connectionId })), how);
			else editor.depthMove(selection.connectionId ? { connectionId: selection.connectionId } : { nodeId: selection.nodeId }, how);
		} else if ((event.key === 'Delete' || event.key === 'Backspace') && !event.ctrlKey && !event.metaKey && !event.altKey && !isInTextField(event.target) && editor && !store.cell && !store.create) {
			// what is selected taken away (card-diagram-impl.md#removing-what-is-selected): at once, or
			// after a question when other things depend on it. A key held down takes nothing more
			if (event.repeat) { event.preventDefault(); event.stopPropagation(); return; }
			if (editor.removeAsk()) { event.preventDefault(); event.stopPropagation(); }
		}
	};
	// files pasted or dropped on an empty place of the canvas (card-diagram-impl.md#files-on-the-canvas):
	// cards holding them, of the components of the page that hold files (CardCompFileTake.js), placed
	// where the pointer is; what could not be made is said beside Save. A card whose component takes
	// files takes those dropped or pasted on it itself
	const fileEntryList = useMemo(() => (kind === 'diagram' ? cardCompEntryListBuild({ compById, configDoc: sourceStore?.configDoc }) : []), [kind, compById, sourceStore?.configDoc]);
	const filesPlace = (fileList, point) => {
		if (!fileList.length || !store || !editorRef.current) return;
		const position = canvas.current?.screenToFlow?.({ x: point.clientX, y: point.clientY }) ?? canvas.current?.centerGet?.() ?? { x: 0, y: 0 };
		change(() => {
			const result = cardCompFileTakeApply({ store, entryList: fileEntryList, fileList, position });
			store.messageSet(result.message);
		});
	};
	const filesPlaceRef = useRef(filesPlace);
	filesPlaceRef.current = filesPlace;
	// where the pointer is over the editor: a paste goes to the empty place under it, if it is one
	const pointerRef = useRef(null);
	const fileDropIsHere = event => Boolean(editorRef.current) && !isLocked && kind === 'diagram' && transferHasFiles(event.dataTransfer) && canvasPlaceIsEmpty(event.target);
	// something dragged from outside the canvas (a row of a tree of the panel): a feature taking it
	// places what it makes where it is dropped
	const dropSessionOf = dataTransfer => (editorRef.current && !isLocked ? featureList.find(item => item.dropAccept?.(dataTransfer)) : null);
	const canvasDragOver = (event) => {
		if (fileDropIsHere(event)) {
			event.preventDefault();
			event.dataTransfer.dropEffect = 'copy';
			return;
		}
		if (!event.target.closest?.('.react-flow') || !dropSessionOf(event.dataTransfer)) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
	};
	const canvasDrop = (event) => {
		if (fileDropIsHere(event)) {
			event.preventDefault();
			filesPlace(transferFileListGet(event.dataTransfer), { clientX: event.clientX, clientY: event.clientY });
			return;
		}
		const session = event.target.closest?.('.react-flow') ? dropSessionOf(event.dataTransfer) : null;
		if (!session) return;
		event.preventDefault();
		const position = canvas.current?.screenToFlow?.({ x: event.clientX, y: event.clientY }) ?? canvas.current?.centerGet?.() ?? { x: 0, y: 0 };
		session.drop(event.dataTransfer, position, editorRef.current, { isAlt: event.altKey });
	};
	// what the host offers in the panel of a double-click: an action isHidden is opened by the host alone
	const hasCreateOffer = Boolean(config.createActionList?.some(action => !action.isHidden) || config.createSourceList?.length);
	// what may take a line let go on the empty canvas: a kind whose new node has a handle taking it
	// (not where the structure is given), a source of the host answering for a line (connectSearch)
	const connectIsOffered = connect => Boolean(connect) && !isLocked
		&& ((!isFixed && connectEntryListOf(store.registry, connect).length > 0) || Boolean(config.createSourceList?.some(source => typeof source.connectSearch === 'function')));
	// where the nodes and the lines are drawn, for a step in depth: it passes the nearest thing lying
	// on what is moved (DiagramEditStore.depthMove). A line: the box of its path as drawn, else of its ends
	const depthGeometry = {
		rectOf: (key) => {
			const target = depthTargetOfKey(key);
			if (target.nodeId !== undefined) {
				const position = canvas.current?.positionGet(target.nodeId);
				const size = canvas.current?.nodeSizeGet?.(target.nodeId);
				return position && size ? { x: position.x, y: position.y, width: size.width, height: size.height } : null;
			}
			return canvas.current?.edgeBoxGet?.(target.connectionId) ?? null;
		},
	};
	// what the engine itself offers for a node or a line right-clicked: its place in depth. Nothing
	// where the structure is given, for a standalone card, or for a node that has no depth (pinned)
	const depthActionListGet = (target) => {
		if (!store || isFixed || kind !== 'diagram' || (target?.kind !== 'node' && target?.kind !== 'line')) return [];
		const depthTarget = target.kind === 'node' ? { nodeId: target.nodeId } : { connectionId: target.connectionId };
		if (store.depthRefuseReasonGet(depthTarget)) return [];
		return DEPTH_MOVE_LIST.map((how) => {
			const reason = store.depthMoveReasonGet(depthTarget, how);
			return { id: `depth-${how}`, label: DEPTH_MOVE_LABEL[how], description: `${DEPTH_MOVE_KEY[how]}: ${DEPTH_MOVE_DESCRIPTION[how]}`, icon: DEPTH_MOVE_ICON[how], keywordList: ['depth', 'order', 'layer', 'z-index', 'front', 'back'], isDisabled: Boolean(reason), reason, start: () => { editorRef.current?.depthMove(depthTarget, how); } };
		});
	};
	// what the engine itself offers for a node right-clicked beside its depth: the mode of its handles
	// (card-diagram-impl.md#the-handles-of-a-node), as the tab Handles of its card is
	// a node a container holds, right-clicked: taken out of it, beside the container (card-diagram-impl.md#a-container)
	const containActionListGet = (target) => {
		if (!store || isFixed || kind !== 'diagram' || target?.kind !== 'node') return [];
		const containerId = store.containerOfGet(target.nodeId);
		if (!containerId) return [];
		const name = store.containerNameGet(containerId) || 'its container';
		return [{ id: 'contain-out', label: `Take out of ${name}`, description: 'It becomes a node of its own beside the container; drag it back in to put it there again.', icon: LogOut, keywordList: ['container', 'stack', 'out', 'remove from'], start: () => {
			const containerPosition = canvas.current?.positionGet(containerId);
			const containerSize = canvas.current?.nodeSizeGet?.(containerId);
			const nodePosition = canvas.current?.positionGet(target.nodeId);
			const position = containerPosition && containerSize ? { x: containerPosition.x + containerSize.width + 32, y: nodePosition?.y ?? containerPosition.y } : nodePosition ?? target.position;
			editorRef.current?.change(() => store.nodeContainRelease(target.nodeId, position));
		} }];
	};
	// a container right-clicked: its footer added (empty, its message then typed where it stands) or
	// taken away (card-diagram-impl.md#the-footer-of-a-container)
	const containFooterActionListGet = (target) => {
		if (!store || isFixed || kind !== 'diagram' || target?.kind !== 'node' || !store.nodeIsContainer(target.nodeId)) return [];
		const { nodeId } = target;
		return store.containFooterGet(nodeId)
			? [{ id: 'footer-remove', label: 'Remove footer', description: 'The container keeps no footer (a footer emptied stays, with no words).', icon: Trash2, keywordList: ['footer', 'message', 'bottom', 'delete'], start: () => { editorRef.current?.change(() => store.containFooterRemove(nodeId)); } }]
			: [{ id: 'footer-add', label: 'Add footer', description: 'A strip across its bottom, its message typed where it stands.', icon: PanelBottom, keywordList: ['footer', 'message', 'bottom', 'note'], start: () => { editorRef.current?.containFooterAdd(nodeId); } }];
	};
	// what the engine offers for many things selected at once, right-clicked: taking them away, lining
	// them up, their depth (card-diagram-impl.md#selecting-many)
	const selectionActionListGet = (target) => {
		if (!store || kind !== 'diagram' || target?.kind !== 'selection') return [];
		const count = store.selectKeyList.length;
		const actionList = [{ id: 'selection-remove', label: `Delete ${count} things`, description: 'Lines on their handles keep a free end; asked first when something depends on them.', icon: Trash2, keywordList: ['delete', 'remove'], start: () => { editorRef.current?.removeAsk(); } }];
		if (isFixed) return actionList;
		const boxList = editorRef.current?.arrangeBoxListGet() ?? [];
		for (const how of ALIGN_LIST) {
			const reason = arrangeReasonGet(boxList, 'align');
			actionList.push({ id: `align-${how}`, label: `Line up: ${ALIGN_LABEL[how].toLowerCase()}`, description: 'Their places written in line, by the edge or the middle of them all.', keywordList: ['align', 'line up', how], isDisabled: Boolean(reason), reason, start: () => { editorRef.current?.selectionArrange('align', how); } });
		}
		for (const how of DISTRIBUTE_LIST) {
			const reason = arrangeReasonGet(boxList, 'distribute');
			actionList.push({ id: `distribute-${how}`, label: DISTRIBUTE_LABEL[how], description: 'Equal gaps between them, the first and the last staying.', keywordList: ['distribute', 'spread', 'space', how], isDisabled: Boolean(reason), reason, start: () => { editorRef.current?.selectionArrange('distribute', how); } });
		}
		const depthTargetList = store.selectKeyList.map(selectTargetOfKey).map(item => (item.kind === 'node' ? { nodeId: item.nodeId } : { connectionId: item.connectionId })).filter(item => !store.depthRefuseReasonGet(item));
		if (depthTargetList.length) for (const how of DEPTH_MOVE_LIST) actionList.push({ id: `depth-${how}`, label: DEPTH_MOVE_LABEL[how], description: `${DEPTH_MOVE_KEY[how]}: ${DEPTH_MOVE_DESCRIPTION[how]}`, icon: DEPTH_MOVE_ICON[how], keywordList: ['depth', 'order', 'layer', 'front', 'back'], start: () => { editorRef.current?.depthMoveMany(depthTargetList, how); } });
		return actionList;
	};
	// a thing right-clicked is taken away from its menu, as anywhere in the page (a thing drawn as one unit
	// is deleted from its right-click menu): asked first by the editor, or by the host (removeAsk)
	const thingRemoveActionListGet = (target) => {
		if (!store || isFixed || kind !== 'diagram') return [];
		if (target?.kind === 'node' && store.nodeGet(target.nodeId) && !store.nodeGet(target.nodeId)?.isDerived) return [{ id: 'thing-remove', label: 'Delete', description: 'Taken away, with the lines ending at it; asked first when something depends on it.', icon: Trash2, kind: 'danger', keywordList: ['delete', 'remove'], start: () => { editorRef.current?.removeAsk(); } }];
		if (target?.kind === 'line' && store.connectionGet(target.connectionId)) return [{ id: 'thing-remove', label: 'Delete line', description: 'Taken away; the things at its ends stay.', icon: Trash2, kind: 'danger', keywordList: ['delete', 'remove'], start: () => { editorRef.current?.removeAsk(); } }];
		return [];
	};
	// what the engine offers for groups (card-diagram-impl.md#groups): many things, or one, grouped; a
	// group let go of, or what it holds selected; the group of a thing selected (Alt + click does it)
	const groupActionListGet = (target) => {
		if (!store || kind !== 'diagram' || isFixed || !store.groupType) return [];
		const nodeIdList = target?.kind === 'selection' ? store.selectKeyList.filter(item => item.startsWith('node:')).map(item => item.slice('node:'.length)) : target?.kind === 'node' && store.nodeGet(target.nodeId) ? [target.nodeId] : [];
		if (!nodeIdList.length) return [];
		// putting them into a new group, or one there is: the holding actions (holdActionListGet)
		const actionList = [];
		const groupIdList = nodeIdList.filter(id => store.nodeIsGroup(id));
		if (groupIdList.length) {
			actionList.push({ id: 'ungroup', label: groupIdList.length > 1 ? 'Ungroup them' : 'Ungroup', description: 'Ctrl/⌘ + Shift + G: the group goes, what it held stays where it is', icon: Ungroup, keywordList: ['ungroup', 'group'], start: () => { editorRef.current?.ungroupNodeList(groupIdList); } });
			if (groupIdList.length === 1) actionList.push({ id: 'group-select-held', label: 'Select what it holds', description: 'Each thing in it selected, the group no more', keywordList: ['select', 'group', 'members'], start: () => { editorRef.current?.selectKeyListSet(store.nodeGet(groupIdList[0]).group?.nodeIdList?.map(selectKeyOfNode) ?? [], { gesture: 'box' }); } });
			// its frame: drawn while read too, or only while selected (the property Frame of its card)
			if (groupIdList.length === 1) {
				const groupId = groupIdList[0];
				const isShown = Boolean(store.nodeGet(groupId)?.group?.isFrameShown);
				actionList.push({ id: 'group-frame', label: isShown ? 'Hide its frame' : 'Show its frame', description: isShown ? 'Drawn only while it is selected' : 'A dashed frame and its name, drawn while the diagram is read too', icon: Group, keywordList: ['frame', 'border', 'show', 'hide', 'group'], start: () => { editorRef.current?.change(() => store.groupFrameSet(groupId, !isShown)); } });
			}
		}
		if (target?.kind === 'node' && store.holdParentGet(target.nodeId)) {
			const parentId = store.holdParentGet(target.nodeId);
			const isGroup = store.nodeIsGroup(parentId);
			actionList.push({ id: 'group-up', label: isGroup ? 'Select its group' : 'Select what holds it', description: `Alt + click: the ${isGroup ? 'group' : 'container'} it is in`, keywordList: ['group', 'parent', 'up', 'holder', 'container'], start: () => { editorRef.current?.select(parentId); } });
		}
		return actionList;
	};
	// what the engine offers for things chosen (many selected, or one right-clicked): putting them under a
	// new group or container, or into one beside them (card-diagram-impl.md#holding-things). Greyed, with
	// why, where they are not side by side (held by different ones), or where there is none to go into
	const holdActionListGet = (target) => {
		if (!store || kind !== 'diagram' || isFixed) return [];
		const nodeIdList = target?.kind === 'selection' ? store.selectKeyList.filter(item => item.startsWith('node:')).map(item => item.slice('node:'.length)) : target?.kind === 'node' && store.nodeGet(target.nodeId) ? [target.nodeId] : [];
		if (!nodeIdList.length) return [];
		const kindList = store.holdKindList;
		if (!kindList.length) return [];
		const count = store.holdChosenIdListGet(nodeIdList).length;
		const them = count > 1 ? 'them' : 'it';
		const actionList = [];
		for (const kindNew of kindList) {
			const reason = store.holdReasonGet(nodeIdList, { type: kindNew.type });
			const word = kindNew.label.toLowerCase();
			actionList.push({
				id: kindNew.isGroup ? 'group' : `hold-new-${kindNew.type}`,
				label: kindNew.isGroup ? `Put ${them} into a new group` : `Put ${them} into a new ${word}`,
				description: kindNew.isGroup ? 'Ctrl/⌘ + G: a group holding them, each where it is (its frame hidden unless shown)' : `A ${word} drawn around them, holding each where it is`,
				icon: kindNew.isGroup ? Group : Rows3, keywordList: ['group', 'hold', 'together', 'new', word],
				isDisabled: Boolean(reason), reason,
				start: () => { editorRef.current?.holdNewOf(nodeIdList, kindNew.type); },
			});
		}
		// into one there is, beside them: a group, a container of a kind the diagram makes
		const containerWord = kindList.filter(kindNew => !kindNew.isGroup).length === 1 ? kindList.find(kindNew => !kindNew.isGroup).label.toLowerCase() : 'container';
		for (const isGroup of [true, false]) {
			if (!kindList.some(kindNew => kindNew.isGroup === isGroup)) continue;
			const word = isGroup ? 'group' : containerWord;
			const reasonOwn = store.holdReasonGet(nodeIdList, { into: '' });
			const reasonShared = reasonOwn === 'It holds nothing.' ? '' : reasonOwn;
			const targetList = reasonShared ? [] : store.holdSiblingIdListGet(nodeIdList, { isGroup });
			const reason = reasonShared || (targetList.length ? '' : `There is no ${word} beside ${them} to go into.`);
			const nameOf = id => (isGroup ? groupNameOf(store.nodeGet(id)).name : store.containerNameGet(id) || id);
			actionList.push({
				id: isGroup ? 'hold-into-group' : 'hold-into-container',
				label: `Add ${them} to a ${word}…`, description: `Into a ${word} standing where ${them === 'them' ? 'they are' : 'it is'}`,
				icon: FolderInput, keywordList: ['add', 'into', 'group', 'hold', word], isDisabled: Boolean(reason), reason,
				start: () => ({
					id: isGroup ? 'hold-into-group' : 'hold-into-container', label: `The ${word}`, placeholder: `The name of a ${word}`,
					search: (text) => {
						const lower = String(text ?? '').trim().toLowerCase();
						return { entryList: targetList.map(id => ({ id, label: nameOf(id), description: `${store.holdChildIdListGet(id).length} in it` })).filter(entry => !lower || entry.label.toLowerCase().includes(lower)) };
					},
					choose: (entry) => { editorRef.current?.holdPutInto(nodeIdList, entry.entryId ?? entry.id); },
				}),
			});
		}
		return actionList;
	};
	const handleActionListGet = (target) => {
		// a group has no edges of its own to attach lines to
		if (!store || isFixed || kind !== 'diagram' || target?.kind !== 'node' || !store.nodeGet(target.nodeId) || store.nodeIsGroup(target.nodeId)) return [];
		return [{ id: 'handles', label: 'Handles…', description: 'Where lines attach to it: add one, move one along an edge, remove one.', icon: Plug, keywordList: ['handle', 'line', 'attach', 'connect', 'port'], start: () => { editorRef.current?.handleModeOpen(target.nodeId); } }];
	};
	// what the engine offers for a line right-clicked beside its depth: its label added (empty, its
	// words then typed on the line) or taken away (card-diagram-impl.md#the-label-of-a-line)
	const lineLabelActionListGet = (target) => {
		if (!store || isFixed || kind !== 'diagram' || target?.kind !== 'line' || !store.connectionGet(target.connectionId)) return [];
		const { connectionId } = target;
		const positionList = store.connectionLabelPositionIsSet(connectionId)
			? [{ id: 'label-position-free', label: 'Free label position', description: 'An arranger may place the label again; it stands where it is until then.', icon: LockOpen, keywordList: ['label', 'position', 'free', 'arrange'], start: () => { editorRef.current?.change(() => store.connectionLabelPositionFree(connectionId)); } }]
			: store.connectionLabelIsPresent(connectionId)
				? [{ id: 'label-position-set', label: 'Set label position', description: 'Where it stands now: arrangers leave it. Or drag the label along the line.', icon: Lock, keywordList: ['label', 'position', 'set', 'pin'], start: () => { const part = editorRef.current?.labelPartGet(connectionId); editorRef.current?.change(() => store.connectionLabelPositionSet(connectionId, part ?? 0.5)); } }]
				: [];
		return store.connectionLabelIsPresent(connectionId)
			? [...positionList, { id: 'label-remove', label: 'Remove label', description: 'The line keeps no label (a label emptied stays, with no words).', icon: Trash2, keywordList: ['label', 'words', 'text', 'delete'], start: () => { editorRef.current?.change(() => store.connectionLabelRemove(connectionId)); } }]
			: [{ id: 'label-add', label: 'Add label', description: 'An empty label on the line, its words typed where it stands.', icon: TagIcon, keywordList: ['label', 'words', 'text'], start: () => { editorRef.current?.lineLabelAdd(connectionId); } }];
	};
	// where things are drawn now, for what puts them together (a container made around them, a place in
	// the body of one they go into)
	const holdGeometry = {
		boxGet: (id) => {
			const position = canvas.current?.positionGet(id);
			const size = canvas.current?.nodeSizeGet?.(id);
			return position && size ? { x: position.x, y: position.y, width: size.width, height: size.height } : null;
		},
		placedGet: (id) => canvas.current?.containPlacedGet?.(id) ?? null,
	};
	const editor = store && isAllowed ? {
		store, isLocked, change, canvas, kind,
		// the edit left without what it changed, as Cancel of the bar does: for a host's command that
		// changes what the draft is of by itself (a thing removed: its draft is of nothing any more)
		editCancel: () => cancel(),
		// ---- the features this viewport offers (their sessions) ----
		featureList,
		paneClick: position => featureList.some(item => item.paneClick?.(position, editor)),
		// what the panel offers for its target (DiagramCreateTarget.js): the host's entries for that kind of
		// target alone (making a thing at a place is never offered on a right-click of a card), the engine's
		// and the features', built for the target
		createActionListGet: target => [...createActionListForTarget(config.createActionList, target, editor), ...selectionActionListGet(target), ...holdActionListGet(target), ...groupActionListGet(target), ...containActionListGet(target), ...containFooterActionListGet(target), ...handleActionListGet(target), ...lineLabelActionListGet(target), ...depthActionListGet(target), ...featureList.flatMap(item => item.createActionListGet?.(target ?? { kind: 'canvas' }, editor) ?? []), ...thingRemoveActionListGet(target)],
		// a node or a line moved in depth, as one step: front, forward, backward, back (DiagramDepth.js);
		// forward and backward pass the nearest thing lying on it as the canvas draws them
		depthMove: (target, how) => { let isChanged = false; change(() => { isChanged = store.depthMove(target, how, { geometry: depthGeometry }); }); return isChanged; },
		// what words typed in the create panel make there: a feature's answer first, else the host's
		// (config.createTextGet: card-diagram-impl.md#sources-of-the-create-panel)
		createTextGet: target => featureList.map(item => item.createTextGet?.(target ?? { kind: 'canvas' }, editor)).find(Boolean) ?? config.createTextGet?.(target ?? { kind: 'canvas' }, editor) ?? undefined,
		// the edit card of a line, when the host draws it (config.lineCardGet); of a node (config.nodeCardGet)
		lineCardGet: connection => (connection && config.lineCardGet ? config.lineCardGet(connection, editor) ?? null : null),
		nodeCardGet: node => (node && config.nodeCardGet ? config.nodeCardGet(node, editor) ?? null : null),
		// a node resized by its corners: its new box, as one step; a feature placing it writes it its way
		nodeResize: (nodeId, rect) => change(() => featureList.some(item => item.nodeResize?.(nodeId, rect, editor)) || store.nodeResize(nodeId, rect)),
		// a right-click: the panel of a double-click with what can be done there: on a node or a line
		// its place in depth (the engine's own), and what a feature or the host offers for it; on the
		// empty canvas what a feature offers, or the host made for a right-click there (an entry naming
		// the kind of what was clicked: DiagramCreateTarget.js). false leaves the browser's own menu
		contextOpen: (targetGiven) => {
			// a thing of many selected at once: what can be done with all of them
			const keyOfTarget = targetGiven.kind === 'node' ? selectKeyOfNode(targetGiven.nodeId) : targetGiven.kind === 'line' ? selectKeyOfConnection(targetGiven.connectionId) : null;
			const targetOf = keyOfTarget && store.selectManyHas(keyOfTarget) ? { kind: 'selection', position: targetGiven.position, label: `${store.selectKeyList.length} selected` } : targetGiven;
			// the words of its panel, where the host says them
			const words = config.createWordsGet?.(targetOf, editor) ?? null;
			const target = words ? { ...targetOf, ...(words.heading ? { label: words.heading } : {}), ...(words.placeholder ? { placeholder: words.placeholder } : {}) } : targetOf;
			const isOffered = featureList.length || selectionActionListGet(target).length || holdActionListGet(target).length || groupActionListGet(target).length || depthActionListGet(target).length || handleActionListGet(target).length
				|| lineLabelActionListGet(target).length || thingRemoveActionListGet(target).length || createActionListMadeFor(config.createActionList, target, editor).length;
			if (isLocked || !isOffered || !editor.createActionListGet(target).length) return false;
			if (target.kind === 'selection') { /* what is selected stays */ }
			else if (target.kind === 'node') store.select(target.nodeId);
			else if (target.kind === 'line') store.selectConnection(target.connectionId);
			else store.selectionClear();
			store.createOpen(target.position, { target });
			return true;
		},
		// the definition of a component of the page by the name a node writes (a card holding one: its
		// values in the edit card), or null where the page has none
		compDefinitionGet: name => (name ? compDefinitionNormalize(compDefinitionGet(compById ?? {}, compIdResolve(sourceStore?.configDoc, name))) ?? null : null),
		// the components of the page that stand in a family and are offered (meta.family, meta.isListed):
		// [{ tagName, meta }], what a card holding one may be switched to (main/comp-doc/registry/comp-family.js)
		compFamilyListGet: () => Object.keys({ ...compIdBuiltinByName, ...(sourceStore?.configDoc?.compRegistry ?? {}) }).flatMap((tagName) => {
			const definition = compDefinitionNormalize(compDefinitionGet(compById ?? {}, compIdResolve(sourceStore?.configDoc, tagName)));
			const meta = definition ? compMetaGet(definition) : null;
			return meta?.family && meta.familyLeaf && meta.isListed ? [{ tagName, meta }] : [];
		}),
		// the preferences of a package, resolved for the document the diagram is in (a holder reads them:
		// the first day of a week), {} where the page has none (main/doc_page_impl_config.md#package-level-config)
		packageConfigGet: name => stores.configStore?.packageConfigGet?.(name, stores.docStore?.docCurrentPath ?? '') ?? {},
		// ---- a node holding others (card-diagram-impl.md#a-node-holding-others, DiagramNodeTake.js) ----
		// the node at a point of the canvas that answers for a node dropped there: { nodeId, reason }, or null
		nodeTakeTargetGet: ({ dropped, point, exceptIdList = [] }) => (point && canvas.current?.nodeIdListAt
			? nodeTakeTargetGet({ store, registry: store.registry, editor, dropped, idListAt: canvas.current.nodeIdListAt(point), exceptIdList })
			: null),
		// a node dragged: the holder under the pointer marked (it takes it, or why not), told the store
		// only when it changes
		nodeDrag: (node, pointer) => {
			// many dragged together go nowhere but where they are let go (no holder takes them)
			if (store.interaction?.type !== 'nodeDrag' || store.interaction.isMany || isFixed || isLocked) return;
			const dropped = store.nodeGet(node.id);
			let take = dropped ? editor.nodeTakeTargetGet({ dropped, point: pointer, exceptIdList: [node.id] }) : null;
			// a container: where among what it holds the node would go, by the middles of the others
			if (take?.isContain && !take.reason && pointer) take = { ...take, index: containIndexAt(canvas.current?.containPlacedGet?.(take.nodeId), pointer, node.id) };
			const before = store.interaction.take ?? null;
			if ((before?.nodeId ?? '') !== (take?.nodeId ?? '') || (before?.reason ?? '') !== (take?.reason ?? '') || (before?.index ?? null) !== (take?.index ?? null)) store.interactionSet({ ...store.interaction, take });
		},
		// what a node held let go at a point of the canvas (the card of a holder asks, CardComp.jsx): its
		// data without it, and what it held taken by the holder there that takes it, or a node of its own
		// there. A holder there refusing it refuses the release, saying why. -> { code, message }
		//   point: where it is let go (what is under it is asked); position: the top left corner of a node of
		//   its own (default the point)
		nodeRelease: ({ nodeId, holderData, released, point, position = point }) => {
			if (isFixed || isLocked) return { code: -1, message: isFixed ? 'The structure of this diagram is given here.' : 'The diagram is being saved.' };
			const take = editor.nodeTakeTargetGet({ dropped: { id: '', ...released }, point, exceptIdList: [nodeId] });
			if (take?.reason) return { code: -1, message: `Not taken there: ${take.reason}` };
			// a container there: a node of its own, put into it where the line said (laid out freely: where
			// it was let go in its body)
			if (take?.isContain) {
				let idTo = null;
				const placed = canvas.current?.containPlacedGet?.(take.nodeId);
				const index = containIndexAt(placed, point);
				const positionIn = placed?.direction === CONTAIN_DIRECTION_FREE ? containFreePlaceOf(placed, position, typeof released?.size?.width === 'number' ? released.size.width : 0) : position;
				change(() => { idTo = store.nodeRelease(nodeId, holderData, released, { position: positionIn, containerId: take.nodeId, index }); });
				return idTo ? { code: 0 } : { code: -1, message: store.message || 'It was not let go.' };
			}
			let takerData = null;
			if (take) {
				const answer = nodeTakeDataGet({ store, registry: store.registry, editor, holderId: take.nodeId, dropped: { id: '', ...released } });
				if (answer.message) return { code: -1, message: answer.message };
				takerData = answer.data;
			}
			let idTo = null;
			change(() => { idTo = store.nodeRelease(nodeId, holderData, released, take ? { takerId: take.nodeId, takerData } : { position }); });
			return idTo ? { code: 0 } : { code: -1, message: store.message || 'It was not let go.' };
		},
		// ---- removing what is selected (card-diagram-impl.md#removing-what-is-selected) ----
		// what Delete would take away now: a feature first (what it focuses, a node it places), else
		// what the path selects (DiagramRemove.js); null: nothing. Every session is asked, also one
		// whose layer this viewport does not offer: a node it places is still its to take away
		// sessionId: asked of that session alone, for what it has selected in a panel of its own (the
		// tree of scenes), whatever the canvas selects
		removalGet: ({ sessionId = null } = {}) => {
			if (!store || isLocked) return null;
			const options = { positionGet: editor.handlePositionGet, boxGet: nodeBoxGet, sessionId };
			// many things at once: the removal of each, a feature answering first for its own (a node it
			// places), as one question and one step
			if (!sessionId && store.isSelectMany) {
				return diagramRemovalManyOf(store, store.selectKeyList.map((key) => {
					const baseOne = diagramRemovalOfKey(store, key, options);
					for (const session of featureSessionList) {
						const own = baseOne ? session.removalGet?.(baseOne, editor, options) : undefined;
						if (own !== undefined) return own;
					}
					return baseOne;
				}));
			}
			const base = sessionId ? null : diagramRemovalOf(store, options);
			for (const session of featureSessionList) {
				if (sessionId && session.id !== sessionId) continue;
				const own = session.removalGet?.(base, editor, options);
				if (own !== undefined) return own;
			}
			return base;
		},
		// what is selected taken away: at once when nothing depends on it, else after the question
		// (DiagramRemoveConfirm.jsx); true when there was something to take away. A host that asks its
		// own question before what it keeps is gone (config.removeAsk: 'host': it answers the change of
		// the draft, and may put the diagram back) is not asked a second one here
		removeAsk: (option) => {
			const removal = editor.removalGet(option);
			if (!removal) return false;
			if (removal.reason) { store.message = removal.reason; return true; }
			if (!removal.dependentList.length || config?.removeAsk === 'host') { change(() => removal.run()); focusRoot(); return true; }
			store.removalSet({ ...removal, rect: removal.rectGet?.() ?? editor.anchorRectGet() ?? featureList.map(item => item.cardGet?.(editor)).find(Boolean)?.anchorRectGet?.() ?? null });
			return true;
		},
		removeConfirm: () => {
			const removal = store.removal;
			store.removalSet(null);
			if (removal) change(() => removal.run());
			focusRoot();
		},
		// isFocusKept: a pointer went down elsewhere, where the focus goes with it
		removeCancel: ({ isFocusKept = false } = {}) => { store.removalSet(null); if (!isFocusKept) focusRoot(); },
		// ---- the path of the edit card ----
		navigate: path => { store.pathSet(path); },
		// a thing reached by a gesture (a click on it, on a part of it, on its row in a tree): selected
		// when the rule of selecting lets a click select it (DiagramSelect.js), else nothing happens
		select: (nodeId, options = {}) => { if (!store.selectGestureIsAllowed(selectKeyOfNode(nodeId), 'click')) return; featureList.forEach(item => item.focusClear?.()); store.select(nodeId, options); },
		selectConnection: connectionId => { if (connectionId && !store.selectGestureIsAllowed(selectKeyOfConnection(connectionId), 'click')) return; featureList.forEach(item => item.focusClear?.()); store.selectConnection(connectionId); },
		// ---- many things selected (DiagramSelect.js, card-diagram-impl.md#selecting-many) ----
		// a thing put in or taken out of what is selected (Shift or Ctrl/⌘ + click; a row of a tree
		// with Ctrl/⌘); the store says why when the rule refuses it
		selectToggle: (key, { gesture = 'toggle' } = {}) => { featureList.forEach(item => item.focusClear?.()); const isDone = store.selectToggle(key, { gesture }); focusRoot(); return isDone; },
		// what is selected made a list of keys (a range of a tree, Ctrl/⌘ + A): what the rule lets that
		// gesture take, and what may be one of many; isAdded: over what was selected
		selectKeyListSet: (keyList, { gesture = 'range', isAdded = false } = {}) => {
			featureList.forEach(item => item.focusClear?.());
			const taken = keyList.filter(item => store.selectGestureIsAllowed(item, gesture));
			const wanted = [...new Set(isAdded ? [...store.selectKeyList, ...taken] : taken)];
			const next = selectKeyListManyOf(store.selectPolicy, wanted, store.selectTypeOf);
			store.selectKeyListSet(next);
			if (next.length < wanted.length && next.length >= store.selectPolicy.countMax) store.message = selectCountReasonGet(store.selectPolicy, next.length);
			return next;
		},
		// ---- groups (card-diagram-impl.md#groups) ----
		// nodes grouped, as one step; the new group selected
		groupNodeList: (nodeIdList) => { let groupId = null; change(() => { groupId = store.groupCreate(nodeIdList, { geometry: holdGeometry }); }); focusRoot(); return groupId; },
		// things chosen under a new group or container (its type), or into one beside them: one step, with
		// where each is drawn now (card-diagram-impl.md#holding-things)
		holdNewOf: (nodeIdList, type) => { let newId = null; change(() => { newId = store.holdNew(nodeIdList, { type, geometry: holdGeometry }); }); focusRoot(); return newId; },
		holdPutInto: (nodeIdList, into) => { let isDone = false; change(() => { isDone = store.holdPut(nodeIdList, into, { geometry: holdGeometry }); }); if (isDone) editor.select(into); focusRoot(); return isDone; },
		// a move of the tree (a row of a tree of the diagram dropped on another): under a holding node
		// wherever they are, or onto the canvas (into ''); beforeId: before that one of a container
		holdMoveInto: (nodeIdList, into = '', { beforeId = null } = {}) => { let isDone = false; change(() => { isDone = store.holdMove(nodeIdList, into, { geometry: holdGeometry, beforeId }); }); return isDone; },
		holdMoveReasonGet: (nodeIdList, into = '') => store.holdMoveReasonGet(nodeIdList, into),
		groupSelection: () => {
			const nodeIdList = store.selectKeyList.filter(item => item.startsWith('node:')).map(item => item.slice('node:'.length));
			if (nodeIdList.length) editor.groupNodeList(nodeIdList); else store.message = 'Select what to group first.';
		},
		// groups let go of, each one step together; what they held selected
		ungroupNodeList: (groupIdList) => {
			let keyList = [];
			change(() => store.stepJoin(() => { for (const id of groupIdList) keyList = [...keyList, ...(store.groupUngroup(id) ?? []).map(selectKeyOfNode)]; }));
			if (keyList.length) store.selectKeyListSet(keyList);
			focusRoot();
		},
		ungroupSelection: () => {
			const groupIdList = store.selectKeyList.filter(item => item.startsWith('node:')).map(item => item.slice('node:'.length)).filter(id => store.nodeIsGroup(id));
			if (groupIdList.length) editor.ungroupNodeList(groupIdList); else store.message = 'Select a group to ungroup.';
		},
		// Alt + click (card-diagram-impl.md#holding-things): the group or container holding the thing
		// clicked, then from the one selected one up; above the last, back to the thing clicked
		selectGroupUp: (nodeId) => {
			const selected = !store.isSelectMany && store.selection?.nodeId && !store.selection.connectionId ? store.selection.nodeId : null;
			const from = selected && (selected === nodeId || store.holdAncestorIdListGet(nodeId).includes(selected)) ? selected : nodeId;
			const parentId = store.holdParentGet(from);
			editor.select(parentId ?? nodeId);
		},
		// everything a box may take (Ctrl/⌘ + A)
		selectAll: () => {
			const keyList = [...store.nodes.filter(node => !node.isDerived && node.pin === undefined).map(node => selectKeyOfNode(node.id)), ...store.connections.map(connection => selectKeyOfConnection(connection.id))];
			editor.selectKeyListSet(keyList, { gesture: 'box' });
			focusRoot();
		},
		// a box dragged from the empty canvas (DiagramBoxSelect.jsx): whether one may start (the rule lets
		// a box take something, no feature keeps the drag), what it takes as it is dragged (the selection
		// follows it), and its end; while it lasts the edit card hides
		boxSelectIsAllowed: () => !isLocked && kind === 'diagram' && selectBoxIsAllowed(store.selectPolicy) && !featureList.some(item => item.paneDragIsOwn?.()),
		boxSelectStart: () => { if (store.cell) store.cellEnd(); store.createClose(); store.interactionSet({ type: 'boxSelect' }); },
		boxSelectApply: (keyList, { isAdded = false, keyListBefore = [] } = {}) => {
			// a group the box takes is taken as one thing: what it holds is not taken besides
			const taken = store.selectKeyListGroupCollapse(keyList.filter(item => store.selectGestureIsAllowed(item, 'box')));
			const next = selectKeyListManyOf(store.selectPolicy, isAdded ? [...keyListBefore, ...taken] : taken, store.selectTypeOf);
			if (next.join('\n') !== store.selectKeyList.join('\n')) { featureList.forEach(item => item.focusClear?.()); store.selectKeyListSet(next); }
		},
		boxSelectEnd: ({ isCancelled = false, keyListBefore = [] } = {}) => {
			if (isCancelled) store.selectKeyListSet(keyListBefore);
			if (store.interaction?.type === 'boxSelect') store.interactionSet(null);
			focusRoot();
		},
		// many things moved in depth together, as one step (DiagramEditStore.depthMoveMany)
		depthMoveMany: (targetList, how) => { let isChanged = false; change(() => { isChanged = store.depthMoveMany(targetList, how, { geometry: depthGeometry }); }); return isChanged; },
		// a node of many that moves with them (dragged together, lined up): no feature places it (a
		// member of a group follows its rule), no container holds it, not locked in place nor drawn
		// around others
		nodeIsMovedWithMany: (nodeId) => {
			const node = store.nodeGet(nodeId);
			return Boolean(node) && !node.isPositionLocked && !node.isDerived && node.pin === undefined && !node.around && !store.containerOfGet(nodeId) && !featureSessionList.some(item => item.nodeIsPlaced?.(nodeId));
		},
		// a node that moves with what is selected when one of them is dragged: one of many selected, or a
		// thing in a group selected (CardDiagram.jsx marks them for React Flow)
		nodeIsMovedWithSelection: (nodeId) => store.selectMoveIdSet.size > 1 && store.selectMoveIdSet.has(nodeId) && editor.nodeIsMovedWithMany(nodeId),
		// the boxes, as drawn, of the nodes selected that lining up moves
		arrangeBoxListGet: () => (store.isSelectMany ? store.selectKeyList.map(selectTargetOfKey).filter(target => target?.kind === 'node' && editor.nodeIsMovedWithMany(target.nodeId)).map((target) => { const box = nodeBoxGet(target.nodeId); return box ? { id: target.nodeId, ...box } : null; }).filter(Boolean) : []),
		// what is selected lined up (align: left, center, …) or spread (distribute: horizontal, vertical),
		// as one step; a node placed by the layout gets its place written
		selectionArrange: (kindOf, how) => {
			const boxList = editor.arrangeBoxListGet();
			const plan = kindOf === 'distribute' ? distributePlanOf(boxList, how) : alignPlanOf(boxList, how);
			let isChanged = false;
			if (plan.length) change(() => { isChanged = store.nodeMoveList(plan.map(item => ({ nodeId: item.id, position: { x: item.x, y: item.y } })), { isAutoWritten: true }); });
			return isChanged;
		},
		handleClick: (nodeId, handleId) => { store.handleClick(nodeId, handleId); },
		// ---- the mode of a node's handles (card-diagram-impl.md#the-handles-of-a-node) ----
		// the tab Handles of its card: the list, or one handle open. Any mode of a feature is left (one
		// mode at a time), as the tabs of the card do
		handleModeOpen: (nodeId, handleId = null) => {
			featureList.forEach(item => { item.focusClear?.(); item.modeLeave?.(); });
			store.pathSet([{ kind: 'node', id: nodeId }, { kind: 'handles' }, ...(handleId ? [{ kind: 'handle', id: handleId }] : [])]);
		},
		// a handle added (DiagramEditStore.handleAdd: option { target, side, offset }), then open: its id or null
		handleAdd: (nodeId, option) => {
			let id = null;
			change(() => { id = store.handleAdd(nodeId, option); return Boolean(id); });
			if (id) editor.handleModeOpen(nodeId, id);
			return id;
		},
		// where the label of a line stands now, as a part of the line drawn (0 to 1): what its position
		// is set to when the author sets it without moving it (a band's distance said as a part)
		labelPartGet: (connectionId) => {
			const connection = store.connectionGet(connectionId);
			return canvas.current?.edgeLabelPartGet?.(connectionId, connection) ?? connection?.label?.position ?? 0.5;
		},
		// where a node would go among what a container holds, at a point of the diagram (DiagramERData.js)
		containIndexAt: (containerId, point, exceptId = null) => containIndexAt(canvas.current?.containPlacedGet?.(containerId), point, exceptId),
		// a label added to a line, empty, its words then open where it stands (the line selected)
		// an empty footer on a container, its words opened where they are typed, the container selected
		containFooterAdd: (nodeId) => {
			let isAdded = false;
			change(() => { isAdded = store.containFooterAdd(nodeId); });
			if (!isAdded) return false;
			if (store.selection?.nodeId !== nodeId) store.select(nodeId);
			stores.cellStore?.fieldOpen(containFooterFieldKey(nodeId), '');
			return true;
		},
		lineLabelAdd: (connectionId) => {
			let isAdded = false;
			change(() => { isAdded = store.connectionLabelAdd(connectionId); });
			if (!isAdded) return false;
			if (store.selection?.connectionId !== connectionId || store.selection?.nodeId) store.selectConnection(connectionId);
			stores.cellStore?.fieldOpen(`diagram-line-label:${connectionId}`, '');
			return true;
		},
		// a handle dropped at another place (the canvas: its part's side and place along it), one step
		handleMove: (nodeId, handleId, place) => { let isChanged = false; change(() => { isChanged = store.handleAnchorSet(nodeId, handleId, place); return isChanged; }); return isChanged; },
		stepOut: () => { store.pathUp(); if (!store.display) { focusRoot(); restReport(); } },
		clearSelection: () => { featureList.forEach(item => item.focusClear?.()); store.selectionClear(); focusRoot(); restReport(); },
		cancelCell: () => { change(() => store.cellCancel()); focusRoot(); },
		// ---- the history of the draft ----
		// the draft put back a step; the focus returns to the editor root when
		// it came from a control outside it (the bar's buttons are portaled),
		// so the next key reaches the editor
		undo: ({ isFromControl = false } = {}) => { change(() => { if (store.undo() && isFromControl) focusRoot(); }); },
		redo: ({ isFromControl = false } = {}) => { change(() => { if (store.redo() && isFromControl) focusRoot(); }); },
		// where the edit card stands: beside the principal of the path as a
		// whole (the node on the canvas, the standalone card, the label of a
		// line, or the box of its ends when it has none), never beside the row
		// or the cell within it
		anchorRectGet: () => {
			const display = store.display;
			if (!display) return null;
			// many things: beside the box of them all
			if (display.principal === 'selection') {
				const rectList = display.keyList.map(selectTargetOfKey).map(target => (target?.kind === 'node' ? canvas.current?.nodeRectGet(target.nodeId) : target?.kind === 'line' ? canvas.current?.edgeRectGet(target.connectionId) : null)).filter(Boolean);
				if (!rectList.length) return null;
				const left = Math.min(...rectList.map(rect => rect.left));
				const top = Math.min(...rectList.map(rect => rect.top));
				const right = Math.max(...rectList.map(rect => rect.right));
				const bottom = Math.max(...rectList.map(rect => rect.bottom));
				return { left, top, right, bottom, width: right - left, height: bottom - top };
			}
			if (display.nodeId) {
				const fromCanvas = canvas.current?.nodeRectGet(display.nodeId);
				if (fromCanvas) return fromCanvas;
				return root.current?.querySelector(`[data-node-id="${CSS.escape(display.nodeId)}"]`)?.getBoundingClientRect() ?? null;
			}
			return canvas.current?.edgeRectGet(display.connectionId) ?? null;
		},
		handlePositionGet: (nodeId, handleId) => canvas.current?.handlePositionGet(nodeId, handleId),
		// ---- the route of a line ----
		// where the ends of a line are as the canvas drew them, in the terms of DiagramRoute.js
		connectionEndsGet: connectionId => canvas.current?.edgeEndsGet(connectionId, store.connectionGet(connectionId)),
		// an anchor where the line passes nearest to a point (a double-click on it), or at
		// the middle of the line
		anchorAdd: (connectionId, point) => {
			const ends = canvas.current?.edgeEndsGet(connectionId, store.connectionGet(connectionId));
			if (!ends) return null;
			return store.connectionAnchorAdd(connectionId, { point: point ?? { x: (ends.sourceX + ends.targetX) / 2, y: (ends.sourceY + ends.targetY) / 2 }, ends });
		},
		anchorSelect: (connectionId, anchorId) => { store.anchorSelect(connectionId, anchorId); focusRoot(); },
		focusRoot,
		nodePositionGet: nodeId => canvas.current?.positionGet(nodeId),
		// its box as drawn ({ width, height }), or null before it is measured
		nodeSizeGet: nodeId => canvas.current?.nodeSizeGet?.(nodeId) ?? null,
		// a drag from a handle: a new line, or, when a connection at the handle
		// is selected (or the handle takes one line and has it), that line
		// detached from the handle and carried by the pointer
		connectStart: (nodeId, handleId) => {
			if (store.interaction?.type === 'reconnect') return;
			const attached = store.handleConnectionListGet(nodeId, handleId);
			const handle = store.handleGet(nodeId, handleId);
			const selected = store.selection?.nodeId === nodeId ? attached.find(item => item.connection.id === store.selection.connectionId) : undefined;
			const detach = selected ?? (handle?.attachPolicy === 'single' && attached.length ? attached[0] : undefined);
			store.interactionSet(detach
				? { type: 'detach', connectionId: detach.connection.id, role: detach.role, fromNodeId: nodeId, fromHandleId: handleId, isDone: false }
				: { type: 'connect', fromNodeId: nodeId, fromHandleId: handleId });
		},
		connectionIsValid: connection => {
			const interaction = store.interaction;
			if (!interaction) return false;
			if (interaction.type === 'connect') {
				const a = endpointOf(connection.source, connection.sourceHandle);
				const b = endpointOf(connection.target, connection.targetHandle);
				if (isPointNode(a.nodeId) || isPointNode(b.nodeId)) return false;
				return Boolean(store.connectionOrient(a, b));
			}
			const drop = dropOf(connection, { nodeId: interaction.fromNodeId, handleId: interaction.fromHandleId });
			if (isPointNode(drop.nodeId)) return false;
			return dropRoleGet(interaction.connectionId, interaction.role, drop) !== null;
		},
		connect: connection => {
			const interaction = store.interaction;
			if (!interaction) return;
			if (interaction.type === 'connect') {
				const orient = store.connectionOrient(endpointOf(connection.source, connection.sourceHandle), endpointOf(connection.target, connection.targetHandle));
				if (!orient) return;
				change(() => { const id = store.connectionCreate(orient.source, orient.target); if (id) store.selectConnection(id); });
			} else if (interaction.type === 'detach') {
				const drop = dropOf(connection, { nodeId: interaction.fromNodeId, handleId: interaction.fromHandleId });
				const role = dropRoleGet(interaction.connectionId, interaction.role, drop);
				if (role) change(() => store.connectionEndpointSet(interaction.connectionId, role, drop));
				store.interactionSet({ ...interaction, isDone: true });
			}
		},
		// pointer: where it was let go, in units of the canvas (state.to is in pixels of the pane);
		// isOutside: let go beyond the edge of the canvas
		connectEnd: (state, pointer, { isOutside = false } = {}) => {
			const interaction = store.interaction;
			if (!interaction || interaction.type === 'reconnect') return;
			const at = pointer ?? state?.to;
			// let go where nothing takes it (no handle under the pointer): the host may take it, a search of
			// what to join it to at that place (config.connectEmpty, card-diagram-impl.md#a-line-let-go-where-nothing-takes-it)
			const isLetGo = state?.to && !state.toHandle && !(interaction.type === 'detach' && interaction.isDone);
			if (isLetGo && config.connectEmpty && !isLocked) {
				const from = { nodeId: interaction.fromNodeId, handleId: interaction.fromHandleId };
				const isTaken = config.connectEmpty({ from, position: at, ...(interaction.type === 'detach' ? { connectionId: interaction.connectionId, role: interaction.role } : {}) }, editor);
				if (isTaken) { store.interactionSet(null); return; }
			}
			// a new line: the create panel there, offering what can take it; what is chosen is made there
			// and the line joined to it (DiagramConnectCreate.js). Nothing taking it, or let go beyond the
			// edge of the canvas, the line is dropped
			if (isLetGo && interaction.type === 'connect' && at) {
				const from = { nodeId: interaction.fromNodeId, handleId: interaction.fromHandleId };
				const connect = connectOf({ handle: store.handleGet(from.nodeId, from.handleId), from, position: at, fromPoint: canvas.current?.handlePositionGet(from.nodeId, from.handleId), fromNode: store.nodeGet(from.nodeId) });
				store.interactionSet(null);
				if (!isOutside && connectIsOffered(connect)) { store.selectionClear(); store.createOpen(at, { connect }); }
				return;
			}
			if (interaction.type === 'detach' && !interaction.isDone && state?.to) endFreeSet(interaction.connectionId, interaction.role, at);
			store.interactionSet(null);
		},
		// an end of a line dragged by its anchor: React Flow names the handle
		// that stays (handleType), the end moved is the other one
		reconnectStart: (edge, handleType) => {
			const role = handleType === 'target' ? 'source' : 'target';
			const connection = store.connectionGet(edge.id);
			if (!connection) return;
			const other = role === 'source' ? 'target' : 'source';
			const from = endpointIsDangling(connection[other]) ? { nodeId: pointNodeIdBuild(edge.id, other), handleId: 'end' } : connection[other];
			store.interactionSet({ type: 'reconnect', connectionId: edge.id, role, fromNodeId: from.nodeId, fromHandleId: from.handleId, isDone: false });
		},
		reconnect: (edge, connection) => {
			const interaction = store.interaction;
			if (interaction?.type !== 'reconnect') return;
			const drop = dropOf(connection, { nodeId: interaction.fromNodeId, handleId: interaction.fromHandleId });
			const role = dropRoleGet(interaction.connectionId, interaction.role, drop);
			if (role) change(() => store.connectionEndpointSet(interaction.connectionId, role, drop));
			store.interactionSet({ ...interaction, isDone: true });
		},
		reconnectEnd: (edge, handleType, state, pointer) => {
			const interaction = store.interaction;
			if (interaction?.type !== 'reconnect') return;
			if (!interaction.isDone && state?.to) endFreeSet(interaction.connectionId, interaction.role, pointer ?? state.to);
			store.interactionSet(null);
		},
		// a node dragged that is not of what is selected becomes what is selected (others selected no
		// longer move with it); one of many drags them all (CardDiagram.jsx marks them for React Flow)
		nodeDragStart: (node) => {
			const key = selectKeyOfNode(node.id);
			const isMany = node.type === 'visualizationNode' && store.selectMoveIdSet.size > 1 && store.selectMoveIdSet.has(node.id);
			if (node.type === 'visualizationNode' && !node.data?.node?.isDerived && !store.selectMoveIdSet.has(node.id)) {
				if (store.selectGestureIsAllowed(key, 'click')) editor.select(node.id); else if (store.isSelectMany) store.selectionClear();
			}
			store.interactionSet({ type: 'nodeDrag', nodeId: node.id, ...(isMany ? { isMany: true } : {}) });
		},
		// the last position change of a drag reaches the canvas store a frame
		// after the drop, so the final position is read then; the pointer is
		// where the author let go
		nodeDragStop: (node, pointer, nodeDraggedList = []) => {
			// a holder under the pointer that takes it: the node goes into it (DiagramNodeTake.js)
			const take = store.interaction?.type === 'nodeDrag' ? store.interaction.take : null;
			const isMany = store.interaction?.type === 'nodeDrag' && store.interaction.isMany;
			if (store.interaction?.type === 'nodeDrag') store.interactionSet(null);
			// many dragged together: their places written as one step, a frame after the drop (a node
			// placed by the layout keeps the place it was dragged to, as one dragged alone does)
			if (isMany && nodeDraggedList.length > 1) {
				requestAnimationFrame(() => {
					const draggedIdSet = new Set(nodeDraggedList.map(item => item.id));
					// a node lying in the body of a container (held by it, or by a group in it): in one laid out
					// freely, its place in the body (unless the container moves too: it goes with it); in
					// another, the cell it has
					const moveList = [];
					const placeInList = [];
					for (const item of nodeDraggedList) {
						if (item.type !== 'visualizationNode') continue;
						const position = canvas.current?.positionGet(item.id) ?? item.position;
						// a group around what it holds has no place of its own: what it holds is moved
						if (store.nodeIsGroup(item.id) && !store.nodeGet(item.id)?.size) continue;
						const containerId = store.holdSpaceGet(item.id);
						if (!containerId) { moveList.push({ nodeId: item.id, position }); continue; }
						const placed = canvas.current?.containPlacedGet?.(containerId);
						if (draggedIdSet.has(containerId) || placed?.direction !== CONTAIN_DIRECTION_FREE) continue;
						placeInList.push({ nodeId: item.id, position: containFreePlaceOf(placed, position, canvas.current?.nodeSizeGet?.(item.id)?.width ?? 0) });
					}
					if (!moveList.length && !placeInList.length) { canvas.current?.placeOverrideClear?.(); return; }
					// a place in a body is written even where the grid placed it until now (no position yet)
					change(() => store.stepJoin(() => {
						if (placeInList.length) store.nodeMoveList(placeInList, { isAutoWritten: true });
						if (moveList.length) store.nodeMoveList(moveList);
					}));
				});
				return;
			}
			// a node lying in the body of a container through a group, let go in that body: it stays in its
			// group, standing where it was let go
			if (take && take.reason === '' && take.isContain && take.nodeId === store.holdSpaceGet(node.id) && store.containerOfGet(node.id) !== take.nodeId) {
				requestAnimationFrame(() => {
					const placed = canvas.current?.containPlacedGet?.(take.nodeId);
					const place = containFreePlaceOf(placed, canvas.current?.positionGet(node.id) ?? node.position, canvas.current?.nodeSizeGet?.(node.id)?.width ?? 0);
					let isChanged = false;
					if (place) change(() => { isChanged = store.nodeMoveList([{ nodeId: node.id, position: place }], { isAutoWritten: true }); });
					if (!isChanged) canvas.current?.placeOverrideClear?.();
				});
				return;
			}
			// a container laid out freely: the node stands where it was let go in its body (put into it, or
			// moved inside it), its place read a frame after the drop
			if (take && take.reason === '' && take.isContain && canvas.current?.containPlacedGet?.(take.nodeId)?.direction === CONTAIN_DIRECTION_FREE) {
				requestAnimationFrame(() => {
					const placed = canvas.current?.containPlacedGet?.(take.nodeId);
					const place = containFreePlaceOf(placed, canvas.current?.positionGet(node.id) ?? node.position, canvas.current?.nodeSizeGet?.(node.id)?.width ?? 0);
					let isChanged = false;
					change(() => { isChanged = store.nodeContainSet(take.nodeId, node.id, take.index, { position: place }); });
					if (!isChanged) canvas.current?.placeOverrideClear?.();
				});
				return;
			}
			// a container: the node goes in at the place marked (also where it was: a reorder, or nothing)
			if (take && take.reason === '' && take.isContain) {
				let isChanged = false;
				change(() => { isChanged = store.nodeContainSet(take.nodeId, node.id, take.index); });
				if (!isChanged || store.containerOfGet(node.id) === take.nodeId) canvas.current?.placeOverrideClear?.();
				return;
			}
			if (take && take.reason === '') {
				const dropped = store.nodeGet(node.id);
				const answer = dropped ? nodeTakeDataGet({ store, registry: store.registry, editor, holderId: take.nodeId, dropped }) : { message: '' };
				if (answer.data) { change(() => store.nodeTake(take.nodeId, answer.data, node.id, { positionGet: editor.handlePositionGet })); return; }
				if (answer.message) store.message = answer.message;
			}
			requestAnimationFrame(() => {
				const position = canvas.current?.positionGet(node.id) ?? node.position;
				if (node.type === 'visualizationPoint') {
					// a free end dropped on a handle attaches there when the handle
					// takes it; anywhere else it stays where it was dropped
					const { connectionId, role } = node.data;
					const nearest = canvas.current?.handleNearestGet(pointer ?? position);
					const endpoint = nearest && !store.endpointAttachReasonGet(connectionId, role, nearest) ? { nodeId: nearest.nodeId, handleId: nearest.handleId } : { position: pointer ?? position };
					change(() => store.connectionEndpointSet(connectionId, role, endpoint));
					return;
				}
				// a node lying in the body of a container, let go elsewhere: out of it (and of a group in it), a
				// node of its own where it was dropped
				if (store.holdSpaceGet(node.id)) { change(() => store.nodeContainRelease(node.id, position)); return; }
				// a feature may take the drop: a node it places is moved by a parameter of its rule
				if (featureList.some(item => item.nodeDrop?.(node, position, editor))) return;
				const authored = store.nodeGet(node.id);
				if (authored?.position && authored.position !== 'auto' && !authored.isPositionLocked) change(() => store.nodeMove(node.id, position));
			});
		},
		// a draft whose structure is given has a panel only for what its host offers there
		// (an action asked for by name is opened whatever is listed: a host opening it for something, below)
		createOpen: (position, option) => { if (position && (!isFixed || option?.actionId || hasCreateOffer)) { store.selectionClear(); store.createOpen(position, option); } },
		createClose: () => { store.createClose(); focusRoot(); },
		// what the create panel took, made at its place. The panel open for a line let go there
		// (create.connect): the line is joined to what was made, in the step that made it (one undo
		// takes both); a source adding it later (a promise) has the line drawn as a step of its own
		createChoose: (entry, position) => {
			const connect = store.create?.connect ?? null;
			store.createClose();
			const idBeforeSet = connect ? new Set(store.nodes.map(node => node.id)) : null;
			const join = (answer) => {
				const target = connectAnswerOf(answer, store.nodes, idBeforeSet, connect);
				if (target) store.connectJoin(connect, target);
			};
			// an entry of a source of the host (DiagramCreatePanel.jsx): the source adds it, with the
			// commands of the store, when it has what it needs
			if (entry.source) {
				let answer;
				const fail = error => { store.message = String(error?.message ?? error); };
				try {
					change(() => store.stepJoin(() => {
						answer = entry.source.choose(entry, position, editor, connect ? { connect } : undefined);
						if (connect && !(answer && typeof answer.then === 'function')) join(answer);
					}));
				} catch (error) { fail(error); return; }
				if (answer && typeof answer.then === 'function') void answer.then(value => { if (connect) change(() => join(value)); }, fail);
				return;
			}
			change(() => store.stepJoin(() => {
				if (entry.isConnection) store.connectionCreateDangling(position);
				else if (entry.nodeComponent) store.nodeComponentAdd(entry.nodeComponent.compName, entry.nodeComponent.data, position, entry.nodeComponent.idPrefix);
				else store.nodeAdd(entry.id, position);
				if (connect) join();
			}));
		},
	} : undefined;
	// a host asks for the create panel to be opened, in the state of one of its actions
	// (config.createRequest { actionId, key }): at the middle of the canvas, once it is there
	const createRequest = config.createRequest;
	const editorRef = useRef(editor);
	editorRef.current = editor;
	// a card selected that a container holds (in the tree, by the keys): scrolled into view in its
	// container when the container cuts it (card-diagram-impl.md#a-container)
	useEffect(() => (store ? reaction(() => store.selection?.nodeId ?? null, (nodeId) => { if (nodeId) canvas.current?.containReveal?.(nodeId); }) : undefined), [store]);
	// what the host wants focused as the editor opens: the thing that was clicked to start it
	useEffect(() => {
		const wanted = config.editSelect;
		if (!wanted || !store) return;
		if (wanted.connectionId && !wanted.nodeId) store.selectConnection(wanted.connectionId);
		else if (wanted.nodeId && store.nodeGet(wanted.nodeId)) {
			store.select(wanted.nodeId, { rowId: wanted.rowId ?? null, fieldId: wanted.fieldId ?? null, propId: wanted.propId ?? null, connectionId: wanted.connectionId ?? null });
			const field = wanted.rowId ? wanted.fieldId : wanted.propId;
			// a text is typed at once; a choice opens its menu (the cell does, once it is drawn: cellOpenWanted)
			if (wanted.isCell && field && store.fieldIsEditable(wanted.nodeId, wanted.rowId ?? null, field)) {
				if (store.fieldDefinitionGet(store.nodeGet(wanted.nodeId), wanted.rowId ?? null, field)?.kind === 'enum') store.cellOpenWantedSet({ nodeId: wanted.nodeId, rowId: wanted.rowId ?? null, field });
				else store.cellStart(wanted.nodeId, wanted.rowId ?? null, field);
			}
		}
		if (!store.cell) focusRoot();
	}, []); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!createRequest?.key) return undefined;
		let frame;
		let tryCount = 0;
		const open = () => {
			const center = canvas.current?.centerGet?.();
			if (center && editorRef.current) editorRef.current.createOpen(center, { actionId: createRequest.actionId });
			else if ((tryCount += 1) < 40) frame = requestAnimationFrame(open);
		};
		frame = requestAnimationFrame(open);
		return () => cancelAnimationFrame(frame);
	}, [createRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
	// the tabs the features on here bring to the panel, and the card of what is selected on the
	// canvas for its properties column: registered while the editor is open (before the first paint,
	// so a panel kept by a host never shows a tab missing while another diagram opens)
	const featureTabKey = editor ? featureList.filter(item => item.panelTabGet).map(item => item.id).join(' ') : '';
	useLayoutEffect(() => {
		if (!panel || !featureTabKey) return undefined;
		const disposeList = featureSessionList.filter(item => item.isOn && item.panelTabGet).map(item => panel.tabRegister(item.panelTabGet(() => editorRef.current)));
		return () => disposeList.forEach(dispose => dispose());
	}, [panel, featureTabKey]); // eslint-disable-line react-hooks/exhaustive-deps
	const isEditorOpen = Boolean(editor);
	// files pasted while the pointer is over an empty place of the canvas: cards there (filesPlace).
	// Not a paste a field or a dialog takes, nor one over a card (its component's, if it takes files)
	useEffect(() => {
		if (!isEditorOpen || kind !== 'diagram') return undefined;
		const pasteHandle = (event) => {
			const point = pointerRef.current;
			if (event.defaultPrevented || !point || isInTextField(event.target) || document.querySelector(PAGE_DIALOG_SELECTOR)) return;
			const fileList = transferFileListGet(event.clipboardData);
			if (!fileList.length || !canvasPlaceIsEmpty(document.elementFromPoint(point.clientX, point.clientY))) return;
			event.preventDefault();
			filesPlaceRef.current(fileList, point);
		};
		document.addEventListener('paste', pasteHandle);
		return () => document.removeEventListener('paste', pasteHandle);
	}, [isEditorOpen, kind]);
	// the sessions given the editor, for what they are asked from outside it (a panel kept by a host)
	useLayoutEffect(() => {
		if (isEditorOpen) featureSessionList.forEach(item => item.editorAttach?.(() => editorRef.current));
	}, [isEditorOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	useLayoutEffect(() => {
		if (!panel || !isEditorOpen) return undefined;
		return panel.cardSourceRegister({
			id: 'canvas', rank: 0,
			cardGet: () => {
				const editorNow = editorRef.current;
				if (!editorNow) return null;
				if (editorNow.store.display) return { model: cardModelBuild(editorNow), editor: editorNow };
				const featureCardNow = featureSessionList.filter(item => item.isOn).map(item => item.cardGet?.(editorNow)).find(Boolean);
				if (featureCardNow) return { model: featureCardNow.model, editor: editorNow };
				// nothing selected: the card of the diagram itself (where the data of its cards lies)
				const diagramModel = diagramCardModelBuild(editorNow);
				return diagramModel ? { model: diagramModel, editor: editorNow } : null;
			},
		});
	}, [panel, isEditorOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	// the edit card of a focus of a feature (a thing that is not a node or a line), hidden like the
	// card of the path while something else is going on
	const isCardDocked = Boolean(panel?.isCardDocked);
	const cardHeadActionList = editor && !isCardDocked ? [...panelCardHeadActionListGet(panel), ...featureList.flatMap(item => item.cardHeadActionListGet?.(editor) ?? [])] : [];
	const featureCard = editor && !isCardDocked && !store.display && !store.cell && !store.interaction && !store.create && !store.removal ? featureList.map(item => item.cardGet?.(editor)).find(Boolean) ?? null : null;
	return <div ref={root} tabIndex={-1} className={`doc-vis-edit${editor ? ' is-active' : ''}${isInPopup ? ' is-popup' : ''}${editor && panelOwn?.hasTabs ? ' has-feature-panel' : ''}`} onKeyDown={keyDown} onDragOver={canvasDragOver} onDrop={canvasDrop}
		onPointerMove={event => { pointerRef.current = { clientX: event.clientX, clientY: event.clientY }; }} onPointerLeave={() => { pointerRef.current = null; }} onClick={event => {
		if (event.target === event.currentTarget || event.target.classList.contains('doc-vis-card-static')) editor?.clearSelection();
	}}>
		{result.message || reasonRefused ? <div role="alert" className="doc-edit-message doc-vis-edit-message">{result.message || reasonRefused}</div> : null}
		{store ? renderContent({ data: { ...data, source: store.rawShown, raw: store.rawShown }, editor }) : null}
		{editor && panelOwn ? <DiagramPanel panel={panelOwn} isInPopup={isInPopup} /> : null}
		<EditFloatingPanel label={config.editLabel ?? (kind === 'diagram' ? 'Diagram' : 'Table')} head={store ? <>
			<DiagramEditStatus store={store} editor={editor} isLocked={isLocked} />
			{kind === 'diagram' && editor && (!isFixed || hasCreateOffer) ? <button type="button" className="doc-button-icon" title={isFixed ? 'What can be added here (or double-click the canvas)' : 'Add a node or a connection (or double-click the canvas)'} aria-label="Add" disabled={isLocked} onClick={() => editor.createOpen(canvas.current?.centerGet())}><Plus size={14} /></button> : null}
			{kind === 'diagram' && editor && !isFixed && registry?.arrangerList?.length ? <ActionMenu label="Arrange: replaces the anchors of the lines" isLocked={isLocked} actionList={registry.arrangerList.map(arranger => ({ id: arranger.id, label: arranger.label, title: arranger.description, isDisabled: store.arrangerUnavailableIdList.includes(arranger.id) }))} onAction={arrangerId => change(() => {
				const arranger = registry.arrangerList.find(item => item.id === arrangerId);
				const geometry = diagramCanvasListGet().find(item => item.editorGet()?.store === store)?.geometryGet?.();
				const reportList = store.arrangeApply(arranger, { geometry });
				if (reportList?.length) store.message = reportList.map(item => item.message).join(' · ');
			})}><Waypoints size={14} /></ActionMenu> : null}
			{/* where the data of a new card goes (card-diagram-impl.md#cards-in-asset-items): an item the
			    diagram manages, or the diagram; a diagram managing none keeps its cards inline, and says why.
			    A host keeping no asset items at all (no assetHome: an app whose cards hold their data in its
			    drawings) has no choice to offer: nothing is drawn, the edit card of the diagram says where they go */}
			{kind === 'diagram' && editor && !isFixed && store.assetHome ? <span className="doc-vis-save-target"
				title={store.assetHome?.isAvailable ? 'Where the data of a card made from now on goes: an item this diagram manages (made on Save), or the diagram itself' : `Cards keep their data in the diagram here: ${store.assetHome?.reason || 'its host keeps no items for them.'}`}>
				<span>New cards</span>
				<ValueMenu label="Where the data of a new card goes" value={store.cardDataMode} values={['asset', 'inline']}
					valueLabels={{ asset: store.assetHome?.isAvailable ? 'Asset items' : 'Asset items (not here)', inline: 'In the diagram' }}
					isLocked={isLocked} onChange={value => change(() => store.cardDataModeSet(value))} />
			</span> : null}
			{isFromAsset ? <span className="doc-vis-save-target">
				<span>Save to</span>
				<ValueMenu label="Save to" value={store.saveTarget} values={['asset', 'inline']} valueLabels={saveTargetLabels} isLocked={isLocked || !isAllowed} onChange={value => change(() => store.saveTargetSet(value))} />
			</span> : null}
		</> : null} actions={<EditActions status={isCardItemWriting ? 'submitting' : session.status} message={session.message || store?.message} titleCancel="Cancel" isSubmitDisabled={!store || !isAllowed} onSubmit={submit} onCancel={cancel} />} />
		{/* the edit card beside what is selected: not where the host says it shows none (config.isEditCardShown
		    false, or a function of what is selected answering false: card-diagram-impl.md#a-host-without-an-edit-card) */}
		{featureCard ? <DiagramEditCard key="feature" editor={editor} onKeyDown={keyDown} card={featureCard} headActionList={cardHeadActionList} /> : editor && store.isCardShown && !isCardDocked && editCardIsShownByHost(config, store.display) ? <DiagramEditCard editor={editor} onKeyDown={keyDown} headActionList={cardHeadActionList} /> : null}
		{editor && store.removal ? <DiagramRemoveConfirm editor={editor} removal={store.removal} /> : null}
	</div>;
});
