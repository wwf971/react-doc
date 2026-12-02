import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { observer } from 'mobx-react-lite';
import { Copy, Expand, Scan, X } from '../../../../../main/frontend/UICommon.js';
import { imageDataParse } from './ImageData.js';
import { ImageEdit } from './ImageEdit.jsx';
import { ImageStore } from './ImageStore.js';
import { clipboardImageFileGet, imageRawWithSourceBuild, pastedFileNameBuild, pasteTargetIsText } from './image-paste.js';
import { assetFileValueIs } from '../../../../../main/frontend/src/lib/doc-asset-file.js';
import { mediaFileCreate, mediaFileNameIsOwn, mediaFileTakeOf, mediaTransferFileListGet, mediaTransferHasFiles } from '../../media-file.js';
import '../../media-file.css';
import './Image.css';

function ImagePanZoom({ alt, sourceUrl }) {
	const viewportRef = useRef(null);
	const sizeRef = useRef(null);
	const transformRef = useRef({ scale: 1, x: 0, y: 0 });
	const dragRef = useRef(null);
	const isInteractedRef = useRef(false);
	const [transform, setTransform] = useState(transformRef.current);

	const transformSet = useCallback((value) => {
		transformRef.current = value;
		setTransform(value);
	}, []);

	const containApply = useCallback(() => {
		const viewport = viewportRef.current;
		const size = sizeRef.current;
		if (!viewport || !size) return;
		const padding = 32;
		const scale = Math.min(
			Math.max(1, viewport.clientWidth - padding * 2) / size.width,
			Math.max(1, viewport.clientHeight - padding * 2) / size.height,
		);
		transformSet({
			scale,
			x: (viewport.clientWidth - size.width * scale) / 2,
			y: (viewport.clientHeight - size.height * scale) / 2,
		});
	}, [transformSet]);

	useEffect(() => {
		const viewport = viewportRef.current;
		if (!viewport) return undefined;
		const wheelHandle = (event) => {
			const current = transformRef.current;
			const rect = viewport.getBoundingClientRect();
			const pointerX = event.clientX - rect.left;
			const pointerY = event.clientY - rect.top;
			const scale = Math.max(0.05, Math.min(16, current.scale * Math.exp(-event.deltaY * 0.0015)));
			const imageX = (pointerX - current.x) / current.scale;
			const imageY = (pointerY - current.y) / current.scale;
			isInteractedRef.current = true;
			transformSet({
				scale,
				x: pointerX - imageX * scale,
				y: pointerY - imageY * scale,
			});
			event.preventDefault();
		};
		viewport.addEventListener('wheel', wheelHandle, { passive: false });
		return () => viewport.removeEventListener('wheel', wheelHandle);
	}, [transformSet]);

	useEffect(() => {
		const viewport = viewportRef.current;
		if (!viewport || typeof ResizeObserver === 'undefined') return undefined;
		const observer = new ResizeObserver(() => {
			if (!isInteractedRef.current) containApply();
		});
		observer.observe(viewport);
		return () => observer.disconnect();
	}, [containApply]);

	return (
		<div
			ref={viewportRef}
			className="doc-image-pan-viewport"
			onDoubleClick={() => {
				isInteractedRef.current = false;
				containApply();
			}}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				const current = transformRef.current;
				dragRef.current = {
					pointerId: event.pointerId,
					pointerX: event.clientX,
					pointerY: event.clientY,
					scale: current.scale,
					x: current.x,
					y: current.y,
				};
				event.currentTarget.setPointerCapture(event.pointerId);
			}}
			onPointerMove={(event) => {
				const drag = dragRef.current;
				if (drag?.pointerId !== event.pointerId) return;
				isInteractedRef.current = true;
				transformSet({
					scale: drag.scale,
					x: drag.x + event.clientX - drag.pointerX,
					y: drag.y + event.clientY - drag.pointerY,
				});
			}}
			onPointerUp={(event) => {
				if (dragRef.current?.pointerId !== event.pointerId) return;
				dragRef.current = null;
				if (event.currentTarget.hasPointerCapture(event.pointerId)) {
					event.currentTarget.releasePointerCapture(event.pointerId);
				}
			}}
			onPointerCancel={() => { dragRef.current = null; }}
		>
			<img
				className="doc-image-pan-content"
				src={sourceUrl}
				alt={alt}
				draggable="false"
				onLoad={(event) => {
					sizeRef.current = {
						height: event.currentTarget.naturalHeight,
						width: event.currentTarget.naturalWidth,
					};
					isInteractedRef.current = false;
					containApply();
				}}
				style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}
			/>
		</div>
	);
}

// in edit mode (config.isEdit, set by the edit layer) ImageEdit edits the
// caption in place and the other yaml fields in a floating panel; the image
// in the flow is the same ImageRender. 'fields' is the one edit mode Image
// exposes (image-expose.js), so config.edit.modeId needs no branching here.
//
// onSourcePaste(sourcePath): given by an editor that holds this image in
// its draft (ImageGridEdit), so a pasted image goes to the draft instead
// of the block being rewritten (see ImageRender). isDropOwn: false where
// what holds the image takes the files dropped on it (a slot of a grid:
// the grid adds them all).
function Image({ data = {}, config = {}, onEvent, onSourcePaste, isDropOwn = true }) {
	if (config.isEdit) return <ImageEdit data={data} config={config} onEvent={onEvent} />;
	try {
		return <ImageRender data={imageDataParse(data)} config={config} onEvent={onEvent} onSourcePaste={onSourcePaste} isDropOwn={isDropOwn} />;
	} catch (error) {
		return (
			<div className="doc-image-error" role="alert">
				Failed to render image: {String(error?.message ?? error)}
			</div>
		);
	}
}

// captionRender(caption): the editor passes it to put an editable value into
// the figcaption, which is then shown even while the caption is empty.
// onSourcePaste(sourcePath): the editor passes it to take the source of a
// pasted image into its draft instead of the block being rewritten.
//
// an Image without src is the empty state (the state a new block is created
// in): a placeholder that takes a pasted image. a paste anywhere on the page
// while the pointer is over the image (or while the placeholder has focus),
// or an image file dropped on it, is given to whoever holds the data
// (fileCreateRequest: a file of the source, into the component config
// FileStoreDir, or a folder chosen in the location prompt when "choose
// folder" is on; or kept with the card of a diagram, config.fileKeep,
// media-file.js) and set as the source (dataReplaceRequest). over an
// existing image the paste asks first when PasteReplaceConfirmIsOn
// (image-req.md#paste). both need the data to be writable: the document in
// edit mode (config.blockIndex) and its source writable, or a holder keeping
// the files. a src naming a file of the asset service layer
// (asset:local/{itemId}) is drawn once the page has read it.
const ImageRender = observer(function ImageRender({ data, config, onEvent, captionRender, onSourcePaste, isDropOwn = true }) {
	const source = String(data.src ?? data.source ?? '').trim();
	const sourceUrl = config.assetUrlGet?.(source) ?? source;
	const alt = String(data.alt ?? data.caption ?? '');
	const displayModeAuthored = config.displayMode ?? data.displayMode;
	const displayModeDefault = ['fill', 'contain-auto'].includes(displayModeAuthored) ? displayModeAuthored : 'contain';
	const [store] = useState(() => new ImageStore(displayModeDefault));
	const titleId = useId();
	const width = sizeCssGet(config.width ?? data.width ?? data.maxWidth) ?? '100%';
	const height = sizeCssGet(config.height ?? data.height) ?? 'auto';
	const elementRef = useRef(null);
	const pointLastRef = useRef(undefined);
	const pasteHandleRef = useRef(null);
	const fileTake = mediaFileTakeOf(config, { hasDraft: typeof onSourcePaste === 'function' });
	const isPasteAvailable = fileTake.isAvailable;
	const fileStoreDir = String(config.compConfig?.FileStoreDir ?? '');
	const isReplaceConfirmOn = config.compConfig?.PasteReplaceConfirmIsOn !== false;

	useEffect(() => {
		if (!store.isExpanded) return undefined;
		const keyDownHandle = (event) => {
			if (event.key === 'Escape') void isExpandedSet(false);
		};
		window.addEventListener('keydown', keyDownHandle);
		return () => window.removeEventListener('keydown', keyDownHandle);
	}, [store.isExpanded]);

	// the file is given to whoever holds the data (the doc page source service layer, or the card
	// keeping it), then the block (or the editor's draft) takes the new source. A file dropped
	// keeps its own name; one pasted is named by the moment of the paste
	const pasteApply = async (file) => {
		store.pastePendingSet(undefined);
		store.pasteStatusSet('submitting');
		const resultFile = await mediaFileCreate(onEvent, file, {
			name: mediaFileNameIsOwn(file) ? file.name : pastedFileNameBuild(file),
			dirPath: fileStoreDir,
			isLocationCustom: store.isLocationCustom,
			anchorElement: elementRef.current,
			point: pointLastRef.current,
		});
		if (resultFile.code !== 0) {
			store.pasteStatusSet('error', resultFile.message || 'The pasted image was not written as a file.');
			return;
		}
		const sourcePath = resultFile.path;
		if (onSourcePaste) {
			onSourcePaste(sourcePath);
			store.pasteStatusSet('idle');
			return;
		}
		const resultData = await onEvent?.('dataReplaceRequest', { raw: imageRawWithSourceBuild(data, sourcePath) });
		if (resultData?.code !== 0) {
			store.pasteStatusSet('error', resultData?.message || `The image was not set; the file is at ${sourcePath}.`);
			return;
		}
		store.pasteStatusSet('idle');
	};

	const pasteHandle = (file) => {
		if (!isPasteAvailable || store.pasteStatus === 'submitting') return;
		if (source && isReplaceConfirmOn) {
			store.pastePendingSet({ file });
			return;
		}
		void pasteApply(file);
	};
	pasteHandleRef.current = pasteHandle;

	// a paste anywhere on the page targets the image under the pointer,
	// unless a text field has it (the browser then pastes into the field)
	useEffect(() => {
		if (!store.isHovered || !isPasteAvailable) return undefined;
		const pasteWindowHandle = (event) => {
			if (event.defaultPrevented || pasteTargetIsText(event.target)) return;
			const file = clipboardImageFileGet(event.clipboardData);
			if (!file) return;
			event.preventDefault();
			pasteHandleRef.current?.(file);
		};
		window.addEventListener('paste', pasteWindowHandle);
		return () => window.removeEventListener('paste', pasteWindowHandle);
	}, [store.isHovered, isPasteAvailable]);

	// an image file dropped on it: taken as a pasted one (never by what stands under it: a canvas)
	const dropProps = isPasteAvailable && isDropOwn ? {
		onDragOver: (event) => {
			if (!mediaTransferHasFiles(event.dataTransfer)) return;
			event.preventDefault();
			event.stopPropagation();
			event.dataTransfer.dropEffect = 'copy';
			store.dropOverSet(true);
		},
		onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) store.dropOverSet(false); },
		onDrop: (event) => {
			if (!mediaTransferHasFiles(event.dataTransfer)) return;
			event.preventDefault();
			event.stopPropagation();
			store.dropOverSet(false);
			pointLastRef.current = { clientX: event.clientX, clientY: event.clientY };
			const file = mediaTransferFileListGet(event.dataTransfer, ['image/*'])[0];
			if (file) pasteHandle(file);
			else store.pasteStatusSet('error', 'Only an image file is taken here.');
		},
	} : {};
	const pointerProps = {
		ref: elementRef,
		onPointerEnter: () => store.hoveredSet(true),
		onPointerLeave: () => store.hoveredSet(false),
		onPointerMove: (event) => { pointLastRef.current = { clientX: event.clientX, clientY: event.clientY }; },
		...dropProps,
	};

	// what a replacement does to the data: an asset-aware component knows
	// whether its data is an asset (config.assetInfo,
	// doc_page_impl_mdx_comp.md#component-awareness)
	const assetInfo = config.assetInfo;
	const replaceNote = assetInfo?.isFromAsset
		? `The data is asset "${assetInfo.name || assetInfo.itemId}": the paste ${assetInfo.saveMode === 'newVersion' ? 'adds a version' : 'replaces its head version in place'}.`
		: '';

	// the floating controls of the paste flow: the confirmation over an
	// existing image, the status, the failure
	const pasteControls = (
		<>
			{store.pastePending ? (
				<div className="doc-image-paste-confirm not-prose" role="alertdialog" aria-label="Replace the image">
					<span>Replace this image with the pasted one?{replaceNote ? ` ${replaceNote}` : ''}</span>
					<button type="button" className="doc-image-paste-button" onClick={() => void pasteApply(store.pastePending.file)}>Replace</button>
					<button type="button" className="doc-image-paste-button" onClick={() => store.pastePendingSet(undefined)}>Cancel</button>
				</div>
			) : null}
			{store.pasteStatus === 'submitting' ? (
				<span className="doc-image-paste-status not-prose" role="status">Saving the pasted image…</span>
			) : null}
			{store.pasteStatus === 'error' ? (
				<span className="doc-image-paste-status is-error not-prose" role="alert">
					<span>{store.pasteMessage}</span>
					<button type="button" className="doc-image-paste-button" aria-label="Dismiss" onClick={() => store.pasteStatusSet('idle')}>
						<X size={12} aria-hidden="true" />
					</button>
				</span>
			) : null}
		</>
	);

	const isExpandedSet = async (isExpanded) => {
		const result = await onEvent?.('expandChangeRequest', { isExpanded });
		if (result?.code !== 0) store.expandedSet(isExpanded);
	};

	const displayModeToggle = async () => {
		const displayModeContain = displayModeDefault === 'contain-auto' ? 'contain-auto' : 'contain';
		const displayMode = store.displayMode === 'fill' ? displayModeContain : 'fill';
		const result = await onEvent?.('displayModeChangeRequest', { displayMode });
		if (result?.code !== 0) store.displayModeSet(displayMode);
	};

	const imageCopy = async () => {
		const result = await onEvent?.('copyRequest', { source, sourceUrl });
		if (result?.code === 0) return;
		try {
			const blob = await imagePngBlobGet(sourceUrl);
			if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
				throw new Error('Image clipboard is not available.');
			}
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
			store.copyStatusSet('copied');
		} catch {
			store.copyStatusSet('failed');
		}
	};

	const styleArea = { '--doc-image-width': width, '--doc-image-height': height };
	const captionElement = captionRender
		? <figcaption>{captionRender(data.caption ?? '')}</figcaption>
		: data.caption ? <figcaption>{data.caption}</figcaption> : null;

	if (!source) {
		return (
			<figure className={`doc-image is-empty${store.isDropOver ? ' doc-media-drop-over' : ''}`} style={styleArea} {...pointerProps}>
				<div className="doc-image-body">
					<div
						className="doc-image-empty"
						tabIndex={isPasteAvailable ? 0 : undefined}
						onPaste={(event) => {
							const file = clipboardImageFileGet(event.clipboardData);
							if (!file) return;
							event.preventDefault();
							pasteHandle(file);
						}}
					>
						<span className="doc-image-empty-title">No image</span>
						{isPasteAvailable && fileTake.isKept ? (
							// kept by the holder (a card of a diagram): no folder of the source to choose
							<span className="doc-image-empty-hint">Paste an image (Ctrl/⌘+V) or drop one here</span>
						) : isPasteAvailable ? (
							<>
								<span className="doc-image-empty-hint">
									{onSourcePaste ? 'Set src in the panel, or paste an image (Ctrl/⌘+V)' : 'Paste an image (Ctrl/⌘+V) to set it'}
								</span>
								<span className="doc-image-empty-folder">
									<span>into {store.isLocationCustom ? 'a folder you choose' : fileStoreDir || 'a folder you choose'}</span>
									<button
										type="button"
										className="doc-image-paste-button"
										aria-pressed={store.isLocationCustom}
										title="Choose the folder when pasting"
										onClick={() => store.locationCustomToggle()}
									>
										choose folder
									</button>
								</span>
							</>
						) : null}
					</div>
					{pasteControls}
				</div>
				{captionElement}
			</figure>
		);
	}

	// a file of the asset service layer the page is still reading (a host fetching its bytes)
	if (!sourceUrl && assetFileValueIs(source)) {
		return (
			<figure className="doc-image is-empty" style={styleArea} {...pointerProps} aria-busy="true">
				<div className="doc-image-body">
					<div className="doc-image-empty"><span className="doc-image-empty-hint">Reading the image…</span></div>
				</div>
				{captionElement}
			</figure>
		);
	}

	if (!sourceUrl) {
		return (
		<div className="doc-image-error" role="alert">
			Image source could not be resolved.
		</div>
		);
	}

	const copyLabel = store.copyStatus === 'copied'
		? 'コピーしました'
		: store.copyStatus === 'failed'
			? 'コピーできませんでした'
			: '画像をコピー';
	const displayModeLabel = store.displayMode === 'fill' ? 'Contain 表示に切り替え' : 'Fill 表示に切り替え';
	const popup = store.isExpanded && typeof document !== 'undefined' ? createPortal(
		<div className="doc-image-overlay" onMouseDown={() => void isExpandedSet(false)}>
			<section
				className="doc-image-popup"
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				onMouseDown={(event) => event.stopPropagation()}
			>
				<header className="doc-image-popup-header">
					<h2 id={titleId}>{data.caption || alt || 'Image'}</h2>
					<button type="button" title="拡大表示を閉じる" aria-label="拡大表示を閉じる" onClick={() => void isExpandedSet(false)}>
						<X size={18} />
					</button>
				</header>
				<div className="doc-image-popup-content">
					<ImagePanZoom alt={alt} sourceUrl={sourceUrl} />
				</div>
			</section>
		</div>,
		document.body,
	) : null;

	return (
		<figure
			className={`doc-image is-${store.displayMode}${store.isDropOver ? ' doc-media-drop-over' : ''}`}
			style={styleArea}
			{...pointerProps}
		>
			<div className="doc-image-body">
				{pasteControls}
				<div className="doc-image-toolbar">
					<button type="button" title={displayModeLabel} aria-label={displayModeLabel} aria-pressed={store.displayMode !== 'fill'} onClick={() => void displayModeToggle()}>
						<Scan size={17} />
					</button>
					<button type="button" title={copyLabel} aria-label={copyLabel} onClick={() => void imageCopy()}>
						<Copy size={17} />
					</button>
					<button type="button" title="画像を拡大表示" aria-label="画像を拡大表示" onClick={() => void isExpandedSet(true)}>
						<Expand size={17} />
					</button>
				</div>
				<div className="doc-image-viewport">
					<img src={sourceUrl} alt={alt} loading="lazy" decoding="async" />
				</div>
			</div>
			{captionElement}
			{popup}
		</figure>
	);
});

function sizeCssGet(value) {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'number') return value > 0 ? `${value}px` : undefined;
	const valueTrimmed = String(value).trim();
	if (/^\d+(?:\.\d+)?$/.test(valueTrimmed)) return `${valueTrimmed}px`;
	if (/^\d+(?:\.\d+)?(?:px|rem|em|vw|%)$/.test(valueTrimmed)) return valueTrimmed;
	return undefined;
}

async function imagePngBlobGet(sourceUrl) {
	const response = await fetch(sourceUrl);
	if (!response.ok) throw new Error(`Image request failed: ${response.status}`);
	const blobSource = await response.blob();
	const image = await createImageBitmap(blobSource);
	const canvas = document.createElement('canvas');
	canvas.width = image.width;
	canvas.height = image.height;
	canvas.getContext('2d').drawImage(image, 0, 0);
	image.close();
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image conversion failed.')), 'image/png');
	});
}

export { Image, Image as DocImage, ImageRender };