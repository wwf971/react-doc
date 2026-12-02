// The kinds of the figures of the object Diagrams (README.md#the-figures; the type: .doc-page/type.yaml):
// which component of the card diagram framework draws one, how the console shows it, what a new one
// starts with. Pure: no page, no React.
//
//   id          the kind of its data item
//   comp        the component drawing it (a block of a document reads the same text)
//   icon        a name of lucide, drawn by the console and the tutorial
//   tone        the ground of its icon (the tones of the desk kit's icons)
//   isFigure    a figure: drawn by its component, shown in a chapter of the tutorial, mounted by an overview
//   isCreatable made from the console's New
//   lang        the language of its text (yaml when not said)
export const MIGDOC_KIND_LIST = [
	{ id: 'animation', label: 'Animation', labelPlural: 'Animations', comp: 'CardDiagramAnimation', icon: 'clapperboard', tone: 'violet', isFigure: true, isCreatable: true, nameDefault: 'New animation' },
	{ id: 'canvas', label: 'Canvas', labelPlural: 'Canvases', comp: 'CardDiagram', icon: 'square-dashed-mouse-pointer', tone: 'blue', isFigure: true, isCreatable: true, nameDefault: 'New canvas' },
	{ id: 'scenes', label: 'Canvas of scenes', labelPlural: 'Canvases of scenes', comp: 'CardDiagramSwitch', icon: 'layers', tone: 'teal', isFigure: true, isCreatable: true, nameDefault: 'New canvas of scenes' },
	{ id: 'mermaid', label: 'Mermaid diagram', labelPlural: 'Mermaid diagrams', comp: 'DiagramMermaid', lang: 'mermaid', icon: 'workflow', tone: 'slate', isFigure: true, isCreatable: true, nameDefault: 'New Mermaid diagram' },
	{ id: 'tutorial', label: 'Tutorial', labelPlural: 'Tutorials', comp: '', icon: 'graduation-cap', tone: 'amber', isFigure: false, isCreatable: false, nameDefault: 'Tutorial' },
];

// the kinds a place of the console shows (folders are no kind: the item arrange files them)
export const MIGDOC_KIND_SHOWN_LIST = MIGDOC_KIND_LIST.map((kind) => kind.id);
export const MIGDOC_KIND_ARRANGE = 'arrange';

// the language of the text of a kind's item
export const migDocKindLangOf = (id) => migDocKindGet(id)?.lang ?? 'yaml';

export function migDocKindGet(id) {
	return MIGDOC_KIND_LIST.find((kind) => kind.id === id);
}

// what a new figure of a kind starts with: the smallest document its component draws, saying what it is
// (the console makes it at once, its name typed where it is shown)
export function migDocFigureTextStartGet(kindId, name) {
	const title = String(name ?? '').replace(/"/g, '\\"');
	if (kindId === 'mermaid') {
		return ['%% ' + String(name ?? ''), 'flowchart LR', '  a["Start"] --> b["End"]', ''].join('\n');
	}
	if (kindId === 'animation') {
		return [
			'version: 1',
			`title: "${title}"`,
			'diagram:',
			'  nodes:',
			'    - id: start',
			'      renderer: { type: card-brief }',
			'      position: { x: 0, y: 0 }',
			'      size: { width: 170, height: auto }',
			'      data: { title: Start, icon: play, tone: blue }',
			'      handles: [{ id: out, direction: out, anchor: { side: right } }]',
			'    - id: end',
			'      renderer: { type: card-brief }',
			'      position: { x: 300, y: 0 }',
			'      size: { width: 170, height: auto }',
			'      data: { title: End, icon: check, tone: green }',
			'      handles: [{ id: in, direction: in, anchor: { side: left } }]',
			'  connections:',
			'    - { id: go, source: { nodeId: start, handleId: out }, target: { nodeId: end, handleId: in } }',
			'stateList:',
			'  - { id: start, name: Start, hide: [end, connection/go], view: all }',
			'  - { id: end, name: End, show: [end, connection/go] }',
			'transitionList:',
			'  - from: start',
			'    to: end',
			'    trackList: [{ target: connection/go, at: 0, second: 0.5 }, { token: go, at: 0.2, second: 0.6, color: "#2563eb" }, { target: end, at: 0.5, second: 0.4, ease: spring }]',
			'',
		].join('\n');
	}
	if (kindId === 'scenes') {
		return [
			'version: 1',
			`title: "${title}"`,
			'sceneList:',
			'  - path: /overview',
			'    label: Overview',
			'    diagram:',
			'      nodes:',
			'        - id: note',
			'          renderer: { type: card-note }',
			'          position: { x: 0, y: 0 }',
			'          size: { width: 240, height: auto }',
			`          data: { title: "${title}", text: A scene; more are added under its path, tone: teal }`,
			'',
		].join('\n');
	}
	return [
		'version: 1',
		`title: "${title}"`,
		'nodes:',
		'  - id: note',
		'    renderer: { type: card-note }',
		'    position: { x: 0, y: 0 }',
		'    size: { width: 240, height: auto }',
		`    data: { title: "${title}", text: A card; more are added on the canvas, tone: blue }`,
		'',
	].join('\n');
}

// the overview of a partition: a canvas of scenes that mounts the figures of the partition (README.md#the-overview),
// made by the console where there is none
export function migDocOverviewTextStartGet() {
	return [
		'version: 1',
		'title: Overview',
		'# the figures of this partition shown together (README.md#the-overview): a figure is mounted under a',
		'# path of its own (mountList), then embedded in a scene (scene-embed) or linked (scene-link); an',
		'# animation is held by a card (card-comp, its item linked) and opens in a dialog',
		'sceneList:',
		'  - path: /overview',
		'    label: Overview',
		'    diagram:',
		'      nodes:',
		'        - id: note',
		'          renderer: { type: card-note }',
		'          position: { x: 0, y: 0 }',
		'          size: { width: 280, height: auto }',
		'          data: { title: Overview, text: The figures of this partition are brought here by hand, tone: slate }',
		'',
	].join('\n');
}
