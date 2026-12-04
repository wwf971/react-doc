import {
  Expand,
  FileCode,
  FileText,
  Pencil,
  ChevronsDownUp,
  FoldersIcon,
  FolderTreeIcon,
  Languages,
  LayoutList,
  ListOrdered,
  ListTree,
  MessageSquare,
  PanelTop,
  ScrollText,
  SquareCode,
  TagsIcon,
  TextQuote,
  Workflow,
  CircleHelp,
  Info,
  ListCollapse,
  MessageCircleQuestion,
  Network,
  PanelsTopLeft,
  Rows3,
} from '../../frontend/UICommon.js';
import { CODE_EDIT_MODE_LINES, CODE_EDIT_MODE_LINES_DIALOG, CODE_VIEW_SLASH_LIST, codeBlockTextRead } from '../../../built-in/comp-mdx/text/code-slash.js';
import { MDX_VIEW_ENTRY_LIST } from '../../../built-in/comp-mdx/text/MdxData.js';

// What the components registered in registry.js expose about themselves
// (compDefine expose, doc_page_impl_mdx_comp.md#what-a-component-exposes),
// for those whose exposure is not kept beside the component (Image,
// ImageGrid keep theirs in their folders; a component of a doc page keeps
// its define options beside itself, example_doc/.doc-page/comp-mdx/). Each one names
// itself for the insert menu and its search, draws an icon, and creates
// the source of a new block for the document it goes to
// (sourceDefaultCreate(env), env = { compName, docPath, docFormat, compConfig }).
//
// a component of the package starts in the comment-block form, which every
// document accepts, md and mdx alike: <!--renderComp=Xxx--> and its fenced
// block. DO NOT CHANGE THIS: never write the marker as `{/* ... */}` or in
// any other comment syntax, and never return a different form for an .mdx
// document. the html comment marker is the authoring form of the project
// and works in both formats (see edit-template.js).
//
// the components a document only writes inside another one (Tab, Step,
// Accordion, File, Folder), that are markers of the next node (Anchor),
// inline (Tag, DocLinkInline) or not document content (SidePanelItem,
// TagLabel, the editors of the edit layer) start no block and expose no
// factory.

// a component the fumadocs theme provides is an MDX element only, with no
// comment-block form: an .md document has no block of it
function mdxOnlySourceCreate(textBuild) {
  return ({ compName, docFormat }) => (docFormat === 'mdx' ? { text: textBuild(compName) } : undefined);
}

// ---------- fumadocs theme components (MDX elements) ----------

export const calloutExpose = {
  meta: { label: 'Callout', description: 'A highlighted note, warning or tip (MDX).', isInsertCommon: true },
  icon: MessageSquare,
  sourceDefaultCreate: mdxOnlySourceCreate((compName) => `<${compName} type="info">Text of the callout.</${compName}>`),
};

export const tabsExpose = {
  meta: { label: 'Tabs', description: 'Content switched by tabs (MDX).', isInsertCommon: true },
  icon: PanelTop,
  sourceDefaultCreate: mdxOnlySourceCreate((compName) => [
    `<${compName} items={['First', 'Second']}>`,
    '  <Tab value="First">Content of the first tab.</Tab>',
    '  <Tab value="Second">Content of the second tab.</Tab>',
    `</${compName}>`,
  ].join('\n')),
};

export const accordionsExpose = {
  meta: { label: 'Accordions', description: 'Sections that open and close (MDX).' },
  icon: ChevronsDownUp,
  sourceDefaultCreate: mdxOnlySourceCreate((compName) => [
    `<${compName}>`,
    '  <Accordion title="Question">Answer.</Accordion>',
    `</${compName}>`,
  ].join('\n')),
};

export const stepsExpose = {
  meta: { label: 'Steps', description: 'Numbered steps of a procedure (MDX).' },
  icon: ListOrdered,
  sourceDefaultCreate: mdxOnlySourceCreate((compName) => [
    `<${compName}>`,
    '  <Step>First step.</Step>',
    '  <Step>Second step.</Step>',
    `</${compName}>`,
  ].join('\n')),
};

export const filesExpose = {
  meta: { label: 'Files', description: 'A file tree of the fumadocs theme (MDX).' },
  icon: FoldersIcon,
  sourceDefaultCreate: mdxOnlySourceCreate((compName) => [
    `<${compName}>`,
    '  <Folder name="folder" defaultOpen>',
    '    <File name="file.md" />',
    '  </Folder>',
    `</${compName}>`,
  ].join('\n')),
};

// ---------- components of comp-mdx/ ----------

export const fileTreeExpose = {
  meta: { label: 'File tree', description: 'Folders and files with descriptions and annotations.', isInsertCommon: true },
  icon: FolderTreeIcon,
  sourceDefaultCreate: () => ({ lang: 'yaml', raw: 'tree:\n  - name: folder/\n    defaultOpen: true\n    children:\n      - name: file.md\n' }),
};

// the item links to the document the index is written in, so the new
// index has a working link until the author points it elsewhere
export const indexExpose = {
  meta: { label: 'Index', description: 'Links to documents, grouped by subtopic.' },
  icon: ListTree,
  sourceDefaultCreate: ({ docPath }) => ({
    lang: 'yaml',
    raw: [
      'type: title-subtopics-items',
      'layout: horizontal-wrap',
      'title: Index',
      'subtopics:',
      '  - id: topic',
      '    title: Topic',
      '    items:',
      '      - id: item',
      '        title: This document',
      `        target: ${docPath}`,
    ].join('\n'),
  }),
};

export const multiLangExpose = {
  meta: { label: 'Multilingual paragraphs', description: 'Paragraphs in several languages, shown in the page language.', isInsertCommon: true },
  icon: Languages,
  sourceDefaultCreate: () => ({
    lang: 'markdown',
    raw: 'The paragraph in English.\n\n日本語の段落です。',
    props: { type: 'paragraphs', languages: '[en,jp]' },
  }),
};

// a code block whose lines are in the asset service layer
// (doc_page_impl_mdx_code.md#the-lines-in-the-asset-service-layer): made by
// "to asset" on a code block, not offered by the insert menu (a fenced code
// block is the block to start from)
// blockViewList: the views a block of it is drawn in, written on its marker as view=… (not view
// modes, which are the reader's: doc_page_impl_mdx_code.md#the-views-of-a-code-block); the first is
// the default where nothing decides another. What holds such a block offers the choice (a card of a
// card diagram: package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card)
// editModeList: Lines, the lines typed in the code editor of its dialog (the dialog of the icon view,
// opened in Edit in every view), for whatever offers the edit modes of what it holds (a card of a
// diagram: its group); closing the dialog ends the mode
export const codeExpose = {
  meta: { label: 'Code', description: 'Lines of code or text drawn as a fenced code block, from data: the lines of a code block moved into the asset service layer.' },
  icon: FileCode,
  // Lines: typed where they stand (the icon view, a tile, opens its dialog); Lines in a dialog: the code
  // editor of the dialog of the block, larger (doc_page_impl_mdx_code.md#editing-the-lines)
  editModeList: [
    { id: CODE_EDIT_MODE_LINES, label: 'Lines', description: 'the lines typed where they stand, their language chosen; Save writes them', icon: Pencil, isDefault: true },
    { id: CODE_EDIT_MODE_LINES_DIALOG, label: 'Lines in a dialog', description: 'the lines typed in the code editor of a dialog', icon: Expand },
  ],
  blockViewList: CODE_VIEW_SLASH_LIST,
  // a fenced code block of a document is a block of Code, its lines its data (a card holding it)
  blockTextRead: codeBlockTextRead,
};

export const mdxExpose = {
  meta: {
    label: 'MDX block',
    description: 'A document of its own inside this one: an icon that opens it in a popup, where it is edited in edit mode.',
    isInsertCommon: true,
  },
  icon: FileText,
  blockViewList: MDX_VIEW_ENTRY_LIST,
  sourceDefaultCreate: () => ({ lang: 'md', raw: '', props: { view: 'icon' } }),
};

export const diagramTextExpose = {
  meta: { label: 'Text diagram', description: 'A diagram drawn with text characters.', isInsertCommon: true },
  icon: SquareCode,
  sourceDefaultCreate: () => ({
    lang: 'text',
    raw: '┌───────┐     ┌───────┐\n│ start │ ──► │  end  │\n└───────┘     └───────┘',
  }),
};

export const diagramMermaidExpose = {
  meta: { label: 'Mermaid diagram', description: 'A flowchart, sequence or other diagram written in Mermaid.', isInsertCommon: true },
  icon: Workflow,
  sourceDefaultCreate: () => ({ lang: 'mermaid', raw: 'flowchart LR\n  A[Start] --> B[End]' }),
};

// BlockSimple marks the quote after it, not a fenced block
export const blockSimpleExpose = {
  meta: { label: 'Block', description: 'A titled box around a quote: info, warning, tip.', isInsertCommon: true },
  icon: TextQuote,
  sourceDefaultCreate: ({ compName }) => ({
    text: `<!--renderComp=${compName},type=info,title=Note-->\n> Text of the block.`,
  }),
};

export const blockMdxExpose = {
  meta: { label: 'Markdown block', description: 'A titled box whose content is Markdown, with components inside.' },
  icon: ScrollText,
  sourceDefaultCreate: () => ({
    lang: 'markdown',
    raw: '- [First link](./)\n- [Second link](./)',
    props: { title: 'Related' },
  }),
};

// Block picks BlockMdx for a markdown block and BlockSimple otherwise
export const blockExpose = {
  meta: { label: 'Block (by content)', description: 'BlockMdx for Markdown content, BlockSimple otherwise.' },
  icon: LayoutList,
  sourceDefaultCreate: () => ({
    lang: 'markdown',
    raw: 'Text of the block.',
    props: { title: 'Block' },
  }),
};

export const tagOverviewExpose = {
  meta: { label: 'Tag overview', description: 'The documents and assets carrying one tag.' },
  icon: TagsIcon,
  sourceDefaultCreate: () => ({ lang: 'text', raw: 'Overview of one tag; replaced by the TagOverview component.', props: { tagId: 'tag-id' } }),
};

// ---------- Q&A, downloads, hierarchies, switchable views ----------

export const blockQAExpose = {
  meta: { label: 'Q&A', description: 'Questions and answers, optionally collapsible; answers may be Markdown.', isInsertCommon: true },
  icon: MessageCircleQuestion,
  sourceDefaultCreate: () => ({
    lang: 'yaml',
    raw: [
      'isCollapsible: true',
      'items:',
      '  - question: The question?',
      '    answer: The answer.',
      '  - question: A question with a Markdown answer?',
      '    answer:',
      '      type: markdown',
      '      content: |',
      '        The answer, with **Markdown**.',
    ].join('\n'),
  }),
};

// the card downloads the document it is written in until the author
// points it at another file of the source
// FileDownload and its icon keep what they expose in their folder (the media components:
// built-in/comp-mdx/media/media-comp.js)
export { fileDownloadExpose, fileIconExpose } from '../../../built-in/comp-mdx/media/file-download/file-download-expose.js';

export const tableHierarchyExpose = {
  meta: { label: 'Hierarchy table', description: 'A comparison table whose rows are grouped at any depth, groups expand and collapse.', isInsertCommon: true },
  icon: Rows3,
  sourceDefaultCreate: () => ({
    lang: 'yaml',
    raw: [
      'title: Comparison',
      'rowHeader: Item',
      'columns:',
      '  - id: first',
      '    label: First',
      '  - id: second',
      '    label: Second',
      'rows:',
      '  - label: Group',
      '    children:',
      '      - label: Item A',
      '        cells:',
      '          first: 1',
      '          second: 2',
      '      - label: Item B',
      '        cells:',
      '          first: 3',
      '          second: 4',
    ].join('\n'),
  }),
};

// a list needs a row component; the capability rows of the package read the
// same columns and cells as a TableHierarchy with TableCapabilityCell
export const listHierarchyExpose = {
  meta: { label: 'Hierarchy list', description: 'Groups at any depth with a registered component for every row.' },
  icon: ListCollapse,
  sourceDefaultCreate: () => ({
    lang: 'yaml',
    raw: [
      'title: Supported tools',
      'rowComponent: ListSupportedToolsRow',
      'columns:',
      '  - id: toolA',
      '    label: Tool A',
      '  - id: toolB',
      '    label: Tool B',
      'rows:',
      '  - label: Group',
      '    children:',
      '      - label: Read',
      '        cells:',
      '          toolA: yes',
      '          toolB: partial',
    ].join('\n'),
  }),
};

// both views read one dataset through a yaml anchor
export const switchViewExpose = {
  meta: { label: 'Switch view', description: 'The same data shown by several registered components, chosen by tabs.' },
  icon: PanelsTopLeft,
  sourceDefaultCreate: () => ({
    lang: 'yaml',
    raw: [
      'label: Views',
      'views:',
      '  - id: table',
      '    label: Table',
      '    icon: table',
      '    component: TableHierarchy',
      '    data: &shared',
      '      title: Supported tools',
      '      rowComponent: ListSupportedToolsRow',
      '      columns:',
      '        - id: toolA',
      '          label: Tool A',
      '          cellComponent: TableCapabilityCell',
      '        - id: toolB',
      '          label: Tool B',
      '          cellComponent: TableCapabilityCell',
      '      rows:',
      '        - label: Read',
      '          cells:',
      '            toolA: yes',
      '            toolB: partial',
      '  - id: list',
      '    label: List',
      '    icon: list',
      '    component: ListHierarchy',
      '    data: *shared',
    ].join('\n'),
  }),
};

export const textInfoCellExpose = {
  meta: { label: 'Text with info', description: 'A cell or label of a hierarchy with an info icon and its tooltip (placement tableCell).' },
  icon: Info,
};

export const tableCapabilityCellExpose = {
  meta: { label: 'Capability cell', description: 'A support status (yes, partial, no, na, unknown) with a note (placement tableCell).' },
  icon: CircleHelp,
};

export const listSupportedToolsRowExpose = {
  meta: { label: 'Supported tools row', description: 'A row of a ListHierarchy with a badge per supported tool (placement hierarchyRow).' },
};

export const listToolsControlsExpose = {
  meta: { label: 'Tool display controls', description: 'Header buttons of a ListHierarchy choosing which tools are shown (placement hierarchyHeader).' },
};

export const proxyConnectionDiagramExpose = {
  meta: { label: 'Proxy connection diagram', description: 'The route of a command through a local proxy and an authenticated upstream proxy.' },
  icon: Network,
  sourceDefaultCreate: () => ({
    lang: 'text',
    raw: 'Connection route through the authenticated proxy; replaced by the ProxyConnectionDiagram component.',
  }),
};
