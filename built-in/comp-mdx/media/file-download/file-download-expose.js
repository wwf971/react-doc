import { FileDown, FileIcon } from '../../../../main/frontend/UICommon.js';
import { yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';
import { assetFileSizeText } from '../../../../main/frontend/src/lib/doc-asset-file.js';

// What FileDownload exposes through its registry definition (compDefine expose,
// doc_page_impl_mdx_comp.md#what-a-component-exposes): the source of a new block, and the one file
// of any type it holds (fileTake: a file pasted or dropped on the empty canvas of a card diagram
// becomes a card of it, named as given, its size said)
export const fileDownloadExpose = {
	meta: { label: 'File download', description: 'A file of the source as a download card, compact or detailed.', isInsertCommon: true },
	icon: FileDown,
	sourceDefaultCreate: ({ docPath }) => ({
		lang: 'yaml',
		raw: `src: ${docPath}\nview: detailed\n`,
	}),
	fileTake: {
		typeList: [],
		isMany: false,
		sourceOf: ([file]) => ({ lang: 'yaml', raw: yamlStringify({ src: file.path, name: file.name, ...(assetFileSizeText(file.size) ? { size: assetFileSizeText(file.size) } : {}), view: 'detailed' }) }),
	},
};

// the default icon of a FileDownload card (placement fileDownloadIcon)
export const fileIconExpose = {
	meta: { label: 'File icon', description: 'The default icon of a FileDownload card (placement fileDownloadIcon).' },
	icon: FileIcon,
};
