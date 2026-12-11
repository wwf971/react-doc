import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceNavProviderBuild, templateViewOfPath } from './ServiceNav.js';

const store = {
	isServed: true, infraList: [], instanceList: [],
	templateList: [{ templateId: 't1', name: 'llm', expose: { meta: { label: 'LLM endpoints' } } }],
	templateGet(id) { return this.templateList.find((one) => one.templateId === id); },
	instanceGet() { return undefined; },
};

test('a view of a template is a place of its own: an address opens it', () => {
	const nav = serviceNavProviderBuild(store, 'Services');
	assert.equal(templateViewOfPath('/template/t1/manage'), 'manage');
	assert.equal(templateViewOfPath('/template/t1'), '');
	assert.equal(templateViewOfPath('/template/t1/nothing'), '');
	assert.equal(templateViewOfPath('/instance/s1/manage'), '');
	assert.equal(nav.isFound('/template/t1/manage'), true);
	assert.equal(nav.isFound('/template/t1/api'), true);
	assert.equal(nav.isFound('/template/t1/nothing'), false);
	assert.equal(nav.isFound('/template/t1/manage/more'), false);
	assert.equal(nav.isFound('/template/gone/manage'), false);
	assert.equal(nav.isFound('/instance/s1/manage'), false);
	assert.equal(nav.labelGet('/template/t1/manage'), 'Manage');
	assert.equal(nav.labelGet('/template/t1'), 'LLM endpoints');
});
