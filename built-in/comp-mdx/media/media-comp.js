import { compDefine } from '../../../main/comp-doc/registry/comp-registry.js';
import { Image } from './image/image/Image.jsx';
import { imageExpose } from './image/image/image-expose.js';
import { imageAssetDependencyListGet, imageDeleteFileListGet } from './image/image/image-paste.js';
import { ImageGrid } from './image/image-grid/ImageGrid.jsx';
import { imageGridExpose } from './image/image-grid/image-grid-expose.js';
import { imageGridAssetDependencyListGet, imageGridDeleteFileListGet } from './image/image-grid/ImageGridStore.js';
import { FileDownload } from './file-download/FileDownload.jsx';
import { fileDownloadAssetDependencyListGet } from './file-download/FileDownloadData.js';
import { FileIcon } from './file-download/FileIcon.jsx';
import { fileDownloadExpose, fileIconExpose } from './file-download/file-download-expose.js';
import { FileGrid } from './file-grid/FileGrid.jsx';
import { fileGridAssetDependencyListGet } from './file-grid/FileGridData.js';
import { fileGridExpose } from './file-grid/file-grid-expose.js';

// The definitions of the media components that hold images and files (Image, ImageGrid,
// FileDownload with its icon, FileGrid): one place for the registry of the page
// (main/comp-doc/registry/registry.js) and for an app with no documents that lets the cards of
// its diagrams hold them (zatelier-drawboard). Each names the files its data refers to (a file of
// the source, or an item of the asset service layer: media-file.js), recorded as the dependencies
// of an asset made from it (doc_page_impl_asset.md#dependencies); Image and ImageGrid offer the
// files of the source when their block is deleted (deleteFileListGet), and learn whether their data
// is an asset (isAssetAware).
export const imageDefine = compDefine(Image, {
	placementList: ['mdx', 'commentBlock'],
	isAssetAware: true,
	assetDependencyListGet: imageAssetDependencyListGet,
	deleteFileListGet: imageDeleteFileListGet,
	expose: imageExpose,
});

export const imageGridDefine = compDefine(ImageGrid, {
	placementList: ['mdx', 'commentBlock'],
	isAssetAware: true,
	assetDependencyListGet: imageGridAssetDependencyListGet,
	deleteFileListGet: imageGridDeleteFileListGet,
	expose: imageGridExpose,
});

// its icon is a component of placement fileDownloadIcon (FileIcon by default)
export const fileDownloadDefine = compDefine(FileDownload, {
	placementList: ['mdx', 'commentBlock'],
	assetDependencyListGet: fileDownloadAssetDependencyListGet,
	expose: fileDownloadExpose,
});

export const fileIconDefine = compDefine(FileIcon, { placementList: ['fileDownloadIcon'], expose: fileIconExpose });

export const fileGridDefine = compDefine(FileGrid, {
	placementList: ['mdx', 'commentBlock'],
	assetDependencyListGet: fileGridAssetDependencyListGet,
	expose: fileGridExpose,
});

// by the ids and tag names a doc page knows them by (main/config.yaml compRegistry)
export const MEDIA_COMP_LIST = [
	{ tagName: 'Image', id: 'common/Image', definition: imageDefine },
	{ tagName: 'ImageGrid', id: 'common/ImageGrid', definition: imageGridDefine },
	{ tagName: 'FileDownload', id: 'common/FileDownload', definition: fileDownloadDefine },
	{ tagName: 'FileIcon', id: 'common/FileIcon', definition: fileIconDefine },
	{ tagName: 'FileGrid', id: 'common/FileGrid', definition: fileGridDefine },
];
