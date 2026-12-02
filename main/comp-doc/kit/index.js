// The page's kit: the components of react-comp-misc a page draws with, wired as the page wires them
// and in the look of the page, so a mode, a console or a portal takes them from here (or from
// @wwf971/react-doc, which exports them) and never restyles a part of react-comp-misc for itself.
// The look of each lives once, in an unlayered stylesheet of the page (src/css/table.css): a part of
// react-comp-misc brings an unlayered stylesheet of its own, which a rule in the layer of the shared
// classes would lose to (doc_page_impl.md#shared-styles).
//
//   DocTable    a table of rows: FolderView, its columns resized and moved, kept by the id of the table
export { DocTable } from './DocTable.jsx';
