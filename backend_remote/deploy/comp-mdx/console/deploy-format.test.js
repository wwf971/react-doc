import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	BUILD_STATE_BY_ID, SECTION_LIST, audienceLabelGet, buildIsOpen, buildWhoText, domainNameProblemGet, editAudienceLabelGet, endpointGroupListBuild,
	deployTargetOfLocationGet, gateBaseGet, gateCookieBuild, gateDestinationGet, gateHrefGet, gatePlaceRead, gateQueryRead, gateReturnHrefGet, hostBuild, hostDomainGet, hostProblemGet, laneListBuild, libraryChoiceSet,
	libraryListText, librarySlotListBuild, memberProblemGet, placeBuild, placeRead, portalRowListBuild, portalShownSet, portalSummaryText,
	toolchainText, urlShortText,
} from './deploy-format.js';
// what the console says of a product
import {
	GATE_INTENT_LIST, PRODUCT_PROBLEM_BY_KIND, SECTION_BY_ID, entryLabelGet, gateAddressGet, gateIntentLabelGet, gateKeyProblemGet, gateListSet, partListSet,
	partPathProblemGet, partPathText, policyText, productLaneListBuild, productStopReasonGet, roleChoiceListBuild, viewLabelGet, wordNextGet,
} from './deploy-format.js';
// what the console says of versions: what a deployment builds, what a build was built of, a product's upgrade
import {
	DEPLOYMENT_PROBLEM_BY_KIND, PIN_CHOICE_LIST, UPGRADE_STATE_BY_ID, buildVersionText, pinSetReasonGet, pinText, pinVersionStartGet, productNewerListBuild,
	productNewerText, productUpgradeReasonGet, productVersionListBuild, versionListText,
} from './deploy-format.js';

test('a place is read from its path and written back', () => {
	assert.deepEqual(placeRead('/'), { section: '', id: '', rest: [] });
	assert.deepEqual(placeRead('/deployment/d1'), { section: 'deployment', id: 'd1', rest: [] });
	assert.deepEqual(placeRead('/build/b1/assets/font'), { section: 'build', id: 'b1', rest: ['assets', 'font'] });
	assert.equal(placeBuild('build', 'b1', ['assets']), '/build/b1/assets');
	assert.equal(placeBuild('address'), '/address');
	assert.deepEqual(SECTION_LIST.filter((section) => section.isFlat).map((section) => section.id), ['address', 'action']);
});

test('a build says who has it while it is not ended, then who made it', () => {
	assert.deepEqual(Object.keys(BUILD_STATE_BY_ID), ['sourcing', 'queued', 'building', 'built', 'failed', 'canceled']);
	assert.equal(buildIsOpen({ status: 'queued' }), true);
	assert.equal(buildIsOpen({ status: 'built' }), false);
	assert.equal(buildIsOpen(null), false);
	assert.equal(buildWhoText({ status: 'queued', builder: null }), 'waiting for a builder');
	assert.equal(buildWhoText({ status: 'building', builder: { name: 'local' } }), 'with the builder local');
	assert.equal(buildWhoText({ status: 'building', builder: null }), 'with a builder');
	assert.equal(buildWhoText({ status: 'built', builder: { name: 'local' } }), 'local');
	assert.equal(buildWhoText({ status: 'canceled', builder: null }), '');
	assert.equal(toolchainText({ name: '@wwf971/react-doc', version: '0.1.0', commit: '7ddbff87451c5d3537c6dc942f3ab620b8623e04+changes' }), '@wwf971/react-doc 0.1.0 at 7ddbff8745');
	assert.equal(toolchainText(null), '');
});

test('who sees and who edits are said in the words of the service', () => {
	const audienceList = [{ id: 'public', label: 'Anybody with the address' }, { id: 'owner', label: 'Only me' }];
	assert.equal(audienceLabelGet(audienceList, 'owner'), 'Only me');
	assert.equal(audienceLabelGet(audienceList, 'later'), 'later');
	assert.equal(audienceLabelGet(undefined, 'public'), 'public');
	assert.equal(editAudienceLabelGet('none'), 'Nobody');
	assert.equal(editAudienceLabelGet('owner'), 'owner');
});

test('a member is one account, listed once, within the limit', () => {
	assert.equal(memberProblemGet('alice', ['bob']), '');
	assert.match(memberProblemGet('  ', []), /Type a user name/);
	assert.match(memberProblemGet('alice smith', []), /no space/);
	assert.match(memberProblemGet('alice', ['alice']), /listed already/);
	assert.match(memberProblemGet('carol', ['alice', 'bob'], 2), /At most 2/);
});

test('the portals of a deployment: the ones the check knows, and the ones it lists that are gone', () => {
	const known = [
		{ portalId: 'docPage:guide/doc', label: 'Documents of Guide', kind: 'doc', alias: 'guide' },
		{ portalId: 'frontend:o1/desk', label: 'Desk of Reading list', kind: 'object', alias: 'sample', objectId: 'o1', objectName: 'Reading list', typeId: 'example.list' },
	];
	const all = portalRowListBuild({ mode: 'all', shownList: [] }, known);
	assert.deepEqual(all.map((row) => row.isShown), [true, true]);
	assert.equal(all[1].of, 'the object Reading list (example.list) of the doc page sample');
	const listed = portalRowListBuild({ mode: 'listed', shownList: ['docPage:guide/doc', 'docPage:old/doc'] }, known);
	assert.deepEqual(listed.map((row) => [row.portalId, row.isShown, row.isKnown]), [['docPage:guide/doc', true, true], ['frontend:o1/desk', false, true], ['docPage:old/doc', true, false]]);
	assert.equal(portalSummaryText({ mode: 'all' }, [{ id: 'all', label: 'Every portal' }]), 'Every portal');
	assert.equal(portalSummaryText({ mode: 'listed', shownList: ['a'] }), '1 portal chosen');
});

test('a portal that is hidden is no longer the one the address opens', () => {
	const portal = { mode: 'listed', shownList: ['a', 'b'], defaultId: 'b', isSwitcherOn: true };
	assert.deepEqual(portalShownSet(portal, 'b', false), { mode: 'listed', shownList: ['a'], defaultId: '', isSwitcherOn: true });
	assert.deepEqual(portalShownSet(portal, 'c', true).shownList, ['a', 'b', 'c']);
	assert.equal(portalShownSet(portal, 'a', false).defaultId, 'b');
});

test('an environment has one slot per library type', () => {
	const environment = { libraryList: [{ libraryType: 'package', libraryId: 'l1', libraryName: 'Packages', revision: 1 }, { libraryType: 'comp-mdx', libraryId: 'l9', libraryName: 'Old', revision: 2 }] };
	const exposed = [{ libraryId: 'l1', name: 'Packages', libraryType: 'package', revision: 3 }, { libraryId: 'l2', name: 'Types', libraryType: 'type', revision: 1 }];
	const slotList = librarySlotListBuild(environment, exposed);
	assert.deepEqual(slotList.map((slot) => slot.libraryType), ['package', 'comp-mdx', 'type']);
	assert.deepEqual([slotList[0].label, slotList[0].revisionLatest, slotList[0].isGone], ['Packages', 3, false]);
	assert.deepEqual([slotList[1].label, slotList[1].isGone, slotList[1].choiceList.length], ['Components', true, 0]);
	assert.deepEqual([slotList[2].chosen, slotList[2].choiceList.length], [null, 1]);
	assert.deepEqual(librarySlotListBuild({ libraryList: [] }, []), []);
	// one slot set: the others kept at their revision, the new one at the revision it has now
	assert.deepEqual(libraryChoiceSet(environment, 'type', exposed[1]), [{ libraryId: 'l1', revision: 1 }, { libraryId: 'l9', revision: 2 }, { libraryId: 'l2' }]);
	assert.deepEqual(libraryChoiceSet(environment, 'comp-mdx', null), [{ libraryId: 'l1', revision: 1 }]);
	assert.equal(libraryListText([]), "the builder's own");
	assert.equal(libraryListText(environment.libraryList), 'Packages, Old');
});

test('an address is a name below an attached domain', () => {
	assert.equal(hostBuild('docs', 'example.dev'), 'docs.example.dev');
	assert.equal(hostBuild(' Docs.Example.dev ', 'example.dev'), 'docs.example.dev');
	assert.equal(hostBuild('https://a.b.example.dev/x', 'example.dev'), 'a.b.example.dev');
	assert.equal(hostDomainGet('docs.example.dev', ['dev', 'example.dev']), 'example.dev');
	assert.equal(hostDomainGet('docs.other.org', ['example.dev']), '');
	assert.equal(hostProblemGet('docs.example.dev', ['example.dev']), '');
	assert.match(hostProblemGet('', ['example.dev']), /Type the name/);
	assert.match(hostProblemGet('do_cs.example.dev', ['example.dev']), /letters, digits/);
	assert.match(hostProblemGet('docs.other.org', ['example.dev']), /below no attached domain \(example.dev\)/);
	assert.match(hostProblemGet('docs.example.dev', []), /No domain is attached/);
	assert.equal(domainNameProblemGet('example.dev'), '');
	assert.match(domainNameProblemGet('example'), /like example.dev/);
	assert.equal(urlShortText('https://docs.example.dev/'), 'docs.example.dev');
	assert.equal(urlShortText('http://127.0.0.1:45203/__site/abc/'), '127.0.0.1:45203/__site/abc');
});

test('the endpoints of the backend are listed by their group', () => {
	const groupList = endpointGroupListBuild([
		{ endpointId: 'api-deploy', kind: 'api', group: 'api' }, { endpointId: 'site-code', kind: 'site', group: 'site' }, { endpointId: 'api-vault', kind: 'api', group: 'api' },
	]);
	assert.deepEqual(groupList.map((group) => [group.id, group.label, group.endpointList.map((one) => one.endpointId)]), [
		['api', 'The apis of the services', ['api-deploy', 'api-vault']], ['site', 'The sites of the portals', ['site-code']],
	]);
});

test('a lane holds a deployment with its environment, its latest build and where it is placed', () => {
	const laneList = laneListBuild({
		deploymentList: [{
			deploymentId: 'd1', environmentId: 'e1', source: { vaultId: 'v1', workspaceId: 'w1', workspaceName: 'Site' },
			buildLatest: { buildId: 'b2', status: 'queued' }, buildReady: { buildId: 'b1', status: 'built' },
			placeList: [{ targetId: 't1', url: 'https://edge/abc/', buildId: 'b0' }, { targetId: 't2', url: 'https://edge/def/', buildId: 'b1' }],
		}, { deploymentId: 'd2', environmentId: 'gone', source: { vaultId: 'v1', workspaceId: 'w9' }, buildLatest: null, buildReady: null, placeList: [] }],
		environmentList: [{ environmentId: 'e1', name: 'Kit' }],
		targetList: [{ targetId: 't1', addressList: [{ host: 'docs.example.dev', url: 'https://docs.example.dev/', status: 'live' }] }, { targetId: 't2', addressList: [] }],
		workspaceList: [{ vaultId: 'v1', workspaceId: 'w1', vaultName: 'Main vault' }],
	});
	assert.equal(laneList[0].environment.name, 'Kit');
	assert.equal(laneList[0].workspace.vaultName, 'Main vault');
	assert.equal(laneList[0].build.buildId, 'b2');
	assert.deepEqual(laneList[0].placeList.map((place) => [place.urlShown, place.isOlder]), [['https://docs.example.dev/', true], ['https://edge/def/', false]]);
	assert.deepEqual([laneList[1].environment, laneList[1].workspace, laneList[1].build, laneList[1].placeList], [undefined, undefined, null, []]);
});

// a product as the overview answers it, for the tests below
const PRODUCT = {
	productId: 'p1', name: 'CV', says: 'Your application documents.', permission: { role: 'product-cv' }, entry: { portalId: 'frontend:w1/desk' },
	partList: [
		{ path: '', deploymentId: 'd1', deploymentName: 'CV workspace', isEntry: true, buildReady: { buildId: 'b2', status: 'built' } },
		{ path: 'guide', deploymentId: 'd2', deploymentName: 'Guide', isEntry: false, buildReady: { buildId: 'b5', status: 'built' } },
	],
	gateList: [
		{ key: 'join', title: 'Make your CV', says: '', intent: 'signUp', policy: 'cv', isDefault: true },
		{ key: 'signin', title: '', says: '', intent: 'signIn', policy: '', isDefault: false },
	],
};

test('products have a place of their own; a target of one is seen by who holds its role', () => {
	assert.equal(SECTION_BY_ID.product.label, 'Products');
	assert.equal(viewLabelGet([{ id: 'owner', label: 'Only me' }], { audience: 'owner' }), 'Only me');
	assert.equal(viewLabelGet([], { audience: 'permission', role: 'product-cv' }), 'Who holds product-cv');
	assert.equal(viewLabelGet([], { audience: 'permission', role: '' }), 'Only its owner (no role)');
	// the audience of a product is no audience a deployment chooses: the status does not list it, and it is still said in words
	assert.equal(audienceLabelGet([{ id: 'owner', label: 'Only me' }], 'permission'), 'The accounts that hold its permission');
});

test('a way in says what its form opens with, and the policy a person registers under', () => {
	assert.deepEqual(GATE_INTENT_LIST.map((one) => one.id), ['signIn', 'signUp']);
	assert.equal(gateIntentLabelGet('signUp'), 'Register');
	assert.equal(gateIntentLabelGet('later'), 'later');
	assert.equal(policyText({ name: 'cv', mode: 'allowList', wayList: ['password', 'google'], roleList: ['doc-storage', 'product-cv'] }), 'the addresses it lists register · by password, google · gives doc-storage, product-cv');
	assert.equal(policyText({ name: 'none', mode: 'closed', wayList: [], roleList: [] }), 'nobody registers · gives no role');
	assert.equal(gateAddressGet('https://edge.example/abc123/', 'join'), 'https://edge.example/abc123/join');
	assert.equal(gateAddressGet('https://cv.example.dev', 'join'), 'https://cv.example.dev/join');
});

test('the word of a way in and the path of a part are one word no other one has', () => {
	assert.equal(gateKeyProblemGet('welcome', PRODUCT), '');
	assert.equal(gateKeyProblemGet('join', PRODUCT, 'join'), '', 'the word it has now is its own');
	assert.match(gateKeyProblemGet('join', PRODUCT), /Another way in/);
	assert.match(gateKeyProblemGet('guide', PRODUCT), /A part of the product is at \/guide/);
	assert.match(gateKeyProblemGet('Join us', PRODUCT), /one word of an address/);
	assert.match(gateKeyProblemGet('__gate', PRODUCT), /one word of an address/);
	assert.match(gateKeyProblemGet('', PRODUCT), /Type the word/);
	assert.equal(partPathProblemGet('docs', PRODUCT), '');
	assert.equal(partPathProblemGet('', PRODUCT, ''), '', 'the entry part stays at /');
	assert.match(partPathProblemGet('', PRODUCT, 'guide'), /CV workspace is at \/: one part is the entry/);
	assert.match(partPathProblemGet('guide', PRODUCT), /Another part is at \/guide/);
	assert.match(partPathProblemGet('signin', PRODUCT), /is a way in of the product/);
	assert.match(partPathProblemGet('Docs!', PRODUCT), /one word of an address/);
	assert.equal(partPathText(''), '/');
	assert.equal(partPathText('guide'), '/guide');
});

test('a word is made of a name, the next free one', () => {
	assert.equal(wordNextGet('Guide site', []), 'guide-site');
	assert.equal(wordNextGet('Guide site', ['guide-site', 'guide-site-2']), 'guide-site-3');
	assert.equal(wordNextGet('履歴書', []), 'part');
	assert.equal(wordNextGet('3D room', []), 'part-3d-room');
	assert.equal(wordNextGet('join', ['join']), 'join-2');
});

test('the ways in of a product are given whole, one of them the default', () => {
	const added = gateListSet(PRODUCT.gateList, '', { key: 'beta', intent: 'signUp', policy: 'beta' });
	assert.deepEqual(added.map((one) => [one.key, one.isDefault]), [['join', true], ['signin', false], ['beta', false]]);
	assert.deepEqual(added[2], { key: 'beta', title: '', says: '', intent: 'signUp', policy: 'beta', isDefault: false });
	const defaulted = gateListSet(PRODUCT.gateList, 'signin', { ...PRODUCT.gateList[1], isDefault: true });
	assert.deepEqual(defaulted.map((one) => [one.key, one.isDefault]), [['join', false], ['signin', true]]);
	const renamed = gateListSet(PRODUCT.gateList, 'join', { ...PRODUCT.gateList[0], key: 'start' });
	assert.deepEqual(renamed.map((one) => [one.key, one.isDefault]), [['start', true], ['signin', false]]);
	// the default one taken out: the first one left is the default
	assert.deepEqual(gateListSet(PRODUCT.gateList, 'join', null).map((one) => [one.key, one.isDefault]), [['signin', true]]);
	assert.deepEqual(gateListSet([], '', { key: 'signin', intent: 'signIn' }), [{ key: 'signin', title: '', says: '', intent: 'signIn', policy: '', isDefault: true }]);
});

test('the parts of a product are given whole: a path and a deployment each', () => {
	assert.deepEqual(partListSet(PRODUCT.partList, undefined, { path: 'notes', deploymentId: 'd3' }), [{ path: '', deploymentId: 'd1' }, { path: 'guide', deploymentId: 'd2' }, { path: 'notes', deploymentId: 'd3' }]);
	assert.deepEqual(partListSet(PRODUCT.partList, 'guide', { path: 'handbook', deploymentId: 'd2' }), [{ path: '', deploymentId: 'd1' }, { path: 'handbook', deploymentId: 'd2' }]);
	assert.deepEqual(partListSet(PRODUCT.partList, '', null), [{ path: 'guide', deploymentId: 'd2' }]);
	assert.deepEqual(partListSet([], undefined, { path: '', deploymentId: 'd1' }), [{ path: '', deploymentId: 'd1' }]);
});

test('a product says why a release of it would have nothing to open', () => {
	assert.equal(productStopReasonGet(PRODUCT), '');
	assert.match(productStopReasonGet({ partList: [] }), /no part yet/);
	assert.match(productStopReasonGet({ partList: [PRODUCT.partList[1]] }), /No part is at \//);
	assert.match(productStopReasonGet({ partList: [PRODUCT.partList[0], { ...PRODUCT.partList[1], buildReady: null }] }), /The part at \/guide \(Guide\) has no build that was built/);
	// every kind of problem the check says has the one thing to do about it
	for (const kind of ['noPart', 'noEntry', 'partGone', 'partNotBuilt', 'noRole', 'policyUnknown', 'policyRoleNotGiven', 'entryUnknown', 'entryNotChecked']) assert.ok(PRODUCT_PROBLEM_BY_KIND[kind].todo, kind);
	assert.deepEqual(Object.keys(PRODUCT_PROBLEM_BY_KIND).filter((kind) => PRODUCT_PROBLEM_BY_KIND[kind].isStop), ['noPart', 'noEntry', 'partGone', 'partNotBuilt']);
});

test('what a permission and an entry are picked among is read from the check', () => {
	const check = {
		roleList: ['doc-storage', 'product-beta', 'product-cv'],
		policyList: [{ name: 'beta', roleList: ['product-beta'] }, { name: 'cv', roleList: ['doc-storage', 'product-cv'] }, { name: 'cv-team', roleList: ['product-cv'] }],
		portalList: [{ portalId: 'docPage:cv/doc', label: 'Documents of CV' }, { portalId: 'frontend:w1/desk', label: 'Desk' }],
	};
	assert.deepEqual(roleChoiceListBuild(check), [
		{ role: 'doc-storage', policyNameList: ['cv'] }, { role: 'product-beta', policyNameList: ['beta'] }, { role: 'product-cv', policyNameList: ['cv', 'cv-team'] },
	]);
	assert.deepEqual(roleChoiceListBuild(undefined), []);
	assert.equal(entryLabelGet(check.portalList, 'frontend:w1/desk'), 'Desk');
	assert.equal(entryLabelGet(check.portalList, ''), 'what its build opens');
	// a portal the part does not list, or whose portals were not read: its id said in words
	assert.equal(entryLabelGet(check.portalList, 'frontend:gone/app'), 'the portal app of an object');
	assert.equal(entryLabelGet(undefined, 'frontend:w1/desk'), 'the portal desk of an object');
	assert.equal(entryLabelGet(undefined, 'docPage:notes/doc'), 'the documents of notes');
	assert.equal(entryLabelGet(undefined, 'something'), 'something');
});

test('the lane of a product: who is let in, its parts, the targets made for it', () => {
	const targetList = [
		{ targetId: 't1', name: 'CV', url: 'https://edge.example/k1/', product: { productId: 'p1', name: 'CV' }, addressList: [{ url: 'https://cv.example.dev/', status: 'live' }], release: { releaseId: 'r1', deploymentId: 'd1', buildId: 'b2' } },
		{ targetId: 't2', name: 'CV preview', url: 'https://edge.example/k2/', product: { productId: 'p1', name: 'CV' }, addressList: [], release: null },
		{ targetId: 't3', name: 'Site', url: 'https://edge.example/k3/', product: null, addressList: [], release: null },
	];
	const releaseList = [{ releaseId: 'r1', partList: [{ path: '', deploymentId: 'd1', buildId: 'b2' }, { path: 'guide', deploymentId: 'd2', buildId: 'b4' }] }];
	const [lane] = productLaneListBuild({ productList: [PRODUCT], targetList, releaseList });
	assert.equal(lane.stopReason, '');
	assert.deepEqual(lane.targetList.map((one) => [one.target.targetId, one.urlShown, one.isShown, one.isOlder]), [
		// the part at /guide was built again since: the target shows an older release
		['t1', 'https://cv.example.dev/', true, true],
		['t2', 'https://edge.example/k2/', false, false],
	]);
	const [fresh] = productLaneListBuild({ productList: [PRODUCT], targetList, releaseList: [{ releaseId: 'r1', partList: [{ path: '', buildId: 'b2' }, { path: 'guide', buildId: 'b5' }] }] });
	assert.equal(fresh.targetList[0].isOlder, false);
	// a release the overview no longer lists: judged by its entry part alone
	const [unlisted] = productLaneListBuild({ productList: [{ ...PRODUCT, partList: [PRODUCT.partList[0]] }], targetList, releaseList: [] });
	assert.equal(unlisted.targetList[0].isOlder, false);
	assert.deepEqual(productLaneListBuild({ productList: [], targetList }), []);
});

test('the way in reads the key of its target and where the visitor wanted to go', () => {
	assert.deepEqual(gateQueryRead('?key=abc123&to=guide%2F%3Fx%3D1'), { key: 'abc123', to: 'guide/?x=1', gate: '' });
	assert.deepEqual(gateQueryRead('?key=abc123&gate=join'), { key: 'abc123', to: '', gate: 'join' });
	assert.deepEqual(gateQueryRead(''), { key: '', to: '', gate: '' });
});

test('a way in knows its target by its own address when the address names no key', () => {
	const place = (search, pathname, hostname = 'edge.example.com') => gatePlaceRead({ search, pathname, hostname });
	// sent there by the edge: the key is in the query
	assert.deepEqual(place('?key=abc123&to=guide/', '/abc123/__gate/'), { key: 'abc123', to: 'guide/', gate: '', host: '', base: '/abc123/' });
	// opened by its plain address (the link of a confirmation email): the word before __gate
	assert.deepEqual(place('', '/abc123/__gate/'), { key: 'abc123', to: '', gate: '', host: '', base: '/abc123/' });
	assert.equal(place('?gate=join', '/__site/abc123/__gate/index.html').key, 'abc123');
	// at a name of a domain the address has no key at all: asked for by its host
	assert.deepEqual(place('?gate=join', '/__gate/', 'CV.example.dev'), { key: '', to: '', gate: 'join', host: 'cv.example.dev', base: '/' });
	// a document showing the mode lies at no way in: it names no target
	assert.deepEqual(place('', '/docs/index.html'), { key: '', to: '', gate: '', host: '', base: '/docs/' });
	assert.equal(gateHrefGet({ base: '/abc123/', key: 'abc123', gate: 'signin' }), '/abc123/__gate/?key=abc123&gate=signin');
	assert.equal(gateHrefGet({ base: '/', key: '', gate: 'join' }), '/__gate/?gate=join');
});

test('the address of the target is the path of the way in up to and without __gate', () => {
	assert.equal(gateBaseGet('/abc123/__gate/'), '/abc123/');
	assert.equal(gateBaseGet('/abc123/__gate/index.html'), '/abc123/');
	assert.equal(gateBaseGet('/__site/abc123/__gate'), '/__site/abc123/');
	assert.equal(gateBaseGet('/__gate/'), '/');
	// a document showing the mode lies at no way in: the folder it lies in
	assert.equal(gateBaseGet('/'), '/');
	assert.equal(gateBaseGet('/docs/index.html'), '/docs/');
});

test('only a place of the target at this origin is gone to', () => {
	const at = (to, base = '/abc123/') => gateDestinationGet({ base, to, origin: 'https://edge.example.com' });
	assert.equal(at('guide/?x=1#top'), '/abc123/guide/?x=1#top');
	assert.equal(at(''), '/abc123/');
	assert.equal(at('?portal=frontend:o1/desk'), '/abc123/?portal=frontend:o1/desk');
	assert.equal(at('https://evil.example.org/'), '/abc123/');
	assert.equal(at('//evil.example.org/'), '/abc123/');
	assert.equal(at('/evil.example.org/', '/'), '/');
	assert.equal(at('\\\\evil.example.org'), '/abc123/');
	assert.equal(at('javascript:alert(1)'), '/abc123/');
	assert.equal(at('../other-target/'), '/abc123/');
	assert.equal(at('guide/../../other-target/'), '/abc123/');
	assert.equal(at('guide/', '/'), '/guide/');
});

test('the cookie of a target lasts as long as the service says, at the path of the target', () => {
	const entered = { cookieName: 'rdg_abc123', token: 'v1.1.2.u.s', maxAgeSec: 43200 };
	assert.equal(gateCookieBuild(entered, '/abc123/', true), 'rdg_abc123=v1.1.2.u.s; Path=/abc123/; Max-Age=43200; SameSite=Lax; Secure');
	assert.equal(gateCookieBuild(entered, '/', false), 'rdg_abc123=v1.1.2.u.s; Path=/; Max-Age=43200; SameSite=Lax');
});

test('a way in opened by a link of an account names its target, and no way in by its word', () => {
	// {target}__gate/?key={key}&auth=…&token=… : the auth layer takes its two parameters off the address,
	// and what is left names the target alone. no gate word: the default way in of the product is asked for
	const place = gatePlaceRead({ search: '?key=abc123', pathname: '/abc123/__gate/', hostname: 'edge.example.com' });
	assert.deepEqual(place, { key: 'abc123', to: '', gate: '', host: '', base: '/abc123/' });
	// read before they are taken off, the parameters of the link are not the way in's
	assert.deepEqual(gatePlaceRead({ search: '?key=abc123&auth=cognito.link&token=lt_1', pathname: '/abc123/__gate/', hostname: 'edge.example.com' }), place);
	// at a name of its own the address has no key: the target is asked for by its host
	assert.deepEqual(gatePlaceRead({ search: '?auth=cognito.link&token=lt_1', pathname: '/__gate/', hostname: 'cv.example.dev' }), { key: '', to: '', gate: '', host: 'cv.example.dev', base: '/' });
	// once let in, the visitor goes to the top of the target, which sends on to the entry of the product
	assert.equal(gateDestinationGet({ base: place.base, to: place.to, origin: 'https://edge.example.com' }), '/abc123/');
});

test('a page knows the target it is served as by the cookie of the gate it was let in with', () => {
	const at = (pathname, cookie, cookiePrefix) => deployTargetOfLocationGet({ pathname, cookie, cookiePrefix });
	// below its key, at the address the backend made
	assert.deepEqual(at('/abc123/', 'rdg_abc123=v1.1.2.u.s'), { key: 'abc123', base: '/abc123/' });
	assert.deepEqual(at('/abc123/guide/index.html', 'theme=dark; rdg_abc123=v1.1.2.u.s; other=1'), { key: 'abc123', base: '/abc123/' });
	assert.deepEqual(at('/__site/abc123/guide/', 'rdg_abc123=t'), { key: 'abc123', base: '/__site/abc123/' });
	// at a name given to the target the path holds no key: the one target that name shows
	assert.deepEqual(at('/guide/', 'rdg_k3product001=t'), { key: 'k3product001', base: '/' });
	assert.deepEqual(at('/', 'rdg_k3product001=t'), { key: 'k3product001', base: '/' });
	// a page served to anybody carries no such cookie: a first word of a path is no key by itself
	assert.equal(at('/abc123/', ''), null);
	assert.equal(at('/docs/index.html', 'theme=dark'), null);
	assert.equal(at('/abc123/', undefined), null);
	assert.equal(deployTargetOfLocationGet(), null);
	// the cookie of another target says nothing of a path that holds its own word... and two say nothing at all
	assert.deepEqual(at('/docs/', 'rdg_abc123=t; rdg_k3product001=t'), null);
	assert.deepEqual(at('/abc123/', 'rdg_k3product001=t; rdg_abc123=t'), { key: 'abc123', base: '/abc123/' });
	// what is no key is no cookie of a gate
	assert.equal(at('/', 'rdg_=t; rdg_UPPER=t; rdg_ab=t'), null);
	// a service that names its cookies otherwise (gate.cookiePrefix of its status)
	assert.deepEqual(at('/abc123/', 'gate_abc123=t', 'gate_'), { key: 'abc123', base: '/abc123/' });
	assert.equal(at('/abc123/', 'gate_abc123=t'), null);
});

// ------------------------------------------------------------------------------ versions

const MOUNT_LIST = [
	{ alias: 'guide', docPageId: 'p1', name: 'Guide', versionLast: 2, versionAt: 2, versionPinned: 1, isMain: true },
	{ alias: 'notes', docPageId: 'p2', name: 'Notes', versionLast: 1, versionAt: 1, versionPinned: 1 },
];

test('what a deployment builds of its doc pages, and what a build was built of', () => {
	assert.equal(pinText({ mode: 'live', versionByDocPageId: {} }, MOUNT_LIST), 'What the doc pages hold now');
	assert.equal(pinText({ mode: 'version', versionByDocPageId: { p2: 1, p1: 1 } }, MOUNT_LIST), 'Version 1 of Guide, 1 of Notes', 'in the order of the mounts');
	assert.equal(pinText({ mode: 'version', versionByDocPageId: { p1: 2, p2: 1 } }, MOUNT_LIST, { isShort: true }), 'guide v2 · notes v1');
	assert.equal(versionListText({ p9: 3 }, MOUNT_LIST), 'Version 3 of a doc page');
	const source = { pinMode: 'version', mountList: [{ alias: 'guide', docPageId: 'p1', name: 'Guide', version: 1 }, { alias: 'notes', docPageId: 'p2', name: 'Notes', version: 0 }] };
	assert.equal(buildVersionText(source), 'Version 1 of Guide, Notes as it was');
	assert.equal(buildVersionText({ pinMode: 'live', mountList: [{ docPageId: 'p1', version: 0 }] }), 'What the doc pages held then');
	assert.equal(buildVersionText({ pinMode: 'version', mountList: source.mountList }, { isShort: true }), 'guide v1 · notes as it was');
});

test('the versions dialog starts at what it names, and says why a choice is not set', () => {
	assert.deepEqual(pinVersionStartGet({ mode: 'version', versionByDocPageId: { p1: 1 } }, MOUNT_LIST), { p1: 1, p2: 1 });
	assert.deepEqual(pinVersionStartGet({ mode: 'live' }, MOUNT_LIST), { p1: 2, p2: 1 });
	const pin = { mode: 'version', versionByDocPageId: { p1: 1, p2: 1 } };
	assert.equal(pinSetReasonGet(pin, 'latest', {}, MOUNT_LIST), '');
	assert.equal(pinSetReasonGet(pin, 'version', { p1: 1, p2: 1 }, MOUNT_LIST), 'It is what it builds now');
	assert.equal(pinSetReasonGet(pin, 'version', { p1: 3, p2: 1 }, MOUNT_LIST), 'Choose a version of every doc page');
	assert.equal(pinSetReasonGet(pin, 'live', {}, MOUNT_LIST), '');
	assert.equal(pinSetReasonGet({ mode: 'live' }, 'live', {}, MOUNT_LIST), 'It is what it builds now');
	assert.equal(pinSetReasonGet({ mode: 'version', versionByDocPageId: { p1: 2, p2: 1 } }, 'latest', {}, MOUNT_LIST), 'It is what it builds now');
	const withNone = [...MOUNT_LIST, { alias: 'sample', docPageId: 'p3', name: 'Sample page', versionLast: 0 }];
	assert.equal(pinSetReasonGet(pin, 'latest', {}, withNone), 'Sample page has no version yet: freeze one in the vault first');
	assert.deepEqual(PIN_CHOICE_LIST.map((one) => one.id), ['live', 'latest', 'version']);
	assert.ok(DEPLOYMENT_PROBLEM_BY_KIND.versionNone.todo && DEPLOYMENT_PROBLEM_BY_KIND.versionGone.todo);
});

test('a product is at the versions its targets show, says what is newer, and why it is not upgraded', () => {
	const pin = { mode: 'version', versionByDocPageId: { p1: 1, p2: 1 } };
	const product = {
		partList: [{ path: '', deploymentId: 'd1', deploymentName: 'Site', pin }],
		placeList: [{ targetId: 't1', partList: [{ path: '', versionByDocPageId: { p1: 1, p2: 1 } }] }],
		upgrade: null,
	};
	assert.deepEqual(productVersionListBuild(product), [{ path: '', deploymentId: 'd1', deploymentName: 'Site', versionByDocPageId: { p1: 1, p2: 1 }, isPlaced: true, isLive: false }]);
	const newerList = productNewerListBuild(product, () => MOUNT_LIST);
	assert.deepEqual(newerList.map((one) => [one.alias, one.at, one.last]), [['guide', 1, 2]]);
	assert.equal(productNewerText(newerList), 'Newer: guide v2');
	assert.equal(productUpgradeReasonGet(product, newerList, true), '');
	assert.match(productUpgradeReasonGet(product, newerList, false), /Reading/);
	assert.match(productUpgradeReasonGet(product, [], true), /nothing newer/);
	assert.match(productUpgradeReasonGet({ ...product, upgrade: { status: 'building' } }, newerList, true), /at work/);
	const live = { ...product, partList: [{ ...product.partList[0], pin: { mode: 'live', versionByDocPageId: {} } }] };
	assert.deepEqual(productNewerListBuild(live, () => MOUNT_LIST), [], 'a part that builds what its doc pages hold has nothing newer');
	assert.match(productUpgradeReasonGet(live, [], true), /No part names versions/);
	// not placed yet: it is at what its parts name
	assert.deepEqual(productVersionListBuild({ ...product, placeList: [] })[0].versionByDocPageId, { p1: 1, p2: 1 });
	assert.deepEqual(Object.keys(UPGRADE_STATE_BY_ID), ['building', 'placed', 'failed']);
});

test('a return of the auth layer the place carried is taken at the way in', () => {
	const href = (to, more = {}) => gateReturnHrefGet({ base: '/abc123/', key: 'abc123', to, ...more });
	// a link of an account opened at the top of a product: the edge sent the visitor here with the place in `to`
	assert.equal(href('?auth=cognito.link&token=lt_1'), '/abc123/__gate/?key=abc123&auth=cognito.link&token=lt_1');
	// at a place below the top, the place is kept without what it carried
	assert.equal(href('guide/?auth=cognito.link&token=lt_1&x=1#top'), '/abc123/__gate/?key=abc123&auth=cognito.link&token=lt_1&x=1&to=guide%2F');
	// what the way in reads of its own address is never taken from the place
	assert.equal(href('?auth=cognito.link&token=lt_1&key=other&gate=join&to=elsewhere'), '/abc123/__gate/?key=abc123&auth=cognito.link&token=lt_1');
	assert.equal(href('?auth=cognito.link&token=lt_1', { gate: 'signin' }), '/abc123/__gate/?key=abc123&gate=signin&auth=cognito.link&token=lt_1');
	// a place that carried no return is left to the way in as it is
	assert.equal(href('?portal=frontend:o1/desk'), '');
	assert.equal(href('guide/'), '');
	assert.equal(href(''), '');
	// what it leads to is read as the way in of the link
	const place = gatePlaceRead({ search: '?key=abc123&auth=cognito.link&token=lt_1', pathname: '/abc123/__gate/', hostname: 'edge.example.com' });
	assert.equal(place.key, 'abc123');
	assert.equal(gateReturnHrefGet({ base: place.base, key: place.key, gate: place.gate, to: place.to }), '');
});
