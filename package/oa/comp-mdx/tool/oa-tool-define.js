import { compDefine } from '../../../../main/comp-doc/registry/comp-registry.js';
import { oaConfigPackage } from '../time/oa-config.js';

// A tool of the package in the component registry (main/doc_page_impl_mdx_comp.md#what-a-component-exposes),
// every tool the same way (doc/README.md#tools): a block of a document that never keeps what is typed in
// it; found in the insert menu and the slash menu, and among the tools of oa (meta.family: Tool › its
// name); a card of a card diagram may hold it, as every block. It carries the preferences of the package
// (12 or 24 hours: config.packageConfig, doc/time.md#preferences).
//
// A tool keeping nothing at all has a block of a marker and a line saying what draws it: nothing of it is
// edited from the page (isReadOnly), and a click in it is the tool's own. A tool keeping a **setting** (the
// zone the timestamp converter is set to) keeps it in its block's yaml, and says so (setting): its mode
// changes the setting where the tool shows it, entered by the Edit button only (isEditEnterButtonOnly:
// every other click in it is the tool's), kept open in place by a card of a diagram holding it, the
// setting offered to the edit card of such a card too (dataFields).
//   leaf    { id, label, order }: its place among the tools
//   meta    label, description, slashName, slashAliasList, ... of the tool
//   setting { editMode, dataFields, sourceDefaultCreate }: what a tool keeping a setting says of it
//   nodeSizeDefault   the width a card of a diagram holding it starts at
export const OA_TOOL_FAMILY = Object.freeze([{ id: 'tool', label: 'Tool', note: 'Converters and calculators: what is typed in them is never written into the document' }]);

export function oaToolDefine(Comp, { leaf, Icon, meta, setting = null, nodeSizeDefault = { width: 420 } }) {
	return compDefine(Comp, {
		expose: {
			meta: { ...meta, ...(setting ? { isEditEnterButtonOnly: true } : { isReadOnly: true }), family: OA_TOOL_FAMILY, familyLeaf: leaf, configPackage: oaConfigPackage },
			icon: Icon,
			nodeSizeDefault,
			...(setting ? { editModeList: [{ isDefault: true, isInPlace: true, ...setting.editMode }], dataFields: setting.dataFields } : {}),
			sourceDefaultCreate: setting?.sourceDefaultCreate ?? (() => ({ lang: 'text', raw: `(${meta.label}: drawn by the page; nothing typed in it is kept)` })),
		},
	});
}
