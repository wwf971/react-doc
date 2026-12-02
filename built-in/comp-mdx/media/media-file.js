import { assetFilePendingIs, assetFileRefParse, assetFileSizeText } from '../../../main/frontend/src/lib/doc-asset-file.js';

// What the media components (Image, ImageGrid, FileDownload, FileGrid) do with files given to
// them, pasted or dropped (doc_page_impl_mdx_comp.md#files-a-component-is-given). A component
// never writes a file itself: it asks whoever holds its data (fileCreateRequest { name, blob, … }),
// who answers the value its data names the file by ({ code: 0, data: { path } }):
//
//   a block of a document      the doc page source service layer writes the file into a folder of
//                              the source (the component config FileStoreDir, or a folder chosen)
//   a card of a diagram        the card keeps it with the diagram (config.fileKeep): an item of the
//                              asset service layer, written by the diagram's Save
//                              (asset-pending:… until then, asset:local/{itemId} after)
//
// config.fileKeep: { isAvailable, reason } given by a holder keeping the files itself; without it
// the component may take files where the document can be written (config.source) and it has its
// block (or an editor's draft takes what it reports).

// whether the component may take files now, and why not
export function mediaFileTakeOf(config = {}, { hasDraft = false } = {}) {
	if (config.fileKeep) return { isAvailable: Boolean(config.fileKeep.isAvailable), reason: String(config.fileKeep.reason ?? ''), isKept: true };
	const isSourceWritable = Boolean(config.source?.isWritable?.());
	if (!isSourceWritable) return { isAvailable: false, reason: 'The source of this page cannot be written.', isKept: false };
	if (config.blockIndex === undefined && !hasDraft) return { isAvailable: false, reason: 'A file is added while the document is edited.', isKept: false };
	return { isAvailable: true, reason: '', isKept: false };
}

// whether a type matches one of a list of patterns (image/png, image/*, */*); an empty list takes any
export function mediaFileTypeMatch(type, typeList = []) {
	if (!typeList?.length) return true;
	const typeText = String(type ?? '').toLowerCase();
	return typeList.some((pattern) => {
		const patternText = String(pattern ?? '').toLowerCase();
		if (patternText === '*' || patternText === '*/*') return true;
		if (patternText.endsWith('/*')) return typeText.startsWith(patternText.slice(0, -1));
		return typeText === patternText;
	});
}

// whether something dragged carries files (types say so before the drop; the files come with it)
export function mediaTransferHasFiles(dataTransfer) {
	return Array.from(dataTransfer?.types ?? []).includes('Files');
}

// the files of a clipboard or of a drop, of the types listed (none: any)
export function mediaTransferFileListGet(dataTransfer, typeList = []) {
	const fileList = [];
	const itemList = Array.from(dataTransfer?.items ?? []);
	if (itemList.length) {
		for (const item of itemList) {
			if (item.kind !== 'file') continue;
			const file = item.getAsFile?.();
			if (file) fileList.push(file);
		}
	} else {
		fileList.push(...Array.from(dataTransfer?.files ?? []));
	}
	return fileList.filter((file) => mediaFileTypeMatch(file.type, typeList));
}

// whether a pasted or dropped file kept its own name: a file of a folder dropped has one, an image
// copied from a page or a screenshot is named by the browser (image.png)
export function mediaFileNameIsOwn(file) {
	const name = String(file?.name ?? '').trim();
	return name !== '' && !/^image\.(png|jpe?g|gif|webp|bmp)$/i.test(name);
}

// what the data depends on for a value naming a file (compDefine assetDependencyListGet,
// doc_page_impl_asset.md#dependencies): an item of the local store, a file of the source; nothing
// for a file not written yet (its save records it) or a value naming nothing
export function mediaDependencyOf(value) {
	const text = String(value ?? '').trim();
	if (!text || assetFilePendingIs(text)) return null;
	const ref = assetFileRefParse(text);
	if (ref) return ref.store === 'local' ? { type: 'asset', itemId: ref.itemId } : null;
	return { type: 'source', path: text };
}

// one file given to the holder of the data: { code, path, message }
export async function mediaFileCreate(onEvent, file, { name, dirPath = '', isLocationCustom = false, anchorElement, point } = {}) {
	const result = await onEvent?.('fileCreateRequest', {
		name: name || file.name || 'file',
		blob: file,
		dirPath,
		isLocationCustom,
		anchorElement,
	}, { point });
	if (result?.code !== 0) return { code: -1, path: '', message: result?.message || `${name || file.name || 'The file'} was not kept.` };
	return { code: 0, path: String(result.data?.path ?? ''), message: '' };
}

// several files given to the holder one after another: [{ path, name, type, size, sizeText }] of
// those kept, and the message of the first one refused (the others are kept)
export async function mediaFileListCreate(onEvent, fileList, nameOf = (file) => file.name, option = {}) {
	const keptList = [];
	let message = '';
	for (const file of fileList) {
		const name = nameOf(file);
		const result = await mediaFileCreate(onEvent, file, { ...option, name });
		if (result.code !== 0) { message ||= result.message; continue; }
		keptList.push({ path: result.path, name, type: file.type, size: file.size, sizeText: assetFileSizeText(file.size) });
	}
	return { keptList, message };
}
