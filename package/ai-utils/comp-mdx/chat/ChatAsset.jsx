import { useEffect, useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import {
	Download, ExternalLink, FileIcon, FileText, ImageIcon, LayoutGrid, LayoutList, Link2, LoaderCircle, Paperclip, TextCursorInput, Trash2, X,
} from '../../../../main/frontend/UICommon.js';
import { ATTACH_KIND_IMAGE, ATTACH_KIND_TEXT, sizeTextGet } from './chat-asset.js';
import { ASSET_VIEW_LARGE, ASSET_VIEW_LIST, ASSET_VIEW_SQUARE, chatAssetViewStore } from './chat-asset-local.js';
import { aiWord as w } from '../word/ai-word.js';
import './Chat.css';

// The assets of a message, drawn (../../doc/README.md#assets-of-a-message): in the box being written,
// and in a message sent. Everything here is one size whatever it holds and whenever what it shows
// arrives, so nothing around it moves when a picture is read.
//
//   ChatAssetTile        an asset in the row over the text of the box: a small square (a picture as
//                        its thumbnail, a file as its kind), marked by where it stands: IN THE TEXT
//                        (its token, in the color of the token) or WITH THE MESSAGE (a clip). a press
//                        shows it (ChatPopover); pointing at it marks its token in the text
//   ChatAssetGrid        the assets of a message sent, under its words, as the person chose
//                        (chat-asset-local.js: squares, large, a list); a press shows one
//   ChatAssetViewSwitch  that choice, as a segmented control
//   ChatPopover          what is shown of one (or of anything of a chat: the context it fills): floating at
//                        what was pressed, kept in the window, closed by Escape, by its button and by a press beside it
//   ChatAssetView        what it holds: the picture (the words of a text) as large as the window
//                        lets it be, its name, kind and size, and what can be done with it
//   ChatReferenceView    the same for a thing referred to (its name, where it is)
//
// a url shown: an address, '' while it is asked for (a quiet frame of the same size), null where it is
// kept no more

// what a file is called by the end of its name, written on its square
export function assetExtensionGet(name) {
	const match = /\.([A-Za-z0-9]{1,5})$/.exec(String(name ?? ''));
	return match ? match[1].toUpperCase() : '';
}

function assetIconGet(asset) {
	if (asset?.kind === ATTACH_KIND_IMAGE) return ImageIcon;
	if (asset?.kind === ATTACH_KIND_TEXT) return FileText;
	return FileIcon;
}

// its kind, size and pixels, as one line
function assetDetailTextGet(asset) {
	const kindText = asset.kind === ATTACH_KIND_IMAGE ? w('a picture') : asset.kind === ATTACH_KIND_TEXT ? w('a text') : (asset.mime || w('a file'));
	return [
		kindText,
		asset.state === 'reading' ? w('being read…') : sizeTextGet(asset.size),
		asset.width && asset.height ? `${asset.width} × ${asset.height}` : '',
	].filter(Boolean).join(' · ');
}

// a press that must leave the focus (and the caret) where it is: the text being typed
const focusKeep = (event) => event.preventDefault();

// the inside of a square: the picture, or the kind of the file
function AssetFace({ asset, url }) {
	if (asset.state === 'reading' || url === '') return <span className="ai-chat-asset-face" data-wait=""><LoaderCircle className="doc-spin" size={14} aria-hidden="true" /></span>;
	if (asset.kind === ATTACH_KIND_IMAGE && url) return <img className="ai-chat-asset-face" src={url} alt="" decoding="async" draggable={false} />;
	const Icon = asset.kind === ATTACH_KIND_IMAGE ? ImageIcon : assetIconGet(asset);
	const extension = asset.kind === ATTACH_KIND_IMAGE ? '' : assetExtensionGet(asset.name);
	return (
		<span className="ai-chat-asset-face" data-gone={url === null && asset.kind === ATTACH_KIND_IMAGE ? '' : undefined}>
			<Icon size={15} aria-hidden="true" />
			{extension ? <span className="ai-chat-asset-ext">{extension}</span> : null}
		</span>
	);
}

// ---------- in the box ----------

export function ChatAssetTile({ asset, isInText, isHot = false, isOpen = false, isDisabled = false, onHover, onOpen, onRemove }) {
	const placeText = isInText ? w('in the text') : w('with the message');
	const title = `${asset.name} · ${placeText}${asset.state === 'reading' ? ` · ${w('being read…')}` : ''} · ${w('click to show it')}`;
	return (
		<span className="ai-chat-tile-place" role="listitem" data-asset-id={asset.id}>
			<button
				type="button"
				className="ai-chat-tile"
				data-place={isInText ? 'line' : 'over'}
				data-hot={isHot ? '' : undefined}
				data-open={isOpen ? '' : undefined}
				aria-label={`${asset.name}, ${placeText}`}
				aria-expanded={isOpen}
				title={title}
				onMouseDown={focusKeep}
				onPointerEnter={() => onHover?.(asset.id)}
				onPointerLeave={() => onHover?.(null)}
				onFocus={() => onHover?.(asset.id)}
				onBlur={() => onHover?.(null)}
				onClick={(event) => onOpen?.(asset.id, event.currentTarget)}
			>
				<AssetFace asset={asset} url={asset.url} />
				<span className="ai-chat-tile-badge" aria-hidden="true">
					{isInText ? <TextCursorInput size={9} /> : <Paperclip size={9} />}
				</span>
			</button>
			{onRemove && !isDisabled ? (
				<button
					type="button"
					className="ai-chat-tile-remove"
					title={w('Remove {name}', { name: asset.name })}
					aria-label={w('Remove {name}', { name: asset.name })}
					onMouseDown={focusKeep}
					onClick={() => onRemove(asset.id)}
				>
					<X size={9} aria-hidden="true" />
				</button>
			) : null}
		</span>
	);
}

// ---------- shown ----------

// floating at the element pressed (anchorElement), in the top layer, kept in the window
//   isInsideGet(target)   optional: a press there is the owner's to answer (what it shows from: the
//                         text holding its token), never a press beside it
export function ChatPopover({ anchorElement, onClose, isInsideGet, label = '', children }) {
	const anchorRef = useRef(anchorElement);
	anchorRef.current = anchorElement;
	const popupRef = useRef(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;
	const isInsideGetRef = useRef(isInsideGet);
	isInsideGetRef.current = isInsideGet;
	useEffect(() => {
		const keyDown = (event) => {
			if (event.key !== 'Escape' || event.defaultPrevented) return;
			event.preventDefault();
			event.stopPropagation();
			closeRef.current?.('escape');
		};
		// a press beside it closes it; one on what opened it is left to that (it opens and closes it)
		const pointerDown = (event) => {
			const target = event.target;
			if (popupRef.current?.contains(target) || anchorRef.current?.contains?.(target) || isInsideGetRef.current?.(target)) return;
			closeRef.current?.('outside');
		};
		window.addEventListener('keydown', keyDown, true);
		document.addEventListener('pointerdown', pointerDown, true);
		return () => {
			window.removeEventListener('keydown', keyDown, true);
			document.removeEventListener('pointerdown', pointerDown, true);
		};
	}, []);
	if (!anchorElement) return null;
	return (
		<AnchoredPopover anchorRef={anchorRef} className="ai-chat-asset-popup not-prose" role="dialog" aria-label={label}>
			<div ref={popupRef} className="ai-chat-asset-popup-frame">{children}</div>
		</AnchoredPopover>
	);
}

// the bytes of a data address as an address a new tab opens (a browser opens no data address)
async function openUrlGet(url) {
	if (!url.startsWith('data:')) return url;
	const blob = await (await fetch(url)).blob();
	return URL.createObjectURL(blob);
}

//   asset       { id, kind, name, mime, size, width?, height?, text?, note?, state? }
//   url         where it is shown from ('' : asked for, null: kept no more)
//   placeText   where it stands in its message ('' : not said)
//   actionList  [{ id, label, icon, title?, isDanger?, reason?, onPress }]: what can be done with it (in
//               the box: in or out of the text, removed); a message sent offers opening and saving
export function ChatAssetView({ asset, url, placeText = '', actionList = [], isSaveOffered = false, onClose }) {
	const Icon = assetIconGet(asset);
	const isWaiting = asset.state === 'reading' || url === '';
	let body;
	if (isWaiting) body = <span className="ai-chat-asset-view-wait"><LoaderCircle className="doc-spin" size={16} aria-hidden="true" />{asset.state === 'reading' ? w('being read…') : w('The picture is being read')}</span>;
	else if (asset.kind === ATTACH_KIND_IMAGE && url) {
		const ratio = asset.width && asset.height ? `${asset.width} / ${asset.height}` : undefined;
		body = <img className="ai-chat-asset-view-image" src={url} alt={asset.name} style={ratio ? { aspectRatio: ratio } : undefined} />;
	} else if (asset.kind === ATTACH_KIND_TEXT && typeof asset.text === 'string') body = <pre className="ai-chat-asset-view-text">{asset.text.length > 20000 ? `${asset.text.slice(0, 20000)}\n…` : asset.text}</pre>;
	else if (url === null) body = <span className="ai-chat-asset-view-wait">{w('{name}: kept no more where this conversation keeps its files', { name: asset.name })}</span>;
	else {
		body = (
			<span className="ai-chat-asset-view-file">
				<Icon size={28} aria-hidden="true" />
				<span>{asset.mime || w('a file')}</span>
			</span>
		);
	}
	const isShown = typeof url === 'string' && url !== '';
	return (
		<div className="ai-chat-asset-view">
			<div className="ai-chat-asset-view-head">
				<Icon className="ai-chat-asset-view-icon" size={14} aria-hidden="true" />
				<span className="ai-chat-asset-view-name" title={asset.name}>{asset.name || w('a picture')}</span>
				<button type="button" className="doc-button-icon" title={w('Close')} aria-label={w('Close')} onMouseDown={focusKeep} onClick={() => onClose?.('button')}>
					<X size={13} aria-hidden="true" />
				</button>
			</div>
			<div className="ai-chat-asset-view-body">{body}</div>
			{asset.note ? <p className="ai-chat-asset-view-note" title={w('Said to the assistant with it')}>{asset.note}</p> : null}
			<div className="ai-chat-asset-view-foot">
				<span className="ai-chat-asset-view-detail">{[assetDetailTextGet(asset), placeText].filter(Boolean).join(' · ')}</span>
				{isSaveOffered && isShown ? (
					<>
						<button
							type="button"
							className="doc-button"
							title={w('Open it in a new tab')}
							onClick={async () => {
								const opened = window.open('', '_blank');
								const address = await openUrlGet(url);
								if (opened) opened.location.href = address;
							}}
						>
							<ExternalLink size={12} aria-hidden="true" />
							<span>{w('Open')}</span>
						</button>
						<a className="doc-button" href={url} download={asset.name || true} title={w('Save it under its name')}>
							<Download size={12} aria-hidden="true" />
							<span>{w('Save')}</span>
						</a>
					</>
				) : null}
				{actionList.map((action) => {
					const ActionIcon = action.icon;
					return (
						<button
							key={action.id}
							type="button"
							className="doc-button"
							data-danger={action.isDanger ? '' : undefined}
							disabled={Boolean(action.reason)}
							title={action.reason || action.title || action.label}
							onMouseDown={focusKeep}
							onClick={action.onPress}
						>
							{ActionIcon ? <ActionIcon size={12} aria-hidden="true" /> : null}
							<span>{action.label}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}

export function ChatReferenceView({ thing, kindLabel = '', onRemove, onClose }) {
	return (
		<div className="ai-chat-asset-view" data-kind="reference">
			<div className="ai-chat-asset-view-head">
				<Link2 className="ai-chat-asset-view-icon" size={14} aria-hidden="true" />
				<span className="ai-chat-asset-view-name" title={thing.label}>{thing.label}</span>
				<button type="button" className="doc-button-icon" title={w('Close')} aria-label={w('Close')} onMouseDown={focusKeep} onClick={() => onClose?.('button')}>
					<X size={13} aria-hidden="true" />
				</button>
			</div>
			<div className="doc-fact-grid is-single">
				<div className="doc-fact"><span className="doc-fact-label">{w('Name')}</span><span className="doc-fact-value" title={thing.label}>{thing.label}</span></div>
				{kindLabel ? <div className="doc-fact"><span className="doc-fact-label">{w('Kind')}</span><span className="doc-fact-value">{kindLabel}</span></div> : null}
				{thing.detail ? <div className="doc-fact"><span className="doc-fact-label">{w('Where')}</span><span className="doc-fact-value" title={thing.detail}>{thing.detail}</span></div> : null}
			</div>
			{onRemove ? (
				<div className="ai-chat-asset-view-foot">
					<span className="ai-chat-asset-view-detail">{w('referred to in the text')}</span>
					<button type="button" className="doc-button" data-danger="" onMouseDown={focusKeep} onClick={onRemove}>
						<Trash2 size={12} aria-hidden="true" />
						<span>{w('Remove')}</span>
					</button>
				</div>
			) : null}
		</div>
	);
}

// ---------- in a message sent ----------

// one asset of a message: as large as the choice says, the same size before and after its picture
// arrives (a picture whose size is known holds its shape from the start)
function GridItem({ asset, url, view, isHot, onHover, onOpen }) {
	const title = `${asset.name || w('a picture')} · ${assetDetailTextGet(asset)} · ${w('click to show it')}`;
	const common = {
		type: 'button',
		'data-asset-id': asset.id,
		'data-hot': isHot ? '' : undefined,
		title,
		'aria-label': asset.name || w('a picture'),
		onPointerEnter: () => onHover?.(asset.id),
		onPointerLeave: () => onHover?.(null),
		onClick: (event) => onOpen?.(asset, event.currentTarget),
	};
	if (view === ASSET_VIEW_LIST || (view === ASSET_VIEW_LARGE && asset.kind !== ATTACH_KIND_IMAGE)) {
		const Icon = assetIconGet(asset);
		return (
			<button {...common} className="ai-chat-asset-chip" data-gone={url === null ? '' : undefined}>
				{asset.kind === ATTACH_KIND_IMAGE && url ? <img className="ai-chat-asset-chip-image" src={url} alt="" decoding="async" />
					: url === '' ? <LoaderCircle className="doc-spin" size={13} aria-hidden="true" />
					: <Icon size={13} aria-hidden="true" />}
				<span className="ai-chat-asset-chip-name">{asset.name || w('a picture')}</span>
				<span className="ai-chat-asset-chip-detail">{url === null ? w('kept no more') : sizeTextGet(asset.size)}</span>
			</button>
		);
	}
	if (view === ASSET_VIEW_LARGE) {
		const ratio = asset.width && asset.height ? asset.width / asset.height : 0;
		return (
			<button {...common} className="ai-chat-asset-large" style={ratio ? { '--ai-chat-ratio': ratio.toFixed(4) } : undefined}>
				{url ? <img src={url} alt="" decoding="async" />
					: url === '' ? <LoaderCircle className="doc-spin" size={16} aria-hidden="true" />
					: <span className="ai-chat-asset-large-gone"><ImageIcon size={14} aria-hidden="true" />{w('a picture, kept no more')}</span>}
			</button>
		);
	}
	return (
		<button {...common} className="ai-chat-asset-square" data-kind={asset.kind}>
			<AssetFace asset={asset} url={url} />
			{asset.kind !== ATTACH_KIND_IMAGE ? <span className="ai-chat-asset-square-name">{asset.name}</span> : null}
		</button>
	);
}

//   assetList   the assets of the message ({ id, kind, name, size, url?, width?, height?, place })
//   urlGet(asset)   where one is shown from
//   view        square | large | list
//   hotId       the asset pointed at (its label in the words, or itself)
export const ChatAssetGrid = observer(function ChatAssetGrid({ assetList, urlGet, view = ASSET_VIEW_SQUARE, hotId = '', onHover, onOpen }) {
	if (!assetList.length) return null;
	return (
		<div className="ai-chat-asset-grid" data-view={view} role="list" aria-label={w('Pictures and files of the message')}>
			{assetList.map((asset) => (
				<GridItem key={asset.id} asset={asset} url={urlGet(asset)} view={view} isHot={hotId === asset.id} onHover={onHover} onOpen={onOpen} />
			))}
		</div>
	);
});

export const ChatAssetViewSwitch = observer(function ChatAssetViewSwitch() {
	const segment = (value, Icon, label) => ({ value, labelText: <span className="ai-chat-view-seg" title={label} aria-label={label}><Icon size={11} aria-hidden="true" /></span> });
	return (
		<span className="ai-chat-view-switch" title={w('How the pictures and files of messages are shown')}>
			<SegmentedControl
				data={{
					valueSelected: chatAssetViewStore.view,
					segList: [
						segment(ASSET_VIEW_SQUARE, LayoutGrid, w('Small squares')),
						segment(ASSET_VIEW_LARGE, ImageIcon, w('Pictures large')),
						segment(ASSET_VIEW_LIST, LayoutList, w('A list of names')),
					],
				}}
				config={{ widthModeSegment: 'equal', classNameTrack: 'ai-chat-view-track' }}
				onEvent={(_type, eventData) => {
					if (eventData?.valueSelected) chatAssetViewStore.viewSet(eventData.valueSelected);
				}}
			/>
		</span>
	);
});

// whether an asset can stand in the text: a picture or a text (a file of any other kind is no part
// of a message's words)
export function assetIsTextable(asset) {
	return asset?.kind === ATTACH_KIND_IMAGE || asset?.kind === ATTACH_KIND_TEXT;
}
