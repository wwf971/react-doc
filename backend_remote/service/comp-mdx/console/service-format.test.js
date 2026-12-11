import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	apiCallReasonGet, apiIsPageCallable, configChangedKeyList, configDraftBuild, configIsEqual, configValueRead, instancePauseSays, instanceStateGet, modeText,
	paramListText, paramStartBuild, paramText, paramTextRead, templateIsPaused, templateNameSays, templateNewReasonGet, templatePauseSays, templateStateGet,
	templateStateText, usageText, useText,
} from './service-format.js';

test('who may use a template, in words', () => {
	assert.equal(useText({ audience: 'none' }), 'nobody');
	assert.equal(useText(undefined), 'nobody');
	assert.equal(useText({ audience: 'account' }), 'every account');
	assert.equal(useText({ audience: 'member', nameList: [], roleList: ['product-livestream'] }), 'the role product-livestream');
	assert.equal(useText({ audience: 'member', nameList: ['ada', 'bo'], roleList: ['a', 'b'] }), '2 listed accounts, 2 roles');
	assert.equal(useText({ audience: 'member', nameList: [], roleList: [] }), 'nobody is listed yet');
	assert.equal(useText({ audience: 'member', nameList: [], roleList: [] }, false), 'the accounts and roles listed');
	assert.equal(useText({ audience: 'member', nameList: [], roleList: ['a'] }, false), 'the role a');
});

test('the instances an account holds of a template, of how many it may', () => {
	assert.equal(usageText({ usage: { isAllowed: true, instanceCount: 2, instanceCountMax: 3 } }), '2 of 3');
	assert.equal(usageText({ usage: { isAllowed: false, instanceCount: 0, instanceCountMax: 0 } }), '—');
	assert.equal(usageText({ usage: { isAllowed: false, instanceCount: 1, instanceCountMax: 3 } }), '1 · no more');
	assert.equal(modeText({ expose: { instance: { mode: 'single' } } }), 'one per account');
	assert.equal(modeText({ expose: {} }), 'several per account');
});

test('why no instance is made now', () => {
	const template = { status: 'ready', expose: { instance: { mode: 'multiple' } }, usage: { isAllowed: true, instanceCount: 1, instanceCountMax: 3 } };
	assert.equal(templateNewReasonGet(template), '');
	assert.match(templateNewReasonGet({ ...template, usage: { isAllowed: true, instanceCount: 3, instanceCountMax: 3 } }), /as many instances of it as it may \(3\)/);
	assert.match(templateNewReasonGet({ ...template, usage: { isAllowed: false, instanceCount: 0, instanceCountMax: 0 } }), /may not make an instance/);
	assert.match(templateNewReasonGet({ ...template, expose: { instance: { mode: 'single' } }, usage: { isAllowed: true, instanceCount: 1, instanceCountMax: 3 } }), /one instance per account/);
	assert.match(templateNewReasonGet({ ...template, status: 'error', message: 'its provider does not answer' }), /provider does not answer/);
});

test('a parameter as its declaration reads', () => {
	assert.equal(paramText({ name: 'linkId', isRequired: true, schema: { type: 'string' } }), 'linkId: string');
	assert.equal(paramText({ name: 'durationMinute', isRequired: false, schema: { type: 'integer', default: 0 } }), 'durationMinute: integer = 0');
	assert.equal(paramText({ name: 'passcode', isRequired: false, schema: { type: 'string', default: '' } }), 'passcode: string = ""');
	assert.equal(paramText({ name: 'name', isRequired: false, schema: { type: 'string' } }), 'name: string?');
	assert.equal(paramListText({ paramList: [] }), 'none');
	assert.equal(paramListText({ paramList: [{ name: 'a', isRequired: true, schema: { type: 'string' } }, { name: 'b', isRequired: false, schema: { type: 'boolean', default: true } }] }), 'a: string, b: boolean = true');
});

test('the parameters a call starts with, and what was typed', () => {
	const api = { paramList: [
		{ name: 'linkId', isRequired: true, schema: { type: 'string' } },
		{ name: 'durationMinute', isRequired: false, schema: { type: 'integer', default: 0 } },
		{ name: 'name', isRequired: false, schema: { type: 'string', default: null } },
	] };
	assert.deepEqual(paramStartBuild(api), { linkId: '', durationMinute: 0 });
	assert.deepEqual(paramTextRead(''), { code: 0, data: {} });
	assert.deepEqual(paramTextRead('{ "linkId": "l1" }'), { code: 0, data: { linkId: 'l1' } });
	assert.equal(paramTextRead('[1]').code, -1);
	assert.equal(paramTextRead('{ linkId }').code, -1);
	assert.equal(apiIsPageCallable({ callerKindList: ['page', 'service'] }), true);
	assert.equal(apiIsPageCallable({ callerKindList: ['public'] }), false);
});

test('how an instance stands', () => {
	assert.equal(instanceStateGet({ status: 'ready', isEnabled: true, templateState: 'current' }).label, 'ready');
	assert.equal(instanceStateGet({ status: 'disabled', isEnabled: false }).tone, 'plain');
	assert.equal(instanceStateGet({ status: 'error', message: 'its provider refused' }).title, 'its provider refused');
	assert.equal(instanceStateGet({ status: 'ready', isEnabled: true, templateState: 'gone' }).label, 'no template');
	assert.equal(templateStateText({ templateState: 'newer' }), 'has a newer version now');
	assert.equal(templateStateText({ templateState: 'gone' }), 'no longer registered');
});

test('a template that is paused, and what it means for its instances', () => {
	const template = { status: 'ready', state: 'paused', stateNote: 'its provider is moved', expose: { instance: { mode: 'multiple' } }, usage: { isAllowed: true, instanceCount: 0, instanceCountMax: 3 } };
	assert.equal(templateIsPaused(template), true);
	assert.equal(templateIsPaused({ state: 'active' }), false);
	// a subsystem that says no state has active templates
	assert.equal(templateStateGet({}), 'active');
	assert.equal(templateStateGet(template), 'paused');
	assert.equal(templatePauseSays(template), 'Paused by whoever runs the backend: its provider is moved');
	assert.equal(templatePauseSays({ state: 'paused', stateNote: '' }), 'Paused by whoever runs the backend');
	assert.equal(templatePauseSays({ state: 'active', stateNote: 'back' }), '');
	assert.equal(templateNameSays('Conversations', template), 'Conversations · paused');
	assert.equal(templateNameSays('Conversations', { state: 'active' }), 'Conversations');
	assert.match(templateNewReasonGet(template), /paused by whoever runs the backend: no instance is made/);
	// its own state before the state of its template: disabled is what the account did
	const instance = { status: 'ready', isEnabled: true, templateState: 'current', isTemplatePaused: true };
	assert.deepEqual([instanceStateGet(instance).label, instanceStateGet(instance).tone], ['template paused', 'plain']);
	assert.match(instanceStateGet(instance).title, /its calls are refused until the template is active again/);
	assert.equal(instanceStateGet({ ...instance, status: 'disabled', isEnabled: false }).label, 'disabled');
	assert.equal(instanceStateGet({ ...instance, isTemplatePaused: false }).label, 'ready');
	assert.equal(templateStateText(instance), 'paused · the version it was made of');
	assert.equal(templateStateText({ ...instance, templateState: 'newer' }), 'paused · has a newer version now');
	assert.match(instancePauseSays(instance, template), /^Its template is paused by whoever runs the backend: its calls are refused until the template is active again \(its provider is moved\)\.$/);
	assert.match(instancePauseSays(instance, undefined), /active again\.$/);
	assert.equal(instancePauseSays({ ...instance, isTemplatePaused: false }, template), '');
});

test('why an api of an instance is not called now', () => {
	const api = { name: 'roomGet', callerKindList: ['public'] };
	assert.equal(apiCallReasonGet({ isEnabled: true }, { callerKindList: ['page'] }), '');
	assert.match(apiCallReasonGet({ isEnabled: true }, api, false), /answered to public, not to a page/);
	assert.match(apiCallReasonGet({ isEnabled: false }, { callerKindList: ['page'] }), /disabled/);
	assert.match(apiCallReasonGet({ isEnabled: true, isTemplatePaused: true }, { callerKindList: ['page'] }), /template is paused/);
});

test('the settings of an instance as a draft', () => {
	const defineList = [
		{ key: 'profile', type: 'string', default: '' },
		{ key: 'durationMinute', type: 'integer', default: 120 },
		{ key: 'isLlhlsOn', type: 'boolean', default: true },
	];
	const config = { durationMinute: 90, extra: 'kept' };
	const draft = configDraftBuild(defineList, config);
	assert.deepEqual(draft, { durationMinute: 90, extra: 'kept', profile: '', isLlhlsOn: true });
	assert.deepEqual(configChangedKeyList(defineList, config, draft), []);
	assert.deepEqual(configChangedKeyList(defineList, config, { ...draft, isLlhlsOn: false, durationMinute: 60 }), ['durationMinute', 'isLlhlsOn']);
	assert.equal(configIsEqual({ a: 1 }, { a: 1 }), true);
	assert.equal(configIsEqual({ a: 1 }, { a: 1, b: undefined }), true);
	assert.equal(configIsEqual({ a: 1 }, { a: 2 }), false);
	assert.equal(configValueRead(defineList[1], '45.4'), 45);
	assert.equal(configValueRead({ type: 'number' }, '1.5'), 1.5);
	assert.equal(configValueRead(defineList[2], true), true);
	assert.equal(configValueRead(defineList[0], 7), '7');
});
