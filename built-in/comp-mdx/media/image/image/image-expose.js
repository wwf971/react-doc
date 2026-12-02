import { ImageIcon, TextCursorInput } from '../../../../../main/frontend/UICommon.js';
import { imageConfigDefineList } from './image-paste.js';
import { yamlStringify } from '../../../../../main/frontend/src/lib/yaml.js';

// What Image exposes through its registry definition (compDefine expose,
// doc_page_impl_mdx_comp.md#what-a-component-exposes): one way of display,
// one edit mode of its own beside the built-in source mode, the shape of
// its component-level config, its icon, and the source of a new block
// (empty: the placeholder takes a pasted image). It holds one image
// (fileTake): an image pasted or dropped on the empty canvas of a card
// diagram becomes a card of it.
export const imageExpose = {
	meta: {
		label: 'Image',
		description: 'One image of the source, with a caption.',
		isInsertCommon: true,
		configDefineList: imageConfigDefineList,
	},
	icon: ImageIcon,
	editModeList: [
		{
			id: 'fields',
			label: 'Fields',
			description: 'the caption in its place, the other fields in a floating panel; a pasted image becomes the source',
			icon: TextCursorInput,
			isDefault: true,
		},
	],
	sourceDefaultCreate: () => ({ lang: 'yaml', raw: 'src: \nalt: \ncaption: \n' }),
	fileTake: {
		typeList: ['image/*'],
		isMany: false,
		sourceOf: ([file]) => ({ lang: 'yaml', raw: yamlStringify({ src: file.path, alt: '', caption: '' }) }),
	},
	nodeSizeDefault: { width: 320 },
};
