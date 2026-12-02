import { FilePlus, FolderOpenIcon } from '../../../../main/frontend/UICommon.js';
import { assetFileSizeText } from '../../../../main/frontend/src/lib/doc-asset-file.js';
import { fileGridRawBuild } from './FileGridData.js';

// What FileGrid exposes through its registry definition (compDefine expose,
// doc_page_impl_mdx_comp.md#what-a-component-exposes): its edit mode 'files' (dropping files in,
// removing them, how they are drawn) beside the built-in source mode, the source of a new block
// (no files: it says it takes them), and the many files of any type it holds (fileTake)
export const fileGridExpose = {
	meta: {
		label: 'File grid',
		description: 'Files to download in a wrapping row; files dropped on it are added.',
		isInsertCommon: true,
	},
	icon: FolderOpenIcon,
	editModeList: [
		{
			id: 'files',
			label: 'Files',
			description: 'drop files in, remove them; how every file is drawn and its width in the bar',
			icon: FilePlus,
			isDefault: true,
		},
	],
	sourceDefaultCreate: () => ({ lang: 'yaml', raw: 'files: []\n' }),
	fileTake: {
		typeList: [],
		isMany: true,
		sourceOf: (fileList) => ({
			lang: 'yaml',
			raw: fileGridRawBuild({}, fileList.map((file) => ({ src: file.path, name: file.name, ...(assetFileSizeText(file.size) ? { size: assetFileSizeText(file.size) } : {}) }))),
		}),
	},
	nodeSizeDefault: { width: 520 },
};
