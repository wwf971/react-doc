import { conversationKeeperCreate, conversationTableMemoryCreate } from './conversation-keeper.js';

// The conversations of a page kept in the browser (../../doc/README.md#conversations-kept): the
// keeper of a page without a service that keeps them (a static site asking a model itself). They
// are there again after the page was closed, FOR WHOEVER USES THIS BROWSER, and only in it: no
// account, no other device. Emptying the data of the site removes them.
//
//   conversationKeeperBrowserCreate({ name }) -> keeper (conversation-keeper.js)
//     name   what the page keeps them under ('my-app.assistant'): a database of the browser of
//            its own, so two apps served from one address never read each other's
//
// Kept in the IndexedDB of the browser: a conversation is long, and its entries carry pictures
// (what a person put in, what a tool answered) as their bytes, far past what the local storage of
// a browser takes. Two stores: `head` (a conversation, by its id) and `entry` (an entry at its
// place, by [conversationId, seq]); an append adds rows, and never rewrites a log.
//
// A browser that gives no database (a private window of some, a page that may not use storage)
// keeps them in memory: the conversation lasts as long as the page, and keeper.isVolatile says so.

const STORE_HEAD = 'head';
const STORE_ENTRY = 'entry';
const DATABASE_VERSION = 1;

function requestDone(request) {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('the browser did not answer'));
	});
}

function transactionDone(transaction) {
	return new Promise((resolve, reject) => {
		transaction.oncomplete = () => resolve();
		transaction.onerror = () => reject(transaction.error ?? new Error('the browser did not keep it'));
		transaction.onabort = () => reject(transaction.error ?? new Error('the browser did not keep it'));
	});
}

export function conversationTableIndexedDbCreate(databaseName, factory = globalThis.indexedDB) {
	let opened = null;
	const open = () => {
		if (!opened) {
			opened = new Promise((resolve, reject) => {
				const request = factory.open(databaseName, DATABASE_VERSION);
				request.onupgradeneeded = () => {
					const database = request.result;
					if (!database.objectStoreNames.contains(STORE_HEAD)) database.createObjectStore(STORE_HEAD, { keyPath: 'id' });
					if (!database.objectStoreNames.contains(STORE_ENTRY)) database.createObjectStore(STORE_ENTRY, { keyPath: ['conversationId', 'seq'] });
				};
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error ?? new Error('the browser gives no database'));
				request.onblocked = () => reject(new Error('the database is in use by an older page: close the other tabs of this site'));
			});
			// asked again after a failure
			opened.catch(() => { opened = null; });
		}
		return opened;
	};
	const rangeOf = (conversationId) => globalThis.IDBKeyRange.bound([conversationId, 0], [conversationId, Number.MAX_SAFE_INTEGER]);
	return {
		headList: async () => requestDone((await open()).transaction(STORE_HEAD).objectStore(STORE_HEAD).getAll()),
		headGet: async (id) => (await requestDone((await open()).transaction(STORE_HEAD).objectStore(STORE_HEAD).get(id))) ?? null,
		headPut: async (head) => {
			const transaction = (await open()).transaction(STORE_HEAD, 'readwrite');
			transaction.objectStore(STORE_HEAD).put(head);
			await transactionDone(transaction);
		},
		headRemove: async (id) => {
			const transaction = (await open()).transaction(STORE_HEAD, 'readwrite');
			transaction.objectStore(STORE_HEAD).delete(id);
			await transactionDone(transaction);
		},
		entryList: async (conversationId) => {
			const rowList = await requestDone((await open()).transaction(STORE_ENTRY).objectStore(STORE_ENTRY).getAll(rangeOf(conversationId)));
			return rowList.map((row) => row.entry);
		},
		entryAdd: async (conversationId, entryList, seqFirst) => {
			const transaction = (await open()).transaction(STORE_ENTRY, 'readwrite');
			const store = transaction.objectStore(STORE_ENTRY);
			entryList.forEach((entry, index) => store.put({ conversationId, seq: seqFirst + index, entry }));
			await transactionDone(transaction);
		},
		entryRemove: async (conversationId) => {
			const transaction = (await open()).transaction(STORE_ENTRY, 'readwrite');
			transaction.objectStore(STORE_ENTRY).delete(rangeOf(conversationId));
			await transactionDone(transaction);
		},
	};
}

export function conversationKeeperBrowserCreate({ name = 'ai-utils' } = {}) {
	const isOffered = typeof globalThis.indexedDB?.open === 'function' && typeof globalThis.IDBKeyRange?.bound === 'function';
	const keeper = conversationKeeperCreate({
		id: `browser:${name}`,
		table: isOffered ? conversationTableIndexedDbCreate(`ai-utils.conversation.${name}`) : conversationTableMemoryCreate(),
	});
	return { ...keeper, isVolatile: !isOffered };
}
