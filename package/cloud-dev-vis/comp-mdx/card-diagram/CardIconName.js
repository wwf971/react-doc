import {
	Archive, ArrowRightLeft, Book, Boxes, Check, CircleAlert, Cloud, Database, FileCheck, FileSpreadsheet, FileText, Filter, FolderIcon, Hash, History, Key, Layers, LayoutDashboard, LinkIcon, LogIn, LogOut, ListChecks, ListTodo, Network, Package, Play, Plug, Plus, RefreshCw, Search, Send, Server, Settings, ShieldCheck, Split, Table2, TableProperties, TriangleAlert, UserRound, Waypoints, Workflow, Zap,
} from '../../../../main/frontend/UICommon.js';

// The icons a card or a label of a card diagram names by a word: the icon of a compact card
// (CompactCard.jsx), of an icon node (CardIcon.jsx), an icon among the words of a label (the token
// {{icon:NAME}}, CardIconToken.jsx). Data alone, so the token reads it without the cards: a line's
// label typed with the cell editing kit is drawn by DiagramRender.jsx, which the cards import.
// an icon is named by a word of the map; tone: blue, teal, green, amber, red, violet, slate
export const CARD_ICON_BY_NAME = {
	archive: Archive, 'arrow-right-left': ArrowRightLeft, book: Book, boxes: Boxes, check: Check, alert: CircleAlert, cloud: Cloud, dashboard: LayoutDashboard, database: Database,
	'file-check': FileCheck, 'file-spreadsheet': FileSpreadsheet, file: FileText, filter: Filter, folder: FolderIcon, hash: Hash, history: History, key: Key, layers: Layers, link: LinkIcon, 'log-in': LogIn, 'log-out': LogOut,
	'list-checks': ListChecks, 'list-todo': ListTodo, network: Network, package: Package, play: Play, plug: Plug, plus: Plus, refresh: RefreshCw, search: Search, send: Send,
	server: Server, settings: Settings, shield: ShieldCheck, split: Split, table: Table2, 'table-properties': TableProperties, user: UserRound, warning: TriangleAlert, waypoints: Waypoints,
	workflow: Workflow, zap: Zap,
};
