import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { observer } from 'mobx-react-lite';
import { Expand, Link2, Pencil, Puzzle, TriangleAlert } from '../../../../main/frontend/UICommon.js';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { RegisteredComp } from '../../../../main/comp-doc/registry/RegisteredComp.jsx';
import { DocEditBlockContext, DocEditBlockFloatContext } from '../../../../main/comp-doc/edit/DocEditDocContext.js';
import { EditButtonGroup } from '../../../../main/comp-doc/edit/EditButtonGroup.jsx';
import { compDefinitionNormalize, compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import { compDefinitionGet } from '../../../../main/comp-doc/registry/comp-definition.js';
import { compEditModeListGet, compIconGet, compMetaGet } from '../../../../main/comp-doc/registry/comp-expose.js';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import { ValueMenu } from './DiagramValueControls.jsx';
import { cardCompEntryListBuild } from './CardCompEntry.js';
import { CARD_COMP_PLACE, CARD_COMP_WIDTH, cardCompIsAssetRef, cardCompPropsWithView, cardCompViewIsTile, cardCompViewListOf } from './CardCompData.js';
import { cardCompAssetEntryCreate, cardCompAssetWrite } from './CardCompAsset.js';
import { CARD_ASSET_PENDING_CREATE, cardCompCacheOf, cardCompHoldOf, cardCompPendingOf, cardCompReferenceOf, diagramAssetHomeOfPage } from './CardCompAssetHome.js';
import { assetSaveModeGet } from '../../../../main/frontend/src/store/DocAssetStore.js';
import { assetFilePendingAdd } from '../../../../main/frontend/src/lib/doc-asset-file.js';
import { cardCompIsReleasing, cardCompLetGo, cardCompNodeOfBlock } from './CardCompHold.js';
import { DiagramRenderContext } from './DiagramRender.jsx';
import { nodeSizeModeOf } from './DiagramNodeResize.js';
import { nodeOverflowWatch } from './DiagramNodeOverflow.js';
import { useScrollWheelTake, useScrollbarPointerKeep } from './CanvasWheelGuard.js';
import './CardComp.css';

// The card holding a component (card-diagram-impl.md#a-component-in-a-card): one component of the
// page, drawn as a block of a document draws it (the page's boundary RegisteredComp, placement
// commentBlock, the lang, raw and props the node writes), or none yet.
//
// In the editor of the diagram:
//   in place              a component with a mode offered in place (a mode declaring isInPlace: the
//                         Zoom cards' Fields) is drawn in it all the while, config.edit.isInPlace: a
//                         value typed where it stands at a click, each one written into the draft at
//                         once as a step of its own; no bar, no session. Its values are typed in the
//                         edit card too, when it offers them (expose.dataFields: CardCompData.js).
//                         config.edit.isSelected says whether the card is the one selected: what the
//                         component floats for itself as a whole (its +) stands on that one, so a
//                         canvas does not show the controls of every card at once
//   the card selected     a floating group over it (EditButtonGroup): a button per edit mode of its
//                         component, and the menu of its views. The component is chosen once: an
//                         empty card offers the menu of components in its body (a searchable menu:
//                         the components of the page a card may hold, CardCompEntry.js), and a card
//                         holding one keeps it (its data is that component's; a card of another
//                         component is a card of its own). A card whose component the page lacks
//                         offers another one
//   an edit mode chosen   the component is drawn with config.isEdit and config.edit, its bar in a
//                         floating area over the card (DocEditBlockFloatContext), the card taking
//                         the pointer and the keys (nodrag nopan nowheel). What it reports is its
//                         draft, kept by the session (compEditDraftSet) and written into the diagram
//                         once, one step, when the session ends: Save, or the card left (as a block of
//                         a document is saved when it is left); Cancel drops it. So whatever holds the
//                         diagram sees the data change when it is saved, never at every key typed. A
//                         double click on the component of the card selected opens its default mode
//   its data as text      the edit card of the node (contract.cardSectionListGet)
//   its view              a component drawing its blocks in views (expose.blockViewList: Code, Mdx) has
//                         its own (view= of its props, as on the marker of a block, in its edit card)
//                         and the one its reader sees it in, chosen in a menu over the card (its group;
//                         read, over its top edge while the pointer is on it), kept by the canvas and
//                         never written, until Keep this view makes it its own
//                         (card-diagram-impl.md#the-view-a-reader-sees-a-card-in)
//
// A component drawing a canvas of React Flow itself (meta.isFlowCanvas: a card diagram, its animation,
// its switch) is drawn in the card as a **tile** (its icon, its name), and its canvas in a dialog of the
// page (PanelPopup, out of the node): React Flow reads the handles of a node from everything inside it,
// so a canvas drawn in a card would give the card the handles of its own cards. A click on the tile
// opens the dialog; an edit mode chosen in the group of the card opens it too, the bar of its editor in
// the head of the dialog; closing the dialog ends the session (what it reported is in the draft).
//
// Its box, by its size mode (CARD_COMP_SIZE_MODE_LIST, read from its size): its component's own size
// (fit), or a width, a height or both given (wrap, tall, box). The component is drawn in the card's
// body; with an axis given, what it draws beyond the box scrolls by the rule of the box of a node
// (nodeOverflowWatch: more than a few pixels scroll, less is cut), the wheel taken while the body can
// still scroll (useScrollWheelTake), its scrollbar neither moving the card nor panning the canvas.
// What floats over the card (its group, the bar of an edit mode) stands outside the body, never cut.
//
// The document the component is in is the card (config.docState): while the diagram is edited, the
// card is being edited and written into the draft; while it is read, the card is what the page's
// document is, written into the block of the diagram when the page can write it (readChangeWrite of
// the canvas: a component writing its own data, as a block of a document does in reading mode; the
// document of an MDX block edited in its popup, which takes the page's one session).
//
// Data in an asset item (lang asset, card-diagram-impl.md#cards-in-asset-items): the card holds the
// reference. An item of the diagram's folder is **managed**: in the editor what its component writes
// is kept in the draft (assetPending, CardCompAssetHome.js) and drawn from there, written into the item
// by the diagram's Save; while the diagram is read, written into the item at once. An item anywhere
// else is a **link**: shown, never edited in the editor of this diagram, and drawn from the copy the
// card keeps (cache) once the item cannot be read, marked so.
//
// Files given to its component (an image pasted into an Image, files dropped on a grid: its
// fileCreateRequest) are kept with the diagram while it is edited (config.fileKeep): the card answers
// a path the page holds the file under (asset-pending:…), its Save writes the file as an item managed
// by the item of the card's data (CardCompAssetHome.js); where the diagram keeps no items, the card
// says why and the component takes none.
//
// A component holding others (expose.hold: a weekly timetable) is a holder of the diagram
// (card-diagram-impl.md#a-node-holding-others): a card dropped on it is taken (the kind's contract,
// CardCompHold.js); and while the diagram is edited the card hands it config.hold, so what it holds can
// be dragged out of it: dragMove(key, point) marks what is under the pointer and answers what letting
// go there does ({ text, isRefused }), release(key, point) lets it go there (a card of its own, or taken
// by the holder there), dragEnd() clears the mark. point: { clientX, clientY } of the screen.
//
// The component knows nothing of the diagram: it is edited as in a document. Its reports never reach
// the edit layer of the document around the diagram: the block context is cut, and the reports of
// the edit domain are answered here.
export const CardComp = observer(function CardComp({ node, editor, nodeId }) {
	const stores = useDocStores();
	const data = node.data ?? {};
	const store = editor?.store;
	const session = store?.compEdit?.nodeId === nodeId ? store.compEdit : null;
	const isSelected = Boolean(store) && store.selection?.nodeId === nodeId && !store.selection?.connectionId;
	const isFixed = Boolean(store?.isStructureFixed);
	// read by the card selected alone (its group is the only one there): a drag redraws no other card
	const isDragging = isSelected && ['nodeDrag', 'holdDrag'].includes(store?.interaction?.type);
	const [floatElement, floatElementSet] = useState(null);
	const configDoc = stores?.sourceStore?.configDoc;
	const definition = data.comp ? compDefinitionNormalize(compDefinitionGet(stores?.compById ?? {}, compIdResolve(configDoc, data.comp))) : undefined;
	const meta = definition ? compMetaGet(definition) : null;
	// its own edit modes: the built-in source of a block is the text of its data, typed in the edit card
	const editModeList = definition && !meta?.isReadOnly ? compEditModeListGet(definition).filter((mode) => mode.id !== 'source') : [];
	// the mode drawn in place while the diagram is edited, when the component offers one; not where the
	// structure is given, and not while another of its modes is open
	const modeInPlace = editModeList.find((mode) => mode.isInPlace === true) ?? null;
	const isInPlaceOffered = Boolean(editor) && !isFixed && Boolean(modeInPlace) && !session;
	const entryList = useMemo(() => (editor ? cardCompEntryListBuild({ compById: stores?.compById, configDoc }) : []), [editor, stores?.compById, configDoc]);
	// its box: its own size, or an axis given, the body then scrolling what is beyond it
	const sizeMode = nodeSizeModeOf(node);
	const bodyRef = useRef(null);
	const isBodyScrolled = sizeMode !== 'fit' && Boolean(data.comp && definition);
	useLayoutEffect(() => (isBodyScrolled ? nodeOverflowWatch(bodyRef.current) : undefined), [isBodyScrolled]);
	useScrollWheelTake(bodyRef, isBodyScrolled);
	useScrollbarPointerKeep(bodyRef, isBodyScrolled);
	const viewList = cardCompViewListOf(definition);
	const isAssetRef = cardCompIsAssetRef(data);
	// where the items of the cards lie: the editor's (its host's home); read, the diagram's own (the home its
	// host gives, else the page's for the item the diagram is read from), so a reader is told links apart too
	const diagramConfig = useContext(DiagramRenderContext)?.config;
	const homeRead = useMemo(() => diagramConfig?.assetHome ?? diagramAssetHomeOfPage({ assetStore: stores?.assetStore, assetInfo: diagramConfig?.assetInfo }),
		[diagramConfig?.assetHome, stores?.assetStore, diagramConfig?.assetInfo?.isFromAsset, diagramConfig?.assetInfo?.itemId, diagramConfig?.assetInfo?.store]); // eslint-disable-line react-hooks/exhaustive-deps
	const home = store?.assetHome ?? homeRead;
	// how the card holds its data: inline, pending (an item on Save), managed, link
	const dataHold = cardCompHoldOf(data, home);
	const referenceKey = isAssetRef ? String(data.raw ?? '') : '';
	const reference = useMemo(() => (referenceKey ? cardCompReferenceOf({ lang: 'asset', raw: referenceKey }) : null), [referenceKey]);
	const pending = cardCompPendingOf(data);
	const pendingData = pending && pending !== CARD_ASSET_PENDING_CREATE ? pending : null;
	// a link whose item cannot be read any more: the copy it keeps, drawn marked
	const readNow = reference && !pendingData ? home.textGet(reference) : null;
	const cache = cardCompCacheOf(data);
	const isGone = Boolean(reference) && readNow?.status === 'error';
	const cacheShown = isGone && cache ? cache : null;
	// a link is shown, never edited in the editor of this diagram: it is kept elsewhere
	const isLinkInEditor = Boolean(editor) && dataHold === 'link';
	// the item it names read here, as a block of a reference reads it (CompAssetHost), so the component is
	// drawn one way whatever it reads now (the item, the change waiting for Save, the copy of a link): a
	// component going from one way to another would be drawn anew mid-edit
	const readStatus = readNow?.status;
	const readVersionId = readNow?.versionId;
	useEffect(() => {
		if (reference) void stores?.assetStore?.refLoad?.(reference);
	}, [stores?.assetStore, reference, readStatus, readVersionId]);
	const isInPlace = isInPlaceOffered && dataHold !== 'link';
	const assetWrite = (payload) => cardCompAssetWrite({ assetStore: stores?.assetStore, reference: data.raw, compName: data.comp, raw: payload.raw, lang: payload.lang, versionMetadata: payload.versionMetadata });
	// the card is the document its component is in: edited while the diagram is (a diagram whose
	// structure is given changes no card); read, it is the page's document, written through the block
	// of the diagram where the page can write it
	const { readChangeWrite, canvasStore } = useContext(DiagramRenderContext) ?? {};
	// held by a container (card-diagram-impl.md#a-container): what floats for the card as a whole stands
	// beside the container, at the card's top, not over its top edge, where it would cover the title of
	// the container or the card above. The offset to the right edge of the container, in its units
	const besideLeft = editor ? canvasStore?.containHeldOf?.(nodeId)?.besideLeft ?? null : null;
	const isCardWritable = Boolean(store) && !isFixed;
	const sourcePath = stores?.docStore?.docCurrentPath ?? '';
	const docStatePage = !store && readChangeWrite ? stores?.editStore?.docStateServiceGet?.(sourcePath) : undefined;
	const docStateOwn = useMemo(() => ({
		path: sourcePath,
		mode: isCardWritable ? 'edit' : 'read',
		isEditing: isCardWritable,
		isEditAvailable: isCardWritable,
		editReason: isCardWritable ? '' : (store ? 'the structure of this diagram is given here: its cards are not changed' : 'a card of a diagram is changed in the editor of its diagram'),
	}), [sourcePath, isCardWritable, store]);
	const docState = docStatePage ?? docStateOwn;
	// a change of its data asked by the component: into the draft while the diagram is edited, else
	// into the block of the diagram (the page writes it), else refused
	// where the files given to its component go: kept with the diagram, in the editor, on a card of its own
	const fileKeep = editor && isCardWritable && dataHold !== 'link'
		? (home?.isAvailable && store.saveTarget !== 'inline'
			? { isAvailable: true, reason: '' }
			: { isAvailable: false, reason: `Files are kept as asset items of the diagram, and it keeps none here: ${home?.reason || 'it is to be saved into its document.'}` })
		: null;
	const dataChange = async (change) => {
		if (isCardWritable) { editor.change(() => store.nodeCompDataSet(nodeId, change, { groupKey: null })); return { code: 0 }; }
		if (!store && readChangeWrite && docStatePage?.isEditAvailable) return readChangeWrite((draft) => draft.nodeCompDataSet(nodeId, change, { groupKey: null }));
		return { code: -1, message: docState.editReason || 'The component of a card is changed in the editor of its diagram.' };
	};

	// a canvas of its own (meta.isFlowCanvas): a tile in the card, the canvas in a dialog, opened by a
	// click on the tile or by an edit mode chosen; the bar of its editor in the head of the dialog
	const isCanvas = meta?.isFlowCanvas === true;
	const [isCanvasOpen, isCanvasOpenSet] = useState(false);
	const [canvasFloatElement, canvasFloatElementSet] = useState(null);
	useEffect(() => { if (isCanvas && session) isCanvasOpenSet(true); }, [isCanvas, session]);

	// the card left while its component is edited: what it reported is in the draft, the session ends
	// (not while its canvas is open in its dialog: the dialog is the place it is edited in)
	// (its draft written, as a block of a document is saved when it is left)
	useEffect(() => { if (session && !isSelected && !(isCanvas && isCanvasOpen)) editor.change(() => store.compEditEnd()); }, [session, isSelected, store, isCanvas, isCanvasOpen]); // eslint-disable-line react-hooks/exhaustive-deps
	const canvasClose = () => {
		if (session) editor.change(() => store.compEditEnd());
		isCanvasOpenSet(false);
	};

	// a component whose data must be an asset item gets its item first (the card then holds the
	// reference); what kept it from being made is said in the group
	const [chooseMessage, chooseMessageSet] = useState('');
	const choose = async (compName) => {
		let entry = entryList.find((one) => one.compName === compName) ?? null;
		chooseMessageSet('');
		if (entry?.isAssetOnly) {
			const result = await cardCompAssetEntryCreate({ home: store?.assetHome, entry, compById: stores?.compById, configDoc });
			if (result.code !== 0) { chooseMessageSet(result.message); return; }
			entry = result.data.entry;
		}
		editor.change(() => store.nodeCompChoose(nodeId, entry));
	};
	// its view: its own (view= of its props, '' the component's default), and the one its reader sees it
	// in now, which is its own until the reader chooses another (the canvas keeps it, never saved: a
	// code block opened from its icon to read its lines here, and closed again). The view chosen is
	// written into the card by Keep, where the card can be written
	const viewWritten = viewList.some((view) => view.id === data.props?.view) ? data.props.view : '';
	const viewShownOwn = canvasStore?.compViewShownGet?.(nodeId);
	const viewShown = viewShownOwn ?? viewWritten;
	const isViewOwn = viewShownOwn !== undefined && viewShownOwn !== viewWritten;
	const propsShown = isViewOwn ? cardCompPropsWithView(data.props, viewShown) : data.props ?? {};
	const viewChange = (view) => {
		const props = cardCompPropsWithView(data.props, view);
		editor.change(() => store.nodeCompViewSet(nodeId, props, { isTile: cardCompViewIsTile(definition, props) }));
	};
	const viewShow = (view) => {
		if (view === viewWritten) { canvasStore.compViewShownSet(nodeId, null); return; }
		// a tile is as wide as itself; lines shown where its own view is a tile take the width of a card
		const isTileShown = cardCompViewIsTile(definition, cardCompPropsWithView(data.props, view));
		const isTileWritten = cardCompViewIsTile(definition, data.props);
		canvasStore.compViewShownSet(nodeId, view, { width: isTileShown && !isTileWritten ? 'auto' : !isTileShown && isTileWritten ? CARD_COMP_WIDTH : undefined });
	};
	const viewKeep = () => {
		viewChange(viewShown);
		canvasStore?.compViewShownSet?.(nodeId, null);
	};
	const viewLabelOf = (id) => (id ? viewList.find((view) => view.id === id)?.label ?? id : 'Default view');
	const isViewShowable = Boolean(canvasStore?.compViewShownSet);
	const viewMenu = viewList.length ? (
		<ValueMenu label={isViewShowable ? 'The view it is seen in here' : 'The view of the block'} value={isViewShowable ? viewShown : viewWritten} values={['', ...viewList.map((view) => view.id)]}
			valueLabels={Object.fromEntries(['', ...viewList.map((view) => view.id)].map((id) => [id, isViewOwn && id === viewShown ? `${viewLabelOf(id)} · only here` : isViewOwn && id === viewWritten ? `${viewLabelOf(id)} · its own` : viewLabelOf(id)]))}
			isLocked={editor?.isLocked} className="doc-card-comp-chooser is-compact" onChange={isViewShowable ? viewShow : viewChange} />
	) : null;
	// the view seen here written into the card, where it can be: seen so wherever the diagram is read
	const viewKeepButton = isViewOwn && editor && !isFixed ? (
		<button type="button" className="doc-button-dialog doc-card-comp-chooser is-compact nodrag nopan" disabled={editor.isLocked}
			title={`Make ${viewLabelOf(viewShown)} the view of the card: written into it, so it is seen so wherever the diagram is read`}
			onClick={(event) => { event.stopPropagation(); viewKeep(); }}>Keep this view</button>
	) : null;
	// the component of a card chosen once: in an empty card, or in place of one the page lacks
	const chooser = () => (
		<ValueMenu label="The component the card holds" value={data.comp ?? ''} values={['', ...entryList.map((entry) => entry.compName)]}
			valueLabels={{ '': 'None', ...Object.fromEntries(entryList.map((entry) => [entry.compName, entry.label ?? entry.compName])) }}
			isSearchable isLocked={editor?.isLocked} className="doc-card-comp-chooser" onChange={choose} />
	);

	// what the component reports: while its edit mode is open, its draft and the end of the session;
	// in the editor, a write of its data (dataReplaceRequest). Every other report of the edit domain
	// is answered here, so it never reaches the document around the diagram
	const onEventRuntime = async (type, payload = {}) => {
		// a file given to the component: held by the page until the diagram's Save writes it as an item
		if (type === 'fileCreateRequest' && fileKeep) {
			if (!fileKeep.isAvailable) return { code: -1, message: fileKeep.reason };
			if (!payload.blob) return { code: -1, message: 'fileCreateRequest needs the file itself (blob).' };
			return { code: 0, data: { path: assetFilePendingAdd(payload.blob, payload.name).path } };
		}
		// data in an item: in the editor, a managed card's change kept in the draft (written into its item
		// by the diagram's Save); a link is not changed here. Read, written into the item at once
		if (isAssetRef && editor) {
			if (dataHold === 'link' && /^edit|^dataReplaceRequest$|^blockPropSetRequest$/.test(type)) return { code: -1, message: 'This card shows an item kept elsewhere: it is changed where it is kept.' };
			const lang = pendingData?.lang || readNow?.lang || '';
			// a session keeps the draft until it ends; in place, each value reported is a step of its own
			if (type === 'editDraftChange' && session) {
				if (payload.raw !== undefined) store.compEditDraftSet({ raw: payload.raw, lang: payload.lang ?? lang }, { isAsset: true });
				return { code: 0 };
			}
			if (type === 'editDraftChange' && isInPlace) {
				if (payload.raw !== undefined) editor.change(() => store.nodeCompAssetDataSet(nodeId, { raw: payload.raw, lang: payload.lang ?? lang }, { groupKey: null }));
				return { code: 0 };
			}
			if (type === 'editSubmitRequest' && session) {
				editor.change(() => store.compEditEnd(payload.raw !== undefined ? { raw: payload.raw, lang: payload.lang ?? lang, isAsset: true } : null));
				return { code: 0 };
			}
			if (type === 'dataReplaceRequest') {
				if (payload.raw === undefined) return { code: -1, message: 'dataReplaceRequest needs its raw.' };
				if (!isCardWritable) return { code: -1, message: docState.editReason || 'The component of a card is changed in the editor of its diagram.' };
				editor.change(() => store.nodeCompAssetDataSet(nodeId, { raw: payload.raw, lang: payload.lang ?? lang }, { groupKey: null }));
				return { code: 0 };
			}
		}
		if (isAssetRef && !editor && type === 'dataReplaceRequest') {
			if (!docState.isEditAvailable || payload.raw === undefined) return { code: -1, message: docState.editReason || 'The component of a card is changed in the editor of its diagram.' };
			return assetWrite(payload);
		}
		// a session: the draft kept by it, written when it ends (compEditEnd), never at every report
		if (type === 'editDraftChange' && session) {
			store.compEditDraftSet(payload);
			return { code: 0 };
		}
		// in place: every value reported is a step of its own; there is no session to end
		if (type === 'editDraftChange' && isInPlace) {
			if (payload.raw !== undefined || payload.props !== undefined) editor.change(() => store.nodeCompDataSet(nodeId, payload, { groupKey: null }));
			return { code: 0 };
		}
		if ((type === 'editSubmitRequest' || type === 'editCancelRequest') && isInPlace) return { code: 0 };
		if (type === 'editSubmitRequest' && session) {
			editor.change(() => store.compEditEnd(payload.raw !== undefined || payload.props !== undefined || payload.lang !== undefined ? payload : null));
			return { code: 0 };
		}
		if (type === 'editCancelRequest' && session) {
			editor.change(() => store.compEditCancel());
			return { code: 0 };
		}
		if (type === 'dataReplaceRequest') {
			if (payload.raw === undefined) return { code: -1, message: 'dataReplaceRequest needs its raw.' };
			return dataChange(payload.lang === undefined ? { raw: payload.raw } : { raw: payload.raw, lang: payload.lang });
		}
		// the props of its block, as on its marker in a document (blockPropSetRequest { props }: those
		// named replace those of the same name, null or '' removes one): the title an MDX block sets
		if (type === 'blockPropSetRequest') {
			if (!payload.props || typeof payload.props !== 'object') return { code: -1, message: 'blockPropSetRequest needs its props.' };
			const props = { ...(data.props ?? {}) };
			for (const [name, value] of Object.entries(payload.props)) {
				if (value === null || value === '') delete props[name];
				else props[name] = String(value);
			}
			return dataChange({ props });
		}
		if (/^edit[A-Z]/.test(type)) return { code: -1, message: 'Not taken by a card of a card diagram.' };
		return undefined;
	};

	// what it holds dragged out of it (a component holding others, while the diagram is edited): the
	// block it lets go of, the node that block becomes, and what is under the pointer
	const isReleasing = Boolean(editor) && !isFixed && (isInPlace || Boolean(session)) && cardCompIsReleasing(store?.nodeGet(nodeId) ?? node, editor);
	const releaseOf = (key, point) => {
		const nodeNow = store.nodeGet(nodeId);
		const letGo = nodeNow ? cardCompLetGo({ node: nodeNow, editor, key }) : null;
		if (!letGo) return null;
		const released = cardCompNodeOfBlock(letGo.block, editor.compDefinitionGet(letGo.block.comp));
		const flowPoint = point ? editor.canvas.current?.screenToFlow({ x: point.clientX, y: point.clientY }) ?? null : null;
		return { ...letGo, released, flowPoint };
	};
	const hold = isReleasing ? {
		dragMove: (key, point) => {
			const release = point ? releaseOf(key, point) : null;
			let take = release?.flowPoint ? editor.nodeTakeTargetGet({ dropped: { id: '', ...release.released }, point: release.flowPoint, exceptIdList: [nodeId] }) : null;
			// a container: a card of its own in it, where its line says (card-diagram-impl.md#a-container)
			if (take?.isContain && !take.reason) take = { ...take, index: editor.containIndexAt?.(take.nodeId, release.flowPoint) ?? null };
			const before = store.interaction?.type === 'holdDrag' ? store.interaction.take ?? null : undefined;
			if (before === undefined || (before?.nodeId ?? '') !== (take?.nodeId ?? '') || (before?.reason ?? '') !== (take?.reason ?? '') || (before?.index ?? null) !== (take?.index ?? null)) store.interactionSet({ type: 'holdDrag', nodeId, take });
			if (!take) return { text: 'Let go: a card of its own here', isRefused: false };
			if (take.isContain) return { text: `Let go: a card of its own in ${store.containerNameGet?.(take.nodeId) || 'the container'}`, isRefused: false };
			const label = editor.compDefinitionGet(store.nodeGet(take.nodeId)?.data?.comp)?.expose?.meta?.label ?? take.nodeId;
			return take.reason ? { text: `${label} does not take it: ${take.reason}`, isRefused: true } : { text: `Let go: taken by ${label}`, isRefused: false };
		},
		dragEnd: () => { if (store.interaction?.type === 'holdDrag') store.interactionSet(null); },
		release: (key, point) => {
			if (store.interaction?.type === 'holdDrag') store.interactionSet(null);
			const release = releaseOf(key, point);
			if (!release?.flowPoint) return { code: -1, message: 'Nothing of it is let go there.' };
			// a card of its own: its top left corner a little before the pointer, as if held by its title
			const position = { x: release.flowPoint.x - 16, y: release.flowPoint.y - 12 };
			return editor.nodeRelease({ nodeId, holderData: release.holderData, released: release.released, point: release.flowPoint, position });
		},
	} : undefined;

	// the document it belongs to is the page's, if any: an app drawing diagrams has no document store
	// (docStore null), and the boundary reads one only when no sourcePath is given
	// what the component reads: its data; drawn from the draft while its item's change waits for Save, or
	// from the copy a link keeps once its item cannot be read (told it comes from that item, as a block of
	// a reference is: an asset-only component draws no data written inline)
	const itemRead = readNow?.status === 'done' ? readNow : null;
	const dataDrawn = reference ? pendingData ?? (itemRead ? { lang: itemRead.lang, raw: itemRead.text } : null) ?? cacheShown : null;
	const input = dataDrawn
		? { raw: dataDrawn.raw, lang: dataDrawn.lang || 'yaml', propsAuthored: propsShown }
		: { raw: data.raw ?? '', lang: data.lang ?? 'yaml', propsAuthored: propsShown };
	// what the page tells a component whose data is an item (CompAssetHost), and whether it is drawn from
	// the change waiting for Save or from the copy a link keeps
	const assetInfo = reference ? {
		isFromAsset: true,
		store: reference.store,
		itemId: reference.itemId,
		name: itemRead?.item?.name ?? '',
		versionIdRef: reference.versionId,
		versionId: itemRead?.versionId ?? '',
		versionIdHead: itemRead?.item?.versionIdHead ?? itemRead?.versionId ?? '',
		isHead: !itemRead?.item?.versionIdHead || itemRead.versionId === itemRead.item.versionIdHead,
		hash: itemRead?.version?.hash ?? '',
		saveMode: itemRead?.item ? assetSaveModeGet(itemRead.item) : undefined,
		isLocked: Boolean(itemRead?.item?.isLocked),
		versionMetadata: itemRead?.version?.metadata ?? {},
		isDraft: Boolean(pendingData),
		isCopy: !pendingData && !itemRead && Boolean(cacheShown),
	} : null;
	const configRuntime = {
		instanceId: `card-comp:${nodeId}`,
		// the node of the diagram holding it: what a component asks its holder about the card it is in
		// (an application answering what is joined to that card by its lines)
		nodeId,
		sourcePath,
		// where the block stands, as far as how it is drawn depends on it (a document says listItem,
		// inListItem): the whole of a card of a diagram, its box the card's (doc_page_impl_mdx_comp.md)
		place: CARD_COMP_PLACE,
		// which sides of the card's box are given (its size mode): a component may fill an axis given,
		// drawing itself in whatever shape the card has (Code: its lines scroll inside it)
		boxGiven: { width: sizeMode === 'wrap' || sizeMode === 'box', height: sizeMode === 'tall' || sizeMode === 'box' },
		docState,
		...(assetInfo ? { assetInfo } : {}),
		...(hold ? { hold } : {}),
		...(fileKeep ? { fileKeep } : {}),
		...(session || isInPlace ? {
			isEdit: true,
			edit: {
				modeId: session ? session.modeId : modeInPlace.id, label: meta?.label ?? data.comp, format: 'md', block: undefined, isSurfaceFloating: false,
				// in place: whether this card is the one selected (what floats for the component as a
				// whole, its +, is shown on the card selected, not on every card of the canvas at once)
				...(session ? {} : { isInPlace: true, isSelected }),
				session: { status: editor.isLocked ? 'submitting' : 'editing', message: '', textDraft: data.raw ?? '' },
				submitPrepareSet: () => () => {},
				receiverSet: () => () => {},
			},
		} : {}),
	};

	// while the diagram is edited a click on a card selects it: a link inside its component (a file to
	// download, an address) is not followed there, which would start a download or leave the editor with
	// its draft; it is followed while the diagram is read
	const linkClickHold = (event) => { if (event.target.closest?.('a[href]')) event.preventDefault(); };

	// a double click on the component of a card opens its default mode (not one kept open in place,
	// which needs none; a link is edited where it is kept): its words, lines or values are entered where
	// they stand, as a block of a document is entered by a click
	const modeDefault = editor && !isFixed && !isLinkInEditor && !session ? (editModeList.find((mode) => mode.isDefault) ?? editModeList[0] ?? null) : null;
	const bodyDoubleClick = modeDefault && !(isInPlace && modeDefault === modeInPlace) && !editor.isLocked
		? (event) => { event.stopPropagation(); store.compEditStart(nodeId, modeDefault.id); }
		: undefined;

	// the mode open in place needs no button; a link is edited where it is kept
	const actionList = (isLinkInEditor ? [] : editModeList).filter((mode) => !(isInPlace && mode === modeInPlace)).map((mode) => ({
		id: `edit-${mode.id}`,
		Icon: mode.icon ?? Pencil,
		title: `Edit it: ${mode.label}${mode.description ? ` (${mode.description})` : ''}`,
		act: () => store.compEditStart(nodeId, mode.id),
	}));

	return (
		<div className={`doc-card-comp${session ? ' is-editing nodrag nopan nowheel' : ''}${data.comp ? '' : ' is-empty'}`} data-comp={data.comp || undefined} data-size-mode={sizeMode} data-hold={dataHold}
			onClickCapture={editor ? linkClickHold : undefined}
			// the target a navigation to a use of its item looks for (the asset panel, AssetPanel.jsx usageNavigate)
			data-doc-link-target={reference?.itemId ? `asset:${reference.store}/${reference.itemId}` : undefined}>
			{/* a link: the item is kept elsewhere; once it cannot be read, the copy the card keeps, said so */}
			{dataHold === 'link' && data.comp ? (
				<span className={`doc-card-comp-link${isGone ? ' is-gone' : ''}`} role={isGone ? 'status' : undefined}
					title={isGone ? `The item ${reference?.itemId || reference?.name || ''} cannot be read (${readNow?.message || 'gone'}): ${cache ? 'drawn from the copy the card keeps' : 'the card keeps no copy of it'}` : `Shows the item ${reference?.itemId || reference?.name || ''}, kept elsewhere: changed where it is kept`}>
					<Link2 size={11} aria-hidden="true" />{isGone ? (cache ? 'Item gone: last copy' : 'Item gone') : 'Linked'}
				</span>
			) : null}
			{/* over its top edge, at the size of the screen, one row: the group of the card, then where the
			    component floats what is its own (the bar of its editor in a session; in place, what it has
			    for itself as a whole, its +), so the two never stand over each other */}
			{editor ? (
				<div className={`doc-card-comp-over nodrag nopan${besideLeft !== null ? ' is-beside' : ''}${isSelected ? ' is-over-handles' : ''}`} style={besideLeft !== null ? { left: besideLeft } : undefined}>
					{/* its group steps aside while something is dragged (a card over a holder: the mark of the
					    holder stands where the group was, DiagramNodeTake.js) */}
					{isSelected && !session && !isFixed && definition && !isDragging ? (
						<div className="doc-card-comp-bar">
							{actionList.length ? <EditButtonGroup actionList={actionList} isLocked={editor.isLocked} ariaLabel="The component of the card" /> : null}
							{viewMenu}
							{viewKeepButton}
						</div>
					) : null}
					<div ref={floatElementSet} className="doc-card-comp-float" />
				</div>
			) : viewMenu && isViewShowable && definition ? (
				// read: the view its reader sees it in, chosen over its top edge while the pointer is on it
				// (or while it is seen in another view than its own, so the way back stays in reach)
				<div className={`doc-card-comp-over is-reading nodrag nopan${isViewOwn ? ' is-view-own' : ''}`}>
					<div className="doc-card-comp-bar">{viewMenu}</div>
				</div>
			) : null}
			{data.comp && !definition ? (
				// a component the page does not have (removed, renamed, of a package not loaded): said in the
				// card at its size, its data kept (the edit card shows it), another one offered in the editor
				<div className="doc-card-comp-empty is-unknown" role="alert">
					<TriangleAlert size={14} aria-hidden="true" />
					<span>No component <strong>{data.comp}</strong> on this page</span>
					{editor && !isFixed ? chooser() : null}
				</div>
			) : data.comp && reference && !dataDrawn ? (
				// the item it names while it is read, or one that cannot be read and of which it keeps no copy
				readNow?.status === 'error' ? (
					<div className="doc-card-comp-empty is-unknown" role="alert">
						<TriangleAlert size={14} aria-hidden="true" />
						<span>The item <strong>{reference.itemId || reference.name}</strong> cannot be read: {readNow.message || 'gone'}</span>
					</div>
				) : <div className="doc-card-comp-empty" aria-busy="true"><span>Reading the item {reference.itemId || reference.name}…</span></div>
			) : data.comp && isCanvas ? (
				// the tile says the title of its block (props.title, as a block of a document has it), else the component
				<CardCompCanvas label={String(data.props?.title ?? '').trim() || (meta?.label ?? data.comp)} Icon={compIconGet(definition)} isEditor={Boolean(editor)} isOpen={isCanvasOpen} onOpen={() => isCanvasOpenSet(true)} onClose={canvasClose}
					barRef={canvasFloatElementSet}>
					<DocEditBlockContext.Provider value={null}>
						<DocEditBlockFloatContext.Provider value={canvasFloatElement}>
							<RegisteredComp compName={data.comp} placement="commentBlock"
								input={input}
								configRuntime={configRuntime} onEventRuntime={onEventRuntime} />
						</DocEditBlockFloatContext.Provider>
					</DocEditBlockContext.Provider>
				</CardCompCanvas>
			) : data.comp ? (
				<div ref={bodyRef} className="doc-card-comp-body" onDoubleClick={bodyDoubleClick}>
					<DocEditBlockContext.Provider value={null}>
						<DocEditBlockFloatContext.Provider value={floatElement}>
							<RegisteredComp compName={data.comp} placement="commentBlock"
								input={input}
								configRuntime={configRuntime} onEventRuntime={onEventRuntime} />
						</DocEditBlockFloatContext.Provider>
					</DocEditBlockContext.Provider>
				</div>
			) : (
				<div className="doc-card-comp-empty">
					<Puzzle size={16} aria-hidden="true" />
					<span>{editor ? 'No component yet' : 'An empty card'}</span>
					{editor && !isFixed ? chooser() : null}
					{chooseMessage ? <span className="doc-card-comp-message" role="alert">{chooseMessage}</span> : null}
				</div>
			)}
		</div>
	);
});

// a component drawing a canvas of React Flow itself, held by a card: the tile in the card, and the
// canvas in a dialog of the page, out of the node (a portal into the page: React Flow reads the handles
// of a node from everything inside it). Read, a click on the tile opens it; in the editor a click
// selects the card as on any card (a drag moves it), and its open button opens it. barRef: the place
// in the head of the dialog where the bar of its editor goes while an edit mode is open
function CardCompCanvas({ label, Icon, isEditor, isOpen, onOpen, onClose, barRef, children }) {
	const open = (event) => { event.stopPropagation(); onOpen(); };
	const tileContent = (
		<>
			<span className="doc-card-comp-canvas-icon" aria-hidden="true"><Icon /></span>
			<span className="doc-card-comp-canvas-label">{label}</span>
		</>
	);
	return (
		<>
			{isEditor ? (
				<div className="doc-card-comp-canvas-tile">
					{tileContent}
					<button type="button" className="doc-card-comp-canvas-open nodrag nopan" title={`Open ${label}: a canvas of its own, in a dialog`} aria-haspopup="dialog" aria-expanded={isOpen} onClick={open}>
						<Expand aria-hidden="true" />
					</button>
				</div>
			) : (
				<button type="button" className="doc-card-comp-canvas-tile" title={`${label}: a canvas of its own, opened in a dialog`} aria-haspopup="dialog" aria-expanded={isOpen} onClick={open}>
					{tileContent}
					<span className="doc-card-comp-canvas-open" aria-hidden="true"><Expand /></span>
				</button>
			)}
			{isOpen && typeof document !== 'undefined' ? createPortal(
				<PanelPopup panelId="cardCompCanvas" title={label} isOpen onClose={onClose} className="doc-card-comp-canvas-dialog" bodyClassName="doc-card-comp-canvas-body"
					headerRightContent={<span ref={barRef} className="doc-card-comp-canvas-bar doc-edit-popup" />}>
					{children}
				</PanelPopup>,
				document.body,
			) : null}
		</>
	);
}
