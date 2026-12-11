import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentTurnRun } from '../agent/agent-loop.js';
import { registryRead } from '../registry/registry.js';
import { componentProgramBuild } from './component-program.js';
import { COMPONENT_REGISTRY_KIND, TOOL_COMPONENT_DRAW, TOOL_COMPONENT_REGISTER, TOOL_REGISTRY_LIST, componentToolListCreate, registryContextTextGet } from './tool-component.js';

// The common tools of drawing (tool-component.js): what each checks before it answers, and a turn
// of the loop that registers a component and draws with it, its registry read back from the log.

const KIND_LIST = [COMPONENT_REGISTRY_KIND];

// a log the tools read, kept as a session keeps it
function logMake() {
	const entryList = [];
	let count = 0;
	return {
		entryList,
		add: (message, meta = {}) => {
			count += 1;
			entryList.push({ id: `e${count}`, time: count, message, meta });
		},
	};
}

function toolsMake(log, renderCheck) {
	const list = componentToolListCreate({ entryListGet: () => log.entryList, renderCheck });
	const byName = Object.fromEntries(list.map((tool) => [tool.name, tool]));
	return { list, byName };
}

// a call answered as the loop answers it, put into the log
async function callRun(log, tool, args, id) {
	log.add({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: tool.name, arguments: JSON.stringify(args) } }] });
	try {
		const value = await tool.run(args, {});
		log.add({ role: 'tool', tool_call_id: id, content: JSON.stringify(value) });
		return value;
	} catch (error) {
		log.add({ role: 'tool', tool_call_id: id, content: JSON.stringify({ error: error.message }) }, { isError: true });
		throw error;
	}
}

const BADGE = 'export default function Badge({ label, tone = "ok" }) { return <span style={{ color: tone === "ok" ? "var(--accent)" : "var(--danger)" }}>{label}</span>; }';

test('the tools, as the model is told of them', () => {
	const { list } = toolsMake(logMake());
	assert.deepEqual(list.map((tool) => tool.name), [TOOL_REGISTRY_LIST, TOOL_COMPONENT_REGISTER, TOOL_COMPONENT_DRAW]);
	const draw = list.find((tool) => tool.name === TOOL_COMPONENT_DRAW);
	assert.deepEqual(draw.parameters.required, ['code']);
	// the rules a model draws by are in the description
	for (const words of ['NO props', 'export default function Drawing()', 'No network', 'var(--text)', 'useState', 'componentRegister']) assert.ok(draw.description.includes(words), words);
	assert.deepEqual(list.find((tool) => tool.name === TOOL_COMPONENT_REGISTER).parameters.required, ['name', 'code', 'description']);
});

test('componentRegister: a name, code that reads, names it knows; drawn with its example where a frame can be made', async () => {
	const log = logMake();
	const checkList = [];
	const { byName } = toolsMake(log, async (program) => {
		checkList.push(program);
		return { code: 0, message: '', data: { width: 80, height: 20, widthPlace: 600 } };
	});
	const register = byName[TOOL_COMPONENT_REGISTER];
	await assert.rejects(callRun(log, register, { name: 'badge', code: BADGE, description: '' }, 'c0'), /no component name/);
	await assert.rejects(callRun(log, register, { name: 'React', code: BADGE, description: '' }, 'c0b'), /gives already/);
	await assert.rejects(callRun(log, register, { name: 'Badge', code: 'export default function Badge( {', description: '' }, 'c0c'), /does not read/);
	await assert.rejects(callRun(log, register, { name: 'Card', code: 'export default function Card() { return <Frame />; }', description: '' }, 'c0d'), /<Frame> is no component here: register it first/);
	const answer = await callRun(log, register, { name: 'Badge', code: BADGE, description: 'a pill: label, tone ok | warn', example: { label: 'ready' } }, 'c1');
	assert.deepEqual(answer.registered, { kind: 'component', name: 'Badge' });
	assert.equal(answer.replaced, false);
	assert.equal(answer.checked, 'drawn with the example');
	assert.deepEqual(checkList[0].props, { label: 'ready' });
	assert.equal(checkList[0].main.label, 'Badge');
	// the failures registered nothing
	assert.deepEqual(registryRead(log.entryList, { kindList: KIND_LIST }).itemList.map((item) => item.name), ['Badge']);
	// a component that fails with its example is not registered
	const failing = toolsMake(log, async () => ({ code: -1, message: 'TypeError: x is undefined (in Bad)' })).byName[TOOL_COMPONENT_REGISTER];
	await assert.rejects(callRun(log, failing, { name: 'Bad', code: 'export default function Bad(p) { return p.x.y; }', description: '', example: {} }, 'c2'), /drawn with the example it fails: TypeError/);
	// without an example: read, not drawn
	const again = await callRun(log, register, { name: 'Badge', code: BADGE.replace('span', 'b').replace('span', 'b'), description: 'a bold pill' }, 'c3');
	assert.equal(again.replaced, true);
	assert.match(again.checked, /not drawn/);
	assert.equal(checkList.length, 1);
	assert.equal(registryContextTextGet(log.entryList), 'Registered in this conversation (use them by name; registryList gives the code of one):\n- component <Badge>: a bold pill');
});

test('componentDraw: unknown names and code that does not read are answered as errors; a drawing uses what is registered', async () => {
	const log = logMake();
	const checkList = [];
	const { byName } = toolsMake(log, async (program) => {
		checkList.push(program);
		return { code: 0, message: '', data: { width: 900, height: 120, widthPlace: 640 } };
	});
	await assert.rejects(callRun(log, byName[TOOL_COMPONENT_DRAW], { code: 'export default function Drawing() { return <Badge />; }' }, 'd1'), /<Badge> is no component here.*Nothing is registered/);
	await assert.rejects(callRun(log, byName[TOOL_COMPONENT_DRAW], { code: 'export default function Drawing() { return <div> }' }, 'd2'), /the code does not read/);
	await callRun(log, byName[TOOL_COMPONENT_REGISTER], { name: 'Badge', code: BADGE, description: 'a pill' }, 'r1');
	await callRun(log, byName[TOOL_COMPONENT_REGISTER], { name: 'Row', code: 'export default function Row({ items }) { return <div>{items.map((one) => <Badge key={one} label={one} />)}</div>; }', description: 'badges in a row' }, 'r2');
	const answer = await callRun(log, byName[TOOL_COMPONENT_DRAW], { code: 'export default function Drawing() { return <Row items={["a", "b"]} />; }', title: 'Two' }, 'd3');
	assert.equal(answer.drawn, true);
	assert.deepEqual(answer.size, { width: 900, height: 120 });
	// what it uses through another: both, in the order registered
	assert.deepEqual(answer.uses, ['Badge', 'Row']);
	assert.match(answer.note, /wider than its place/);
	const program = checkList.at(-1);
	assert.deepEqual(program.registry.map((one) => one.name), ['Badge', 'Row']);
	assert.equal(program.main.label, 'Two');
	assert.equal(program.props, undefined);
	// a drawing that throws when drawn
	const throwing = toolsMake(log, async () => ({ code: -1, message: 'ReferenceError: nope is not defined' })).byName[TOOL_COMPONENT_DRAW];
	await assert.rejects(callRun(log, throwing, { code: 'export default function Drawing() { return nope; }' }, 'd4'), /it does not draw: ReferenceError/);
	// with no frame to draw in: read and checked, the page draws it when shown
	const unchecked = await toolsMake(log).byName[TOOL_COMPONENT_DRAW].run({ code: '<p>hi</p>' });
	assert.equal(unchecked.drawn, true);
	assert.match(unchecked.checked, /not drawn here/);
});

test('registryList: names and descriptions; one by name with its code', async () => {
	const log = logMake();
	const { byName } = toolsMake(log);
	assert.deepEqual(await byName[TOOL_REGISTRY_LIST].run({}), { list: [], note: 'nothing is registered in this conversation yet' });
	await callRun(log, byName[TOOL_COMPONENT_REGISTER], { name: 'Badge', code: BADGE, description: 'a pill', example: { label: 'x' } }, 'r1');
	assert.deepEqual(await byName[TOOL_REGISTRY_LIST].run({}), { list: [{ kind: 'component', name: 'Badge', description: 'a pill' }] });
	const one = await byName[TOOL_REGISTRY_LIST].run({ name: 'Badge' });
	assert.equal(one.found, true);
	assert.equal(one.list[0].code, BADGE);
	assert.deepEqual(one.list[0].example, { label: 'x' });
	assert.equal((await byName[TOOL_REGISTRY_LIST].run({ name: 'Nope' })).found, false);
});

test('the program of a drawing at an earlier place keeps the component as it was then', () => {
	const log = logMake();
	log.add({ role: 'assistant', content: null, tool_calls: [{ id: 'r1', type: 'function', function: { name: TOOL_COMPONENT_REGISTER, arguments: JSON.stringify({ name: 'Badge', code: 'export default function Badge() { return <i>one</i>; }', description: '' }) } }] });
	log.add({ role: 'tool', tool_call_id: 'r1', content: JSON.stringify({ registered: { kind: 'component', name: 'Badge' } }) });
	const before = registryRead(log.entryList, { kindList: KIND_LIST });
	log.add({ role: 'assistant', content: null, tool_calls: [{ id: 'r2', type: 'function', function: { name: TOOL_COMPONENT_REGISTER, arguments: JSON.stringify({ name: 'Badge', code: 'export default function Badge() { return <b>two</b>; }', description: '' }) } }] });
	log.add({ role: 'tool', tool_call_id: 'r2', content: JSON.stringify({ registered: { kind: 'component', name: 'Badge' } }) });
	const after = registryRead(log.entryList, { kindList: KIND_LIST });
	const code = 'export default function Drawing() { return <Badge />; }';
	assert.match(componentProgramBuild({ code, registry: before }).data.program.registry[0].js, /"i"/);
	assert.match(componentProgramBuild({ code, registry: after }).data.program.registry[0].js, /"b"/);
});

test('a turn of the loop: the model registers, draws with it twice, the registry read back from the log', async () => {
	const log = logMake();
	const { list } = toolsMake(log, async () => ({ code: 0, message: '', data: { width: 300, height: 40, widthPlace: 640 } }));
	// a model that registers a badge and draws with it twice, then says it is done
	const stepList = [
		[{ name: TOOL_COMPONENT_REGISTER, args: { name: 'Badge', code: BADGE, description: 'a pill', example: { label: 'x' } } }],
		[{ name: TOOL_COMPONENT_DRAW, args: { code: 'export default function Drawing() { return <Badge label="one" />; }' } }, { name: TOOL_COMPONENT_DRAW, args: { code: 'export default function Drawing() { return <><Badge label="two" /><Badge label="three" tone="warn" /></>; }' } }],
	];
	let step = 0;
	const complete = async () => {
		const callList = stepList[step];
		step += 1;
		const message = callList
			? { role: 'assistant', content: null, tool_calls: callList.map((call, index) => ({ id: `s${step}c${index}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args) } })) }
			: { role: 'assistant', content: 'Drawn.' };
		return { code: 0, message: '', data: { choices: [{ message, finish_reason: callList ? 'tool_calls' : 'stop' }] } };
	};
	log.add({ role: 'user', content: 'draw badges' });
	const result = await agentTurnRun({
		complete, messageList: log.entryList.map((entry) => entry.message), toolList: list,
		// what a session does: each message whole goes into the log as it comes
		onEvent: (event) => {
			if (event.type === 'message') log.add(event.message);
			if (event.type === 'toolEnd') log.add(event.message, event.isError ? { isError: true } : {});
		},
	});
	assert.equal(result.code, 0);
	const toolAnswerList = log.entryList.filter((entry) => entry.message.role === 'tool').map((entry) => JSON.parse(entry.message.content));
	assert.equal(toolAnswerList.length, 3);
	assert.deepEqual(toolAnswerList[0].registered, { kind: 'component', name: 'Badge' });
	assert.equal(toolAnswerList[1].drawn, true);
	assert.deepEqual(toolAnswerList[2].uses, ['Badge']);
	assert.deepEqual(registryRead(log.entryList, { kindList: KIND_LIST }).itemList.map((item) => item.name), ['Badge']);
});
