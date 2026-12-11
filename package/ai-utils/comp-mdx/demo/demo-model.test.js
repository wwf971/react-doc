import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentTurnRun } from '../agent/agent-loop.js';
import { DEMO_SOURCE_LIST, DEMO_TOOL_NAME, demoModelCreate, demoReferenceResolve, demoToolListCreate } from './demo-model.js';

// a turn of the scripted model, without its waits
async function turnRun(text) {
	const eventList = [];
	const result = await agentTurnRun({
		complete: demoModelCreate({ delay: 0 }),
		messageList: [{ role: 'user', content: text }],
		toolList: demoToolListCreate({ delay: 0, timeGet: () => Date.UTC(2026, 0, 1, 3, 4) }),
		onEvent: (event) => eventList.push(event),
	});
	return { result, eventList };
}

test('the scripted model writes its answer a word at a time', async () => {
	const { result, eventList } = await turnRun('hello');
	assert.equal(result.code, 0);
	assert.equal(result.data.messageList.length, 1);
	assert.match(result.data.messageList[0].content, /written by a script/);
	assert.ok(eventList.filter((event) => event.type === 'delta').length > 10);
	assert.ok(result.data.usage.total_tokens > 0);
});

test('on the word time it calls its tool, and says what the tool answered', async () => {
	const { result, eventList } = await turnRun('what time is it?');
	assert.equal(result.code, 0);
	assert.equal(result.data.stepCount, 2);
	const [asked, answered, said] = result.data.messageList;
	assert.equal(asked.tool_calls[0].function.name, DEMO_TOOL_NAME);
	assert.equal(asked.content, 'Let me look at the clock.');
	assert.deepEqual(JSON.parse(answered.content), { time: '12:04', zone: '+09' });
	assert.match(said.content, /\*\*12:04\*\* in the zone `\+09`/);
	assert.equal(eventList.find((event) => event.type === 'toolEnd').isError, false);
});

test('on the word broken its tool fails, and the turn goes on', async () => {
	const { result, eventList } = await turnRun('a broken call');
	assert.equal(result.code, 0);
	assert.equal(eventList.find((event) => event.type === 'toolEnd').isError, true);
	assert.deepEqual(JSON.parse(result.data.messageList[1].content), { error: 'no zone is written nowhere' });
	assert.match(result.data.messageList[2].content, /could not answer: \*no zone is written nowhere\*/);
});

test('on the word think it says what it reasons first; on fail the turn fails with its message', async () => {
	const thought = await turnRun('think about it');
	assert.ok(thought.eventList.some((event) => event.type === 'delta' && event.reasoningText.includes('First: what does it ask?')));
	assert.match(thought.result.data.messageList[0].content, /After some thought/);
	const failed = await turnRun('please fail now');
	assert.equal(failed.result.code, -1);
	assert.match(failed.result.message, /fails when it reads the word "fail"/);
	assert.deepEqual(failed.result.data.messageList, []);
});

test('a stopped turn keeps what was written, and waits for nothing more', async () => {
	const abort = new AbortController();
	let deltaCount = 0;
	const result = await agentTurnRun({
		complete: demoModelCreate({ delay: 1 }),
		messageList: [{ role: 'user', content: 'a long answer please' }],
		signal: abort.signal,
		onEvent: (event) => {
			if (event.type !== 'delta') return;
			deltaCount += 1;
			if (deltaCount === 5) abort.abort();
		},
	});
	assert.equal(result.code, -11);
	assert.equal(result.data.messageList.length, 1);
	assert.ok(result.data.messageList[0].content.startsWith('A long answer'));
});

test('the sources of the demonstration: one answers at once, one later', async () => {
	const [documentSource, personSource] = DEMO_SOURCE_LIST;
	assert.deepEqual(documentSource.search('start'), [{ id: 'doc-start', label: 'Getting started', detail: 'guide/start.md' }]);
	assert.equal(documentSource.search('').length, 5);
	assert.deepEqual(await personSource.search('aiko'), [{ id: 'person-aiko', label: 'Aiko Tanaka', detail: 'design' }]);
	assert.equal(demoReferenceResolve({ id: 'doc-start' }).data.text, 'How a first page is made: a folder, an entry, a document.');
	assert.equal(demoReferenceResolve({ id: 'nobody' }).code, -1);
});
