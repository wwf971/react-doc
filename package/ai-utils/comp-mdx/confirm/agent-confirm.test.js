import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AgentConfirmStore } from './AgentConfirmStore.js';

const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)) }; };

test('what an assistant asks about first: defaults, the person\'s choices, what is enforced', () => {
	const storage = memory();
	const kindList = [{ id: 'delete', label: 'Deleting a map', isEnforced: true }, { id: 'create', label: 'Making a new map', isAsked: true }, { id: 'edit', label: 'Changing the open map' }];
	const store = new AgentConfirmStore({ kindList, storageKey: 'test.confirm', storage });
	assert.deepEqual(store.kindViewList.map((kind) => [kind.id, kind.isAsked, kind.isEnforced]), [['delete', true, true], ['create', true, false], ['edit', false, false]]);
	assert.equal(store.askedCount, 2);
	assert.equal(store.isAsked('unknown'), true, 'a kind nobody declared is asked about');
	// the person switches: kept; what is enforced stays
	assert.equal(store.askSet('create', false).code, 0);
	assert.equal(store.askSet('edit', true).code, 0);
	assert.equal(store.askSet('delete', false).code, -4);
	assert.equal(store.askSet('nope', true).code, -3);
	assert.deepEqual([store.isAsked('delete'), store.isAsked('create'), store.isAsked('edit')], [true, false, true]);
	const again = new AgentConfirmStore({ kindList, storageKey: 'test.confirm', storage });
	assert.deepEqual([again.isAsked('delete'), again.isAsked('create'), again.isAsked('edit')], [true, false, true]);
	// a choice kept for a kind that became enforced does not switch it off
	storage.setItem('test.confirm', JSON.stringify({ delete: false }));
	assert.equal(new AgentConfirmStore({ kindList, storageKey: 'test.confirm', storage }).isAsked('delete'), true);
});
