import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { CellEdit } from '../../../../main/comp-doc/cell/CellEdit.jsx';
import { cellSurfaceRangeReplace, cellSurfaceSelectionGet, cellSurfaceSelectionSet, cellSurfaceTextRead } from '../../../../main/comp-doc/cell/cell-surface.js';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { EditSlashToggle } from '../../../../main/comp-doc/slash/EditSlashToggle.jsx';
import { cellBraceTextBuild } from '../../../../main/frontend/src/lib/doc-cell.js';
import { SLASH_MODE_PARAM } from '../../../../main/frontend/src/lib/doc-slash.js';
import { FilePlus, Send, Square, X } from '../../../../main/frontend/UICommon.js';
import { ATTACH_ACCEPT_ANY, ATTACH_ACCEPT_DEFAULT, ATTACH_SIZE_MAX_DEFAULT, IMAGE_SIZE_MAX_DEFAULT, TEXT_SIZE_MAX_DEFAULT } from './chat-asset.js';
import { CHAT_TOKEN_NAME, handIsEmpty } from './chat-box-part.js';
import { chatTokenBuild } from './chat-token.jsx';
import { chatTokenPainterCreate } from './chat-token-paint.js';
import { ChatBoxStore } from './ChatBoxStore.js';
import { ChatAssetChip } from './ChatChip.jsx';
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
//   an asset in the line  a picture (or a text file) pasted is a token too, written where the
//                         caret is. its label is paint on its words (chat-token-paint.js), so the
//                         line keeps its height. Backspace after it, or Delete before it, takes it
//                         out whole; a click on it marks it and shows what it is (its card)
//   an asset over the box a file dropped on the box, or chosen with its button, is a chip in a row
//                         over the text, removed by its own button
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
//     isAttachOff            words alone: no file is put over the box or in its line (no button for one;
//                            a file pasted or dropped is refused, and the box says so)
//     imageSizeMax           the longest edge, in pixels, a picture is kept at (1568)
//     attachSizeMax          the bytes an asset may have, a picture once it was made smaller (4 MB)
//     textSizeMax            the bytes a text file is read up to; a longer one goes as a file (256 kB)
//     actionList             what the host lets a person put in beside a file: [{ id, icon, title,
//                            isDisabled?, reason?, onPress(event) }], each a button of the foot after
//                            the one for a file (a picture of what the person looks at). the host
//                            puts what it made into the box itself (data.store: assetTake)
//     isFocusedInitial       the box takes the focus when it is drawn
//     sourcePath             the document the box stands in, for the token kinds of the page
//   onEvent
//     ('submit', { text, partList, attachList, refList })   the message; the box is emptied
//     ('stop', {})                                          the running turn is to stop

const LIST_EMPTY = [];
// said when a file is refused: read then, in the language shown then
const attachOffTextGet = () => w('Only words are taken here: no file and no picture.');
const SURFACE_CLASS = 'ai-chat-box-surface';

export const ChatBox = observer(function ChatBox({ data = {}, config = {}, onEvent }) {
	const [boxOwn] = useState(() => new ChatBoxStore());
	const box = data.store ?? boxOwn;
	const rootRef = useRef(null);
	const fileInputRef = useRef(null);
	const dragDepthRef = useRef(0);
	const [isDragOver, isDragOverSet] = useState(false);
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

	// the labels of the tokens, painted again when the text changed or a thing came or went
	const thingCount = box.thingByBody.size;
	useLayoutEffect(() => {
		const element = surfaceGet();
		painter.paint(element, element ? thingTokenListGet(element) : []);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [box.text, box.textVersion, thingCount, cell, painter, isPlaced]);
	useEffect(() => () => painter.erase(), [painter]);

	// an asset of the line refused after its token was written (a picture that does not read):
	// its tokens go from the text, as the box says why
	useEffect(() => {
		box.onAssetRefuse = (body) => {
			const element = surfaceGet();
			if (!element) return;
			const partList = cell.tokenParse(cellSurfaceTextRead(element)).filter((part) => part.type === 'token' && part.name === CHAT_TOKEN_NAME && part.body === body);
			for (const part of partList.reverse()) cellSurfaceRangeReplace(element, part.start, part.end, '');
			box.textSet(cellSurfaceTextRead(element));
		};
		return () => { box.onAssetRefuse = null; };
	});

	const hand = box.handGet(cell);
	// why the message cannot be sent now, '' when it can
	const sendReason = isDisabled ? (config.disabledReason || w('Nothing can be sent here now'))
		: isRunning ? w('An answer is being written: stop it, or wait for it')
		: box.isReading ? w('A file is still being read')
		: handIsEmpty(hand) ? w('Type a message first') : '';

	const submit = () => {
		if (sendReason) return;
		const handNow = box.handGet(cell);
		box.clear();
		onEvent?.('submit', handNow);
	};

	// a key or a paste of something that floats from the text (the card of a token) reaches the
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

	// an asset pasted stands in the line, where the caret is. words copied with a picture of them (a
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
		const textList = [];
		for (const file of fileList) {
			const taken = box.assetTake(file, 'line');
			if (taken.code === 0 && taken.data.place === 'line') textList.push(cellBraceTextBuild(taken.data.body));
		}
		if (textList.length) document.execCommand('insertText', false, textList.join(' '));
	};

	const dragFileIs = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
	const dragEnter = (event) => {
		if (!dragFileIs(event) || isDisabled || isAttachOff) return;
		event.preventDefault();
		dragDepthRef.current += 1;
		isDragOverSet(true);
	};
	const dragOver = (event) => {
		if (!dragFileIs(event) || isDisabled || isAttachOff) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
	};
	const dragLeave = (event) => {
		if (!dragFileIs(event)) return;
		dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
		if (dragDepthRef.current === 0) isDragOverSet(false);
	};
	// an asset dropped stands over the box
	const dropCapture = (event) => {
		if (!dragFileIs(event)) return;
		event.preventDefault();
		event.stopPropagation();
		dragDepthRef.current = 0;
		isDragOverSet(false);
		if (isDisabled) return;
		if (isAttachOff) {
			box.noticeSet(attachOffTextGet());
			return;
		}
		for (const file of event.dataTransfer.files) box.assetTake(file, 'over');
	};

	// a pointer going down beside the text (the room around it) puts the caret at its end
	const typingPointerDown = (event) => {
		const element = surfaceGet();
		if (!element || isDisabled || event.button !== 0 || event.target !== event.currentTarget) return;
		event.preventDefault();
		element.focus({ preventScroll: true });
		cellSurfaceSelectionSet(element, cellSurfaceTextRead(element).length);
	};

	const hintList = isDisabled ? [] : isRunning ? [w('An answer is being written')] : [
		w('Enter sends'),
		w('Shift + Enter: new line'),
		// what the slash offers, while the switch of the page has it on
		...(isSlashOffered && slashStore.isOn && sourceList.length ? [w('{{ refers to something')] : []),
		...(isSlashOffered && slashStore.isOn ? [w('/ lists commands')] : []),
	];
	const acceptAttribute = acceptList.includes(ATTACH_ACCEPT_ANY) ? undefined : acceptList.map((accept) => (accept.endsWith('/') ? `${accept}*` : accept)).join(',');

	return (
		<div
			ref={rootRef}
			className="ai-chat-box not-prose"
			data-disabled={isDisabled ? '' : undefined}
			data-drag-over={isDragOver ? '' : undefined}
			onDragEnter={dragEnter}
			onDragOver={dragOver}
			onDragLeave={dragLeave}
			onDropCapture={dropCapture}
		>
			{box.attachList.length ? (
				<div className="ai-chat-box-attach" role="list" aria-label={w('Put over the message')}>
					{box.attachList.map((asset) => <ChatAssetChip key={asset.id} asset={asset} onRemove={isDisabled ? undefined : () => box.attachRemove(asset.id)} />)}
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
			<div className="ai-chat-box-typing" onKeyDownCapture={keyDownCapture} onKeyDown={keyDown} onPasteCapture={pasteCapture} onPointerDown={typingPointerDown}>
				{isPlaced ? (
					<CellEdit
						cell={cell}
						text={box.text}
						textVersion={box.textVersion}
						className={SURFACE_CLASS}
						isLocked={isDisabled}
						isFocusedInitial={config.isFocusedInitial === true}
						ariaLabel={w('Message')}
						onTextChange={box.textSet}
						onSubmitRequest={submit}
					/>
				) : <div className="ai-chat-box-surface-place" aria-hidden="true">{box.text}</div>}
				{/* a box that takes nothing invites nothing: why it takes nothing is said in its foot */}
				{box.text === '' && config.placeholder && !isDisabled ? <div className="ai-chat-box-placeholder" aria-hidden="true">{config.placeholder}</div> : null}
			</div>
			<div className="ai-chat-box-foot">
				{isAttachOff ? null : <button
					type="button"
					className="doc-button-icon ai-chat-box-attach-button"
					title={isDisabled ? (config.disabledReason || w('Nothing can be put in here now')) : w('Put a file over the message. A picture pasted into the text stands in its line')}
					aria-label={w('Put a file over the message')}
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
						for (const file of event.target.files ?? []) box.assetTake(file, 'over');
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
			{isDragOver ? <div className="ai-chat-box-drop" aria-hidden="true">{w('Drop it: it stands over the message')}</div> : null}
		</div>
	);
});
