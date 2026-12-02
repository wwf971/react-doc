import { useState } from 'react';
import { X } from '../../../main/frontend/UICommon.js';
import { mediaTransferFileListGet, mediaTransferHasFiles } from './media-file.js';
import './media-file.css';

// The place of a media component that takes dropped files (ImageGrid, FileGrid: media-file.js):
// files dragged over it tint it; dropped, those of the types it takes go to onFileListTake(fileList)
// -> Promise<{ message? }>, while it says it is keeping them, then what failed. A drop it takes is its
// own: what stands under it (the canvas of a diagram) never takes it too.
//
//   isAvailable      whether it takes files now (mediaFileTakeOf); otherwise it is a plain box
//   typeList         the types it takes (image/*); none: any
//   typeWord         what it takes, said when a drop holds none of it ('image files')
export function MediaDropArea({ isAvailable, typeList = [], typeWord = 'files', onFileListTake, className = '', children }) {
	const [isOver, isOverSet] = useState(false);
	const [status, statusSet] = useState({ state: 'idle', message: '' });
	if (!isAvailable) return <div className={className}>{children}</div>;
	const take = async (fileList) => {
		statusSet({ state: 'submitting', message: '' });
		const result = await onFileListTake(fileList);
		statusSet(result?.message ? { state: 'error', message: result.message } : { state: 'idle', message: '' });
	};
	return (
		<div
			className={`${className} doc-media-drop${isOver ? ' doc-media-drop-over' : ''}`}
			onDragOver={(event) => {
				if (!mediaTransferHasFiles(event.dataTransfer)) return;
				event.preventDefault();
				event.stopPropagation();
				event.dataTransfer.dropEffect = 'copy';
				isOverSet(true);
			}}
			onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) isOverSet(false); }}
			onDrop={(event) => {
				if (!mediaTransferHasFiles(event.dataTransfer)) return;
				event.preventDefault();
				event.stopPropagation();
				isOverSet(false);
				if (status.state === 'submitting') return;
				const fileList = mediaTransferFileListGet(event.dataTransfer, typeList);
				if (!fileList.length) { statusSet({ state: 'error', message: `Only ${typeWord} are taken here.` }); return; }
				void take(fileList);
			}}
		>
			{children}
			{status.state === 'submitting' ? <span className="doc-media-drop-status not-prose" role="status">Keeping the files…</span> : null}
			{status.state === 'error' ? (
				<span className="doc-media-drop-status is-error not-prose" role="alert">
					<span>{status.message}</span>
					<button type="button" className="doc-media-drop-dismiss" aria-label="Dismiss" onClick={() => statusSet({ state: 'idle', message: '' })}>
						<X size={12} aria-hidden="true" />
					</button>
				</span>
			) : null}
		</div>
	);
}
