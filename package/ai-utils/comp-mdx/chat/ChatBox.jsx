import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { CellEdit } from '../../../../main/comp-doc/cell/CellEdit.jsx';
import { cellSurfacePointIsOn, cellSurfaceRangeRectGet, cellSurfaceRangeReplace, cellSurfaceSelectionGet, cellSurfaceSelectionSet, cellSurfaceTextRead } from '../../../../main/comp-doc/cell/cell-surface.js';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { EditSlashToggle } from '../../../../main/comp-doc/slash/EditSlashToggle.jsx';
import { cellBraceTextBuild } from '../../../../main/frontend/src/lib/doc-cell.js';
import { SLASH_MODE_PARAM } from '../../../../main/frontend/src/lib/doc-slash.js';
import { FilePlus, Paperclip, Send, Square, TextCursorInput, Trash2, X } from '../../../../main/frontend/UICommon.js';
import { ATTACH_ACCEPT_ANY, ATTACH_ACCEPT_DEFAULT, ATTACH_SIZE_MAX_DEFAULT, IMAGE_SIZE_MAX_DEFAULT, TEXT_SIZE_MAX_DEFAULT } from './chat-asset.js';
import { assetLocalKeep } from './chat-asset-local.js';
import { ASSET_PLACE_LINE, ASSET_PLACE_OVER, CHAT_TOKEN_NAME, THING_TYPE_ASSET, THING_TYPE_REFERENCE, handIsEmpty } from './chat-box-part.js';
import { chatTokenBuild } from './chat-token.jsx';
import { chatTokenPainterCreate } from './chat-token-paint.js';
import { ChatBoxStore } from './ChatBoxStore.js';
import { ChatPopover, ChatAssetTile, ChatAssetView, ChatReferenceView, assetIsTextable } from './ChatAsset.jsx';
import { aiLanguageGet, aiWord as w } from '../word/ai-word.js';
import './Chat.css';

// The chat box: where a person writes a message to a model (../../doc/README.md#the-chat-box).
//
// Its text is a cell of the cell editing kit (main/doc_page_impl_edit_cell.md), typed in the
// surface of the edit layer (CellEdit), never a text field of its own:
//
//   a thing referred to   "{{" (or /ref) and a part of its name lists what the sources of the host
//                         answer; the one chosen stands in the text as one token, {{its name}}
//   the slash             the slash of a document, with the actions of this box: /ref, and the
//                         commands of the host (/clear), each an action without a parameter
//
// THE ASSETS OF THE MESSAGE are one row over the text, whatever way they came in: a small square
// each (ChatAsset.jsx). An asset stands IN THE TEXT (a token where it was pasted or dropped: its
// label is paint on its words, chat-token-paint.js, so the line keeps its height) or WITH THE
// MESSAGE (dropped on the row, chosen with the button of the foot, put in by the host). The two are
// told apart on the square (in the color of the token, or a clip), and one is made the other from
// what is shown of it. Pointing at a square marks its token in the text, and pointing at a token
// marks its square; a press on either shows the asset, floating over the box (never under it, past
// the window), with what can be done with it. Backspace right after a token, or Delete right before
// it, takes it out whole.
//
// Enter sends, Shift + Enter breaks the line; Enter that ends a composition of an input method
// sends nothing. The typing area grows with its lines to a limit, then scrolls inside.
//
//   data.store     optional: the state of the box (ChatBoxStore), kept by whoever wants what is
//                  being written to outlive the component; its own otherwise
//   config
//     placeholder            shown while nothing is typed
//     referenceSourceList    [{ kind, label, search(queryText) -> [{ id, label, detail? }] or a promise
//                            of them }]: what can be referred to
//     commandList            [{ name, label, description, run() }]: the commands of the slash
//     tokenIdList            the token kinds of the page the box takes beside its own, by id
//                            (nav/link: /link, a document of the page; object/view: /object, an
//                            object of its registry); none when absent. such a token is handed
//                            as a thing referred to, of the kind of its token kind
//     isDisabled, disabledReason   nothing is typed or sent, and the box says why
//     isRunning              a turn runs: the send control is Stop
//     attachAccept           the mime prefixes an asset may have (['image/', 'text/']); '*': any (default)
//     isAttachOff            words alone: no asset is put in (no button for one; a file pasted or
//                            dropped is refused, and the box says so)
//     imageSizeMax           the longest edge, in pixels, a picture is kept at (1568)
//     attachSizeMax          the bytes an asset may have, a picture once it was made smaller (4 MB)
//     textSizeMax            the bytes a text file is read up to; a longer one goes as a file (256 kB)
//     actionList             what the host lets a person put in beside a file: [{ id, icon, title,
//                            isDisabled?, reason?, onPress(event) }], each a button of the foot after
//                            the one for a file (a picture of what the person looks at). the host
//                            puts what it made into the box itself (data.store: assetTake)
//     footExtra              what the host puts in the foot before the send control (the ring of the
//                            context the conversation fills: ChatContext.jsx)
//     isFocusedInitial       the box takes the focus when it is drawn
//     sourcePath             the document the box stands in, for the token kinds of the page
//   onEvent
//     ('submit', { text, partList, attachList, assetList, refList, textPartList })   the message; the
//                            box is emptied. what the page holds of its assets is kept for the page
//                            (chat-asset-local.js): the message shows them at once
//     ('stop', {})           the running turn is to stop

const LIST_EMPTY = [];
// said when a file is refused: read then, in the language shown then
const attachOffTextGet = () => w('Only words are taken here: no file and no picture.');
const SURFACE_CLASS = 'ai-chat-box-surface';

// where the caret would stand at a point of the window: a collapsed range, or null
function caretRangeAtPoint(x, y) {
	if (typeof document.caretPositionFromPoint === 'function') {
		const position = document.caretPositionFromPoint(x, y);
		if (!position?.offsetNode) return null;
		const range = document.createRange();
		range.setStart(position.offsetNode, position.offset);
		range.collapse(true);
		return range;
	}
	return document.caretRangeFromPoint?.(x, y) ?? null;
}

export const ChatBox = observer(function ChatBox({ data = {}, config = {}, onEvent }) {
	const [boxOwn] = useState(() => new ChatBoxStore());
	const box = data.store ?? boxOwn;
	const rootRef = useRef(null);
	const typingRef = useRef(null);
	const anchorRef = useRef(null);
	const fileInputRef = useRef(null);
	const dragDepthRef = useRef(0);
	// files dragged over the box, and where they would go: 'row' (with the message) | 'text' (in it)
	const [dropZone, dropZoneSet] = useState('');
	// the asset pointed at (its square, or its token in the text): its token and its square are marked
	const [hotId, hotIdSet] = useState('');
	// what is shown floating: { type: 'asset', id, element } | { type: 'reference', body } | null
	const [shown, shownSet] = useState(null);
	const [painter] = useState(chatTokenPainterCreate);
	// the typing surface is drawn once the box stands in the page. it places its caret as it is
	// drawn, which a browser does only inside the document, and a box may be drawn into a place
	// that is put into the page a moment later (a block shown in a popup). until then its text
	// stands where it will be typed, so the box has its height from the start
	const [isPlaced, isPlacedSet] = useState(false);
	useEffect(() => { isPlacedSet(true); }, []);

	const sourceList = config.referenceSourceList ?? LIST_EMPTY;
	const commandList = config.commandList ?? LIST_EMPTY;
	const acceptList = config.attachAccept?.length ? config.attachAccept : ATTACH_ACCEPT_DEFAULT;
	const isAttachOff = config.isAttachOff === true;
	const isDisabled = config.isDisabled === true;
	const isRunning = config.isRunning === true;
	box.optionSet({
		sourceList, commandList,
		option: {
			acceptList,
			sizeMax: config.attachSizeMax ?? ATTACH_SIZE_MAX_DEFAULT,
			textSizeMax: config.textSizeMax ?? TEXT_SIZE_MAX_DEFAULT,
			imageSizeMax: config.imageSizeMax ?? IMAGE_SIZE_MAX_DEFAULT,
		},
	});

	// the kind of the tokens of the box, with its slash actions: built again only when what the
	// slash lists is named otherwise (a host usually hands new lists of the same things), or when
	// the language shown changed (its words are read as it is built)
	const kindKey = JSON.stringify([aiLanguageGet(), sourceList.map((source) => [source.kind, source.label]), commandList.map((command) => [command.name, command.label, command.description])]);
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const token = useMemo(() => chatTokenBuild({ sourceList, commandList }), [kindKey]);
	const cell = useCell({ tokenList: [token], tokenIdList: config.tokenIdList ?? LIST_EMPTY, context: { box }, sourcePath: config.sourcePath, isStyled: false });
	const slashStore = cell.slash?.store;
	const isSlashOffered = Boolean(slashStore) && cell.slash.actionList.length > 0;

	const surfaceGet = () => rootRef.current?.querySelector(`.${SURFACE_CLASS}`) ?? null;
	// the tokens of the typed text that name a thing of the box
	const thingTokenListGet = (element) => cell.tokenParse(cellSurfaceTextRead(element))
		.filter((part) => part.type === 'token' && part.name === CHAT_TOKEN_NAME && box.thingGet(part.body));
	// the token of a thing of the box at a point of the window
	const thingTokenAtPoint = (point) => {
		const element = surfaceGet();
		if (!element) return undefined;
		return thingTokenListGet(element).find((part) => cellSurfacePointIsOn(element, part.start, part.end, point));
	};
	const shownList = box.assetShownList;
	// the square of an asset in the row
	const tileGet = (id) => rootRef.current?.querySelector(`.ai-chat-tile-place[data-asset-id="${CSS.escape(id)}"] > .ai-chat-tile`) ?? null;

	// the labels of the tokens, painted again when the text changed, a thing came or went, or another
	// asset is pointed at (its token drawn stronger)
	const thingCount = box.thingByBody.size + box.assetList.length;
	const shownAssetId = shown?.type === 'asset' ? shown.id : '';
	useLayoutEffect(() => {
		const element = surfaceGet();
		const hotList = [hotId, shownAssetId].filter(Boolean);
		painter.paint(element, element ? thingTokenListGet(element).map((part) => {
			const thing = box.thingGet(part.body);
			return { start: part.start, end: part.end, isHot: thing?.type === THING_TYPE_ASSET && hotList.includes(thing.asset.id) };
		}) : []);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [box.text, box.textVersion, thingCount, cell, painter, isPlaced, hotId, shownAssetId]);
	useEffect(() => () => painter.erase(), [painter]);

	// the tokens of an asset taken out of the text (it was refused, removed, put with the message)
	useEffect(() => {
		box.onTokenRemove = (body) => {
			const element = surfaceGet();
			if (!element) return;
			const partList = cell.tokenParse(cellSurfaceTextRead(element)).filter((part) => part.type === 'token' && part.name === CHAT_TOKEN_NAME && part.body === body);
			for (const part of partList.reverse()) cellSurfaceRangeReplace(element, part.start, part.end, '');
			box.textSet(cellSurfaceTextRead(element));
		};
		return () => { box.onTokenRemove = null; };
	});

	// what is shown goes when what it shows is gone (removed, its token deleted, the message sent)
	const shownThingIsGone = shown?.type === 'asset' ? !shownList.some((asset) => asset.id === shown.id)
		: shown?.type === 'reference' ? !box.thingByBody.has(shown.body) || !box.text.includes(`{{${shown.body}}}`) : false;
	useEffect(() => {
		if (shownThingIsGone) shownSet(null);
	}, [shownThingIsGone]);

	const hand = box.handGet(cell);
	// why the message cannot be sent now, '' when it can
	const sendReason = isDisabled ? (config.disabledReason || w('Nothing can be sent here now'))
		: isRunning ? w('An answer is being written: stop it, or wait for it')
		: box.isReading ? w('A file is still being read')
		: handIsEmpty(hand) ? w('Type a message first') : '';

	const submit = () => {
		if (sendReason) return;
		const handNow = box.handGet(cell);
		// the page shows what it holds of them at once, where the message names them
		for (const asset of handNow.assetList) assetLocalKeep(asset);
		shownSet(null);
		hotIdSet('');
		box.clear();
		onEvent?.('submit', handNow);
	};

	// a key or a paste of something that floats from the text (what is shown of an asset) reaches the
	// handlers of the typing area too: only those of the text itself are the box's
	const eventIsOfText = (event) => Boolean(surfaceGet()?.contains(event.target));

	// Backspace right after a token of the box, or Delete right before one, takes it out whole (a
	// typed delete: Undo brings it back). before the surface reads the key
	const keyDownCapture = (event) => {
		if (isDisabled || event.nativeEvent?.isComposing || !eventIsOfText(event)) return;
		if ((event.key !== 'Backspace' && event.key !== 'Delete') || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
		const element = surfaceGet();
		const selection = cellSurfaceSelectionGet(element);
		if (!selection?.isCollapsed) return;
		const tokenAt = thingTokenListGet(element).find((part) => (event.key === 'Backspace' ? part.end : part.start) === selection.start);
		if (!tokenAt) return;
		event.preventDefault();
		event.stopPropagation();
		cellSurfaceSelectionSet(element, tokenAt.start, tokenAt.end);
		document.execCommand('delete');
	};

	// after the surface and its slash menu took their keys (a key taken is defaultPrevented)
	const keyDown = (event) => {
		// 229: a key an input method took, Enter ending a composition among them
		if (event.defaultPrevented || event.nativeEvent?.isComposing || event.keyCode === 229 || !eventIsOfText(event)) return;
		if (event.key !== 'Enter' || event.shiftKey || event.altKey) return;
		event.preventDefault();
		// a thing is being completed and nothing is listed: Enter is the completion's, not the message's
		if (slashStore?.slash && slashStore.parsed.mode === SLASH_MODE_PARAM) return;
		submit();
	};

	// assets put in the text where the caret is: their tokens written as typed (Undo takes them out)
	const assetTokenWrite = (bodyList) => {
		if (!bodyList.length) return;
		const element = surfaceGet();
		if (!element) return;
		if (!element.contains(document.activeElement) && document.activeElement !== element) element.focus({ preventScroll: true });
		if (!cellSurfaceSelectionGet(element)) cellSurfaceSelectionSet(element, cellSurfaceTextRead(element).length);
		// a token does not run into the word before it
		const before = cellSurfaceTextRead(element).slice(0, cellSurfaceSelectionGet(element)?.start ?? 0);
		const space = before !== '' && !/\s$/.test(before) ? ' ' : '';
		document.execCommand('insertText', false, space + bodyList.map((body) => cellBraceTextBuild(body)).join(' '));
	};
	// files put in the text (pasted, dropped on it): those a text carries have their token where the
	// caret is, the others are put with the message
	const fileListIntoText = (fileList) => {
		const bodyList = [];
		for (const file of fileList) {
			const taken = box.assetTake(file, ASSET_PLACE_LINE);
			if (taken.code === 0 && taken.data.place === ASSET_PLACE_LINE) bodyList.push(taken.data.body);
		}
		assetTokenWrite(bodyList);
	};

	// an asset pasted stands in the text, where the caret is. words copied with a picture of them (a
	// table of a spreadsheet: text and html beside the picture) are pasted as the words they are
	const pasteCapture = (event) => {
		const clipboard = event.clipboardData;
		const fileList = [...(clipboard?.files ?? [])];
		if (fileList.length === 0 || isDisabled || !eventIsOfText(event)) return;
		const typeList = [...(clipboard.types ?? [])];
		if ((clipboard.getData('text/plain') ?? '') !== '' && (typeList.includes('text/html') || typeList.includes('text/rtf'))) return;
		event.preventDefault();
		event.stopPropagation();
		if (isAttachOff) {
			box.noticeSet(attachOffTextGet());
			return;
		}
		fileListIntoText(fileList);
	};

	// ---------- files dragged over the box: on the row, with the message; on the text, in it ----------
	const dragFileIs = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
	const zoneOf = (event) => (typingRef.current?.contains(event.target) ? 'text' : 'row');
	const dragEnter = (event) => {
		if (!dragFileIs(event) || isDisabled || isAttachOff) return;
		event.preventDefault();
		dragDepthRef.current += 1;
		dropZoneSet(zoneOf(event));
	};
	const dragOver = (event) => {
		if (!dragFileIs(event) || isDisabled || isAttachOff) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
		const zone = zoneOf(event);
		if (zone !== dropZone) dropZoneSet(zone);
	};
	const dragLeave = (event) => {
		if (!dragFileIs(event)) return;
		dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
		if (dragDepthRef.current === 0) dropZoneSet('');
	};
	const dropCapture = (event) => {
		if (!dragFileIs(event)) return;
		event.preventDefault();
		event.stopPropagation();
		const zone = zoneOf(event);
		dragDepthRef.current = 0;
		dropZoneSet('');
		if (isDisabled) return;
		if (isAttachOff) {
			box.noticeSet(attachOffTextGet());
			return;
		}
		const fileList = [...(event.dataTransfer.files ?? [])];
		if (zone !== 'text') {
			for (const file of fileList) box.assetTake(file, ASSET_PLACE_OVER);
			return;
		}
		// in the text: the caret where the files were let go
		const element = surfaceGet();
		const range = caretRangeAtPoint(event.clientX, event.clientY);
		if (element) {
			element.focus({ preventScroll: true });
			if (range && element.contains(range.startContainer)) {
				const selection = window.getSelection();
				selection.removeAllRanges();
				selection.addRange(range);
			} else cellSurfaceSelectionSet(element, cellSurfaceTextRead(element).length);
		}
		fileListIntoText(fileList);
	};

	// a pointer going down beside the text (the room around it) puts the caret at its end
	const typingPointerDown = (event) => {
		const element = surfaceGet();
		if (!element || isDisabled || event.button !== 0 || event.target !== event.currentTarget) return;
		event.preventDefault();
		element.focus({ preventScroll: true });
		cellSurfaceSelectionSet(element, cellSurfaceTextRead(element).length);
	};

	// pointing at the token of an asset marks its square (read once a frame)
	const pointFrameRef = useRef(0);
	const typingPointerMove = (event) => {
		const point = { clientX: event.clientX, clientY: event.clientY };
		if (pointFrameRef.current) return;
		pointFrameRef.current = requestAnimationFrame(() => {
			pointFrameRef.current = 0;
			const part = thingTokenAtPoint(point);
			const thing = part ? box.thingGet(part.body) : undefined;
			const id = thing?.type === THING_TYPE_ASSET ? thing.asset.id : '';
			hotIdSet((before) => (before === id ? before : id));
		});
	};
	useEffect(() => () => cancelAnimationFrame(pointFrameRef.current), []);

	// a press on a token of a thing shows it: an asset from its square in the row, a thing referred to
	// over its words. a press on it again (it is marked then: the cell editing kit) lets it go
	const typingClick = (event) => {
		if (isDisabled || event.button !== 0) return;
		const part = thingTokenAtPoint({ clientX: event.clientX, clientY: event.clientY });
		const thing = part ? box.thingGet(part.body) : undefined;
		if (!thing) {
			shownSet(null);
			return;
		}
		if (thing.type === THING_TYPE_ASSET) {
			if (shown?.type === 'asset' && shown.id === thing.asset.id) shownSet(null);
			else shownSet({ type: 'asset', id: thing.asset.id, element: tileGet(thing.asset.id) });
			return;
		}
		if (thing.type === THING_TYPE_REFERENCE) {
			if (shown?.type === 'reference' && shown.body === part.body) {
				shownSet(null);
				return;
			}
			// a mark over the words of the token, in the typing area: what is shown floats at it
			const element = surfaceGet();
			const typing = typingRef.current;
			const rect = cellSurfaceRangeRectGet(element, part.start, part.end);
			if (anchorRef.current && typing && rect) {
				const frame = typing.getBoundingClientRect();
				Object.assign(anchorRef.current.style, {
					left: `${rect.left - frame.left + typing.scrollLeft}px`, top: `${rect.top - frame.top + typing.scrollTop}px`,
					width: `${Math.max(1, rect.right - rect.left)}px`, height: `${Math.max(1, rect.bottom - rect.top)}px`,
				});
			}
			shownSet({ type: 'reference', body: part.body });
		}
	};

	// a press in the text is the text's to answer (typingClick: another token, the same, none)
	const typingHas = (target) => Boolean(typingRef.current?.contains(target));
	const assetOpen = (id, element) => shownSet((before) => (before?.type === 'asset' && before.id === id ? null : { type: 'asset', id, element }));
	const shownClose = (how) => {
		shownSet(null);
		// Escape and the close button leave the person typing: the focus in the text
		if (how !== 'outside') surfaceGet()?.focus({ preventScroll: true });
	};

	const hintList = isDisabled ? [] : isRunning ? [w('An answer is being written')] : [
		w('Enter sends'),
		w('Shift + Enter: new line'),
		// what the slash offers, while the switch of the page has it on
		...(isSlashOffered && slashStore.isOn && sourceList.length ? [w('{{ refers to something')] : []),
		...(isSlashOffered && slashStore.isOn ? [w('/ lists commands')] : []),
	];
	const acceptAttribute = acceptList.includes(ATTACH_ACCEPT_ANY) ? undefined : acceptList.map((accept) => (accept.endsWith('/') ? `${accept}*` : accept)).join(',');
	const isDragging = dropZone !== '';
	const isRowShown = shownList.length > 0 || isDragging;

	// what is shown floating
	let shownView = null;
	if (shown?.type === 'asset') {
		const asset = shownList.find((one) => one.id === shown.id);
		const element = shown.element?.isConnected ? shown.element : tileGet(shown.id);
		if (asset && element) {
			const isInText = box.assetInTextIs(asset.id);
			const intoTextReason = !assetIsTextable(asset) ? w('A file that is neither a picture nor a text has no place in the words: it goes with the message') : '';
			const actionList = isDisabled ? [] : [
				isInText
					? { id: 'out', label: w('Out of the text'), icon: Paperclip, title: w('Keep it with the message, its label gone from the text'), onPress: () => box.assetOutOfText(asset.id) }
					: { id: 'in', label: w('Into the text'), icon: TextCursorInput, title: w('Put its label in the text, where the caret is: the model reads it there'), reason: intoTextReason, onPress: () => assetTokenWrite([box.assetIntoText(asset.id)].filter(Boolean)) },
				{ id: 'remove', label: w('Remove'), icon: Trash2, isDanger: true, title: w('Take it out of the message'), onPress: () => box.assetRemove(asset.id) },
			];
			shownView = (
				<ChatPopover key={`asset:${asset.id}`} anchorElement={element} label={asset.name} isInsideGet={typingHas} onClose={shownClose}>
					<ChatAssetView asset={asset} url={asset.url} placeText={isInText ? w('in the text') : w('with the message')} actionList={actionList} onClose={shownClose} />
				</ChatPopover>
			);
		}
	} else if (shown?.type === 'reference' && anchorRef.current) {
		const thing = box.thingByBody.get(shown.body);
		if (thing) {
			const kindLabel = sourceList.find((source) => source.kind === thing.kind)?.label ?? '';
			shownView = (
				<ChatPopover key={`reference:${shown.body}`} anchorElement={anchorRef.current} label={thing.label} isInsideGet={typingHas} onClose={shownClose}>
					<ChatReferenceView thing={thing} kindLabel={kindLabel} onClose={shownClose} onRemove={isDisabled ? undefined : () => { box.onTokenRemove?.(shown.body); shownSet(null); }} />
				</ChatPopover>
			);
		}
	}

	return (
		<div
			ref={rootRef}
			className="ai-chat-box not-prose"
			data-disabled={isDisabled ? '' : undefined}
			data-drag-over={isDragging ? '' : undefined}
			onDragEnter={dragEnter}
			onDragOver={dragOver}
			onDragLeave={dragLeave}
			onDropCapture={dropCapture}
		>
			{isRowShown ? (
				<div className="ai-chat-box-assets" role="list" aria-label={w('In this message')} data-drop={dropZone === 'row' ? '' : undefined}>
					{shownList.map((asset) => (
						<ChatAssetTile
							key={asset.id}
							asset={asset}
							isInText={Boolean(asset.body)}
							isHot={hotId === asset.id}
							isOpen={shownAssetId === asset.id}
							isDisabled={isDisabled}
							onHover={(id) => hotIdSet(id ?? '')}
							onOpen={assetOpen}
							onRemove={box.assetRemove}
						/>
					))}
					{/* what letting go does where the files are now: said here, the text keeps its words */}
					{isDragging ? <span className="ai-chat-box-assets-drop" aria-hidden="true">{dropZone === 'row' ? w('Let go: with the message') : w('On the text: in it, where you let go · Here: with the message')}</span> : null}
				</div>
			) : null}
			{/* why something was refused: over the text, where what was refused would stand, so the text keeps its place */}
			{box.notice ? (
				<p className="ai-chat-box-notice doc-note" data-error="" role="alert">
					<span className="ai-chat-box-notice-text">{box.notice}</span>
					<button type="button" className="doc-button-icon" title={w('Dismiss')} aria-label={w('Dismiss')} onMouseDown={(event) => event.preventDefault()} onClick={() => box.noticeSet('')}>
						<X size={12} aria-hidden="true" />
					</button>
				</p>
			) : null}
			<div
				ref={typingRef}
				className="ai-chat-box-typing"
				data-drop={dropZone === 'text' ? '' : undefined}
				onKeyDownCapture={keyDownCapture}
				onKeyDown={keyDown}
				onPasteCapture={pasteCapture}
				onPointerDown={typingPointerDown}
				onPointerMove={typingPointerMove}
				onPointerLeave={() => hotIdSet('')}
				onClick={typingClick}
			>
				{isPlaced ? (
					<CellEdit
						cell={cell}
						text={box.text}
						textVersion={box.textVersion}
						className={SURFACE_CLASS}
						isLocked={isDisabled}
						isFocusedInitial={config.isFocusedInitial === true}
						ariaLabel={w('Message')}
						onTextChange={(text) => {
							box.textSet(text);
							// typed: what floats over a token is let go (the token may be gone)
							if (shown?.type === 'reference') shownSet(null);
						}}
						onSubmitRequest={submit}
					/>
				) : <div className="ai-chat-box-surface-place" aria-hidden="true">{box.text}</div>}
				{/* a box that takes nothing invites nothing: why it takes nothing is said in its foot */}
				{box.text === '' && config.placeholder && !isDisabled && dropZone !== 'text' ? <div className="ai-chat-box-placeholder" aria-hidden="true">{config.placeholder}</div> : null}
				{/* where a thing referred to stands in the text, while it is shown */}
				<span ref={anchorRef} className="ai-chat-box-anchor" aria-hidden="true" />
			</div>
			<div className="ai-chat-box-foot">
				{isAttachOff ? null : <button
					type="button"
					className="doc-button-icon ai-chat-box-attach-button"
					title={isDisabled ? (config.disabledReason || w('Nothing can be put in here now')) : w('Put a file with the message. A picture pasted or dropped into the text stands where it is put')}
					aria-label={w('Put a file with the message')}
					disabled={isDisabled}
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => fileInputRef.current?.click()}
				>
					<FilePlus size={15} aria-hidden="true" />
				</button>}
				<input
					ref={fileInputRef}
					type="file"
					multiple
					hidden
					accept={acceptAttribute}
					onChange={(event) => {
						for (const file of event.target.files ?? []) box.assetTake(file, ASSET_PLACE_OVER);
						event.target.value = '';
					}}
				/>
				{/* what the host lets a person put in beside a file */}
				{(config.actionList ?? LIST_EMPTY).map((action) => {
					const Icon = action.icon;
					const reason = isDisabled ? (config.disabledReason || w('Nothing can be put in here now')) : action.isDisabled ? (action.reason || action.title) : '';
					return (
						<button
							key={action.id}
							type="button"
							className="doc-button-icon ai-chat-box-attach-button"
							title={reason || action.title}
							aria-label={action.title}
							disabled={reason !== ''}
							onMouseDown={(event) => event.preventDefault()}
							onClick={(event) => action.onPress?.(event)}
						>
							{Icon ? <Icon size={15} aria-hidden="true" /> : null}
						</button>
					);
				})}
				{/* the switch of the slash mode of the page: pressing it leaves the focus in the text */}
				{isSlashOffered ? <span className="ai-chat-box-slash" onMouseDown={(event) => event.preventDefault()}><EditSlashToggle slash={cell.slash} isDisabled={isDisabled} /></span> : null}
				{isDisabled
					? <span className="ai-chat-box-hint ai-chat-box-reason" role="status">{config.disabledReason || w('Nothing can be sent here now')}</span>
					: <span className="ai-chat-box-hint" title={hintList.join(' · ')}>{hintList.join(' · ')}</span>}
				{config.footExtra ?? null}
				{isRunning && !isDisabled ? (
					<button
						type="button"
						className="doc-button ai-chat-box-send"
						data-danger=""
						title={w('Stop the answer being written')}
						// the focus stays in the text: what is typed next goes on there
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => onEvent?.('stop', {})}
					>
						<Square size={11} aria-hidden="true" />
						<span>{w('Stop')}</span>
					</button>
				) : (
					<button
						type="button"
						className="doc-button ai-chat-box-send"
						data-primary=""
						disabled={sendReason !== ''}
						title={sendReason || w('Send (Enter)')}
						onMouseDown={(event) => event.preventDefault()}
						onClick={submit}
					>
						<Send size={12} aria-hidden="true" />
						<span>{w('Send')}</span>
					</button>
				)}
			</div>
			{shownView}
		</div>
	);
});
