import { useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { FileDownload } from '../file-download/FileDownload.jsx';
import { MediaDropArea } from '../MediaDropArea.jsx';
import { mediaFileListCreate, mediaFileTakeOf } from '../media-file.js';
import { FileGridEdit } from './FileGridEdit.jsx';
import { fileGridDataParse, fileGridOptionsOf, fileGridRawBuild, fileListWithAdded } from './FileGridData.js';
import '../media-file.css';
import './FileGrid.css';

// A grid of files to download (file-grid-req.md): every file drawn as a FileDownload draws one
// (detailed or compact, the grid's view), in a wrapping row; a click on a file downloads it.
// Files dropped on the grid are added at its end (MediaDropArea): each given to whoever holds
// the data (fileCreateRequest: a file of the source, or kept with the card of a diagram,
// media-file.js), then the grid's dataReplaceRequest with them. An empty grid says it takes them.
//
// in edit mode (config.isEdit, its one edit mode 'files': file-grid-expose.js) FileGridEdit draws
// the same grid from its draft, each file with its remove button, and the layout in its bar.
function FileGrid({ data = {}, config = {}, onEvent }) {
	if (config.isEdit) return <FileGridEdit data={data} config={config} onEvent={onEvent} />;
	return <FileGridView data={data} config={config} onEvent={onEvent} />;
}

const FileGridView = observer(function FileGridView({ data = {}, config = {}, onEvent }) {
	const source = data.raw ?? data;
	const parsed = useMemo(() => {
		try {
			return { ...fileGridDataParse(data), message: '' };
		} catch (error) {
			return { fields: { files: [] }, fileList: [], message: String(error?.message ?? error) };
		}
	}, [source]); // eslint-disable-line react-hooks/exhaustive-deps
	const fileTake = mediaFileTakeOf(config);
	const fileListTake = async (fileList) => {
		const { keptList, message } = await mediaFileListCreate(onEvent, fileList, (file) => file.name || 'file', { dirPath: String(config.compConfig?.FileStoreDir ?? '') });
		if (!keptList.length) return { message };
		const fileAddList = keptList.map((kept) => ({ src: kept.path, name: kept.name, ...(kept.sizeText ? { size: kept.sizeText } : {}) }));
		const result = await onEvent?.('dataReplaceRequest', { raw: fileGridRawBuild(parsed.fields, fileListWithAdded(parsed.fields.files ?? [], fileAddList)) });
		if (result?.code !== 0) return { message: result?.message || 'The files were not added to the grid.' };
		return { message };
	};

	if (parsed.message) {
		return (
			<div className="doc-file-grid-error" role="alert">
				<strong>Failed to render the file grid.</strong>
				<span>{parsed.message}</span>
			</div>
		);
	}
	return (
		<MediaDropArea isAvailable={fileTake.isAvailable} typeWord="files" onFileListTake={fileListTake}>
			<FileGridRender fileList={parsed.fileList} options={fileGridOptionsOf(parsed.fields)} config={config}
				emptyText={fileTake.isAvailable ? 'No files yet: drop files here' : 'No files'} />
		</MediaDropArea>
	);
});

// the grid of both modes: the files in a wrapping row, each the grid's item width, drawn by
// FileDownload. slotRender(file, index, download): what the editor puts beside a file (its remove button)
export function FileGridRender({ fileList, options = {}, config = {}, emptyText = 'No files', slotRender }) {
	const style = {
		'--doc-file-grid-gap': sizeCssGet(options.gap) ?? '0.5rem',
		'--doc-file-grid-item-width': sizeCssGet(options.itemWidth) ?? (options.view === 'compact' ? '120px' : '15rem'),
	};
	if (!fileList.length) return <div className="doc-file-grid is-empty not-prose" style={style}><span className="doc-file-grid-empty">{emptyText}</span></div>;
	return (
		<div className={`doc-file-grid is-${options.view ?? 'detailed'} not-prose`} style={style}>
			{fileList.map((file, index) => {
				const download = <FileDownload data={{ ...file, view: options.view ?? 'detailed' }} config={fileSlotConfigBuild(config)} />;
				return (
					<div className="doc-file-grid-item" key={`${file.src}:${index}`}>
						{slotRender ? slotRender(file, index, download) : download}
					</div>
				);
			})}
		</div>
	);
}

// what a file of the grid is given of the grid's config: how a file is resolved and drawn
function fileSlotConfigBuild(config) {
	return {
		assetUrlGet: config.assetUrlGet,
		...(config.fileOpenGet ? { fileOpenGet: config.fileOpenGet } : {}),
		...(config.iconByExtension ? { iconByExtension: config.iconByExtension } : {}),
		...(config.iconFallback ? { iconFallback: config.iconFallback } : {}),
	};
}

function sizeCssGet(value) {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'number') return value >= 0 ? `${value}px` : undefined;
	const valueTrimmed = String(value).trim();
	if (/^\d+(?:\.\d+)?$/.test(valueTrimmed)) return `${valueTrimmed}px`;
	if (/^\d+(?:\.\d+)?(?:px|rem|em|vw|%)$/.test(valueTrimmed)) return valueTrimmed;
	return undefined;
}

export { FileGrid };
