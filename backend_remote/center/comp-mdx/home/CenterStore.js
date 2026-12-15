import { makeAutoObservable, observable, runInAction } from 'mobx';
import { CODE_NOT_ALLOWED, remoteApiCreate } from '../../../console/comp-mdx/kit/RemoteApi.js';
import { serviceStateBuild } from './center-format.js';

// What the home of a management center read of the services it shows: for each one, what it is
// (GET /status) and what the account signed in holds there (GET /account). It asks through the
// client every console of the remote backend uses (remote-console: RemoteApi.js), as the person
// signed in, and keeps nothing else: a block is a summary, the console of a service is its portal.
//
//   connect({ serviceList, urlByKey, providerRef, authStore })   which services, reached where, with whose session
//   load()                                                        every service asked, at once
//   serviceGet(key) -> { url, status, account, isReading }        what one answered so far

const CONSUMER = { kind: 'component', id: 'remote-center', label: 'Management center' };

export class CenterStore {
	// key -> { url, api, status, account, isReading }
	serviceByKey = observable.map({}, { deep: false });
	providerRef = '';
	authStore = null;
	// the subject of the session the accounts were read for: another one signing in reads again
	subjectRead = '';
	signature = '';

	constructor() {
		makeAutoObservable(this, { authStore: false, signature: false });
	}

	// the services turned to. the same ones again change nothing (a render calls this)
	connect({ serviceList, urlByKey, providerRef, authStore }) {
		const signature = JSON.stringify([providerRef, serviceList.map((service) => [service.key, urlByKey[service.key] ?? ''])]);
		this.authStore = authStore ?? null;
		if (signature === this.signature) return false;
		this.signature = signature;
		this.providerRef = String(providerRef ?? '');
		this.subjectRead = '';
		this.serviceByKey.clear();
		for (const service of serviceList) {
			const url = String(urlByKey[service.key] ?? '');
			this.serviceByKey.set(service.key, {
				url,
				api: url ? remoteApiCreate({
					url, credentialGet: (option) => this.credentialGet(option), word: `${service.label.toLowerCase()} service`,
					// what a service asks of the session beyond who it is: the auth layer asks the person, once
					levelRefusalTake: (result) => this.levelRefusalTake(result),
				}) : null,
				status: undefined, account: undefined, isReading: false,
			});
		}
		return true;
	}

	credentialGet({ isFresh = false } = {}) {
		if (!this.providerRef || !this.authStore) return Promise.resolve({ code: -7, message: 'the center names no auth provider' });
		return this.authStore.credentialGet(this.providerRef, { consumer: CONSUMER, isFresh });
	}

	// a refusal of the level of the session (a second code, a way it began) handed to the auth layer:
	// true once the session passes it. isAsked: the person asked (a button of a block)
	levelRefusalTake(result, option = {}) {
		if (!this.providerRef || !this.authStore?.levelRefusalTake) return Promise.resolve(false);
		return this.authStore.levelRefusalTake(this.providerRef, result, option);
	}

	// the step-up a block offers: once passed, every service is read again (each may have asked it)
	async stepUp(key) {
		const isPassed = await this.levelRefusalTake(this.serviceByKey.get(key)?.account, { isAsked: true });
		if (isPassed) await this.load();
	}

	get isSignedIn() {
		return Boolean(this.providerRef && this.authStore?.sessionGet(this.providerRef).status === 'signedIn');
	}

	get identity() {
		return this.isSignedIn ? this.authStore.sessionGet(this.providerRef).identity : undefined;
	}

	serviceGet(key) {
		return this.serviceByKey.get(key);
	}

	// the state of one service as the home says it (center-format.js)
	stateGet(key) {
		const service = this.serviceByKey.get(key);
		if (!service) return serviceStateBuild({ url: '' });
		return serviceStateBuild({ url: service.url, status: service.status, account: this.isSignedIn ? service.account : undefined, roleList: this.identity?.roleList ?? [] });
	}

	get isReading() {
		return [...this.serviceByKey.values()].some((service) => service.isReading);
	}

	// every service asked at once: what it is, and, signed in, what the account holds there
	async load() {
		this.subjectRead = this.identity?.subject ?? '';
		await Promise.all([...this.serviceByKey.keys()].map((key) => this.serviceLoad(key)));
	}

	patch(key, change) {
		const service = this.serviceByKey.get(key);
		if (service) this.serviceByKey.set(key, { ...service, ...change });
	}

	async serviceLoad(key) {
		const service = this.serviceByKey.get(key);
		if (!service?.api || service.isReading) return;
		this.patch(key, { isReading: true });
		const status = await service.api.statusGet();
		runInAction(() => this.patch(key, { status }));
		let account;
		if (status.code === 0 && this.isSignedIn) {
			account = await service.api.request('GET', '/account');
			// a role given since the session began is in a credential made anew: asked once before
			// "no role" is said, as the consoles do
			if (account.code === CODE_NOT_ALLOWED && account.data?.reason === 'roleRequired') {
				await this.credentialGet({ isFresh: true });
				account = await service.api.request('GET', '/account');
			}
		}
		runInAction(() => this.patch(key, { account, isReading: false }));
	}
}
