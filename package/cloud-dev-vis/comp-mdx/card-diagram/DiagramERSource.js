import { yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';

// the starting text of a new CardDiagram block: two generic tables and an
// operator between them, joined by connections from row handles
export function cardDiagramSourceDefaultCreate() {
	const tableCreate = (id, name, rows, side) => ({
		id, renderer: { type: 'table' },
		data: { name, fields: [{ id: 'name', label: 'Name' }, { id: 'value', label: 'Value' }], rows },
		handles: [{ id: `${rows[0].id}-${side === 'right' ? 'out' : 'in'}`, direction: side === 'right' ? 'out' : 'in', anchor: { target: `row/${rows[0].id}`, side } }],
	});
	const source = tableCreate('source', 'Source', [{ id: 'email', name: 'Email', value: 'text' }, { id: 'phone', name: 'Phone', value: 'text' }], 'right');
	const target = tableCreate('target', 'Target', [{ id: 'email', name: 'Email', value: 'text, lower case' }], 'left');
	const step = { id: 'normalize', renderer: { type: 'operator' }, data: { label: 'Normalize', description: 'Trim and lower-case' }, handles: [
		{ id: 'in', direction: 'in', anchor: { side: 'left' } },
		{ id: 'out', direction: 'out', anchor: { side: 'right' } },
	] };
	return { lang: 'yaml', raw: yamlStringify({ version: 1, viewport: { size: { height: 480 } }, nodes: [source, step, target], connections: [
		{ id: 'source-normalize', source: { nodeId: 'source', handleId: 'email-out' }, target: { nodeId: 'normalize', handleId: 'in' } },
		{ id: 'normalize-target', source: { nodeId: 'normalize', handleId: 'out' }, target: { nodeId: 'target', handleId: 'email-in' } },
	] }) };
}

// the build-time dependencies of a diagram (dependencyCollect of the
// manifest, doc_page_impl_mdx_comp.md#components-of-a-doc-page): the data of
// the registered components drawing its nodes and lines
export function diagramDependenciesCollect(data, context) {
	try {
		const graph = data.source || data.raw ? yamlParse(data.source || data.raw) : data;
		for (const node of graph.nodes ?? []) {
			if (node.renderer?.component) context.componentCollect(node.renderer.component, node.data ?? {});
			cardCompNodeCollect(node, context);
		}
		for (const connection of graph.connections ?? []) {
			const renderer = connection.renderer ?? graph.defaults?.connection?.renderer;
			if (renderer?.component) context.componentCollect(renderer.component, connection.data ?? graph.defaults?.connection?.data ?? {});
		}
	} catch (error) {
		context.warn(`Diagram dependencies could not be collected: ${error.message}`);
	}
}

// a card holding a component (card-comp, card-diagram-impl.md#a-component-in-a-card), for the scans of
// the page: its data written in the card is the component's, read by its extractor as a block's is (the
// links and files it names); an item it names (lang asset: an item of the diagram's folder, or a link to
// one kept elsewhere) is a use of that item (context.assetRefCollect: the asset usage index,
// doc_page_impl_asset.md#usage), the card as the place of it inside the block (part: node:{id}, or the
// scene's path before it). A scan without assetRefCollect (an older host) is told nothing of it
export function cardCompNodeCollect(node, context, partPrefix = '') {
	const data = node?.data;
	if (node?.renderer?.type !== 'card-comp' || !data?.comp) return;
	const part = `${partPrefix}node:${node.id ?? ''}`;
	if (String(data.lang ?? '').trim().toLowerCase() === 'asset') {
		context.assetRefCollect?.(String(data.raw ?? ''), { compName: String(data.comp), part, label: String(node.id ?? '') });
		return;
	}
	context.componentCollect(String(data.comp), { ...(data.props ?? {}), raw: String(data.raw ?? ''), lang: String(data.lang ?? 'yaml') });
}
