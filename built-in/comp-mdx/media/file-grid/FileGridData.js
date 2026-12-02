import { yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';
import { mediaDependencyOf } from '../media-file.js';

// The data of a FileGrid block (file-grid-req.md), in both directions: parsed for drawing it and
// for the draft of its editor, written again as the yaml of the block.
//
//   files:                       one entry per file, as a FileDownload names one
//     - src: asset:local/w7k2    the file: an item of the asset service layer, or a file of the source
//       name: quote.pdf          the name shown and downloaded as (default: the last part of src)
//       size: 1.2 MB             the size said
//   view: detailed               how every file is drawn: detailed (default) | compact
//   itemWidth: 16rem             the width of a file in the grid
//   gap: 0.5rem                  the space between files
//
// the parsed form: { fields, fileList }; fields is the mapping as written (the base of a rewrite)

export const FILE_GRID_VIEW_LIST = ['detailed', 'compact'];

export function fileGridDataParse(data = {}) {
	const dataParsed = typeof data.raw === 'string' && data.raw.trim() ? yamlParse(data.raw) : data;
	if (!dataParsed || typeof dataParsed !== 'object' || Array.isArray(dataParsed)) throw new Error('The file grid data must be a mapping.');
	const filesRaw = dataParsed.files ?? [];
	if (!Array.isArray(filesRaw)) throw new Error('files of a file grid is a list.');
	const { raw: _raw, lang: _lang, content: _content, ...fields } = dataParsed;
	return { fields: { ...fields, files: filesRaw }, fileList: filesRaw.map(fileNormalize).filter(Boolean) };
}

// the yaml of the grid: the fields as written, with the list of files replaced
export function fileGridRawBuild(fields, fileList) {
	return yamlStringify({ ...fields, files: fileList });
}

// the files with others added at the end ({ src, name, size })
export function fileListWithAdded(fileList, fileAddList) {
	return [...fileList.map((file) => ({ ...file })), ...fileAddList.map((file) => ({ ...file }))];
}

// the options of the layout and of every file
export function fileGridOptionsOf(fields = {}) {
	return {
		view: FILE_GRID_VIEW_LIST.includes(fields.view) ? fields.view : 'detailed',
		itemWidth: fields.itemWidth,
		gap: fields.gap,
	};
}

// the files a FileGrid's data refers to (compDefine assetDependencyListGet)
export function fileGridAssetDependencyListGet(data) {
	try {
		return fileGridDataParse(data).fileList.map((file) => mediaDependencyOf(file.src)).filter(Boolean);
	} catch {
		return [];
	}
}

// a file: a path, or a mapping with src; anything else is left out
function fileNormalize(file) {
	if (typeof file === 'string') return file.trim() ? { src: file.trim() } : null;
	if (!file || typeof file !== 'object' || Array.isArray(file)) return null;
	return String(file.src ?? '').trim() ? file : null;
}
