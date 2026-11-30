import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha1Create } from './doc-sha1.js';
import { assetUploadMatch, assetUploadMetaBuild, assetUploadTaskCreate } from './doc-asset-upload.js';

// an upload in parts as the page runs it (doc_page_impl_asset_storage.md#uploads-in-parts), against
// the uploads of a partition as a fake point answers them: parts signed for their SHA-1, held, a
// part put refused when its body is not what was signed, complete only when every part is there

const sha1Hex = (bytes) => createHash('sha1').update(bytes).digest('hex');
const sha1Base64 = (bytes) => createHash('sha1').update(bytes).digest('base64');
const ok = (data) => ({ code: 0, message: '', data });
const fail = (code, message, data = null) => ({ code, message, data });
const tick = () => new Promise((resolve) => { setTimeout(resolve, 1); });

const bytesMake = (size, seed = 7) => {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index++) bytes[index] = (index * 31 + seed) % 251;
  return bytes;
};

// a point taking uploads in parts: its sessions, the parts it holds; partPut is how a part reaches it
//   putHold   parts from holdFrom on held back until released (to pause while they are on their way)
//   putFail   { [partNumber]: how many of its puts fail first }
function pointFakeCreate({ partSize = 1000 } = {}) {
  const state = { uploadById: new Map(), sequence: 0, callList: [], putList: [], putHold: false, holdFrom: 1, putFail: {}, inFlight: 0, inFlightMax: 0 };
  const sessionOf = (uploadId) => state.uploadById.get(uploadId);
  const publicOf = (one) => ({
    uploadId: one.uploadId, partitionId: 'p1', size: one.size, contentType: one.contentType, partSize: one.partSize, partCount: one.partCount,
    meta: one.meta, status: one.status, timeBegun: '20261130_10000000+09', timeExpire: '20261202_10000000+09', ...(one.hash ? { hash: one.hash } : {}),
  });
  const sizeOfPart = (one, number) => (number < one.partCount ? one.partSize : one.size - one.partSize * (one.partCount - 1));
  const api = {
    offerGet: async () => ok({ offer: { partSizeMin: 100, partSizeDefault: partSize, partSizeMax: 100000, partCountMax: 1000, expireSec: 172800 } }),
    begin: async ({ size, contentType, partSize: asked, meta }) => {
      state.callList.push('begin');
      const one = { uploadId: `u${++state.sequence}`, size, contentType: contentType ?? '', partSize: asked ?? partSize, meta: meta ?? {}, status: 'open', partByNumber: new Map() };
      one.partCount = Math.ceil(size / one.partSize);
      state.uploadById.set(one.uploadId, one);
      return ok({ uploadId: one.uploadId, partSize: one.partSize, partCount: one.partCount, timeExpire: '20261202_10000000+09' });
    },
    partTargetGet: async ({ uploadId, partList }) => {
      state.callList.push('target');
      const one = sessionOf(uploadId);
      if (!one) return fail(-3, 'no such upload');
      return ok({
        partList: partList.map(({ partNumber, sha1 }) => ({ partNumber, size: sizeOfPart(one, partNumber), method: 'PUT', url: `fake://${uploadId}/${partNumber}`, headerMap: { 'x-amz-checksum-sha1': sha1 } })),
        timeExpire: '20261202_10000000+09',
      });
    },
    get: async ({ uploadId }) => {
      state.callList.push('get');
      const one = sessionOf(uploadId);
      if (!one) return fail(-3, 'no such upload');
      return ok({ upload: publicOf(one), partList: [...one.partByNumber.entries()].map(([partNumber, part]) => ({ partNumber, size: part.bytes.length, sha1: part.sha1 })) });
    },
    complete: async ({ uploadId, hash }) => {
      state.callList.push('complete');
      const one = sessionOf(uploadId);
      if (!one) return fail(-3, 'no such upload');
      const missing = [];
      for (let number = 1; number <= one.partCount; number++) if (!one.partByNumber.has(number)) missing.push(number);
      if (missing.length) return fail(-1, 'not whole', { partMissingList: missing, partWrongList: [] });
      one.status = 'complete';
      one.hash = hash;
      one.bytes = Buffer.concat([...one.partByNumber.entries()].sort((a, b) => a[0] - b[0]).map(([, part]) => part.bytes));
      return ok({ uploadId, size: one.size, hash });
    },
    abort: async ({ uploadId }) => {
      state.callList.push('abort');
      state.uploadById.delete(uploadId);
      return ok({});
    },
    list: async () => ok({ uploadList: [...state.uploadById.values()].map(publicOf) }),
  };
  // a part put: refused when its size or SHA-1 is not what was signed, as s3 refuses it
  const partPut = async (target, bytes, { onProgress, signal }) => {
    const [uploadId, numberText] = target.url.replace('fake://', '').split('/');
    const number = Number(numberText);
    state.putList.push(number);
    state.inFlight += 1;
    state.inFlightMax = Math.max(state.inFlightMax, state.inFlight);
    try {
      onProgress(Math.floor(bytes.length / 2));
      await tick();
      while (state.putHold && number >= state.holdFrom && !signal.aborted) await tick();
      if (signal.aborted) return { status: 0, message: 'stopped' };
      if ((state.putFail[number] ?? 0) > 0) {
        state.putFail[number] -= 1;
        return { status: 500 };
      }
      const one = sessionOf(uploadId);
      if (!one) return { status: 404 };
      if (bytes.length !== target.size || sha1Base64(bytes) !== target.headerMap['x-amz-checksum-sha1']) return { status: 400 };
      onProgress(bytes.length);
      one.partByNumber.set(number, { bytes: Buffer.from(bytes), sha1: sha1Base64(bytes) });
      return { status: 200 };
    } finally {
      state.inFlight -= 1;
    }
  };
  return { state, api, partPut };
}

const statusWait = async (task, statusList) => {
  for (let index = 0; index < 2000 && !statusList.includes(task.state.status); index++) await tick();
  assert.ok(statusList.includes(task.state.status), `the task is ${task.state.status}: ${task.state.message}`);
};

test('sha1Create: the SHA-1 of bytes fed in pieces of any length is the SHA-1 of the whole', () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 70001]) {
    const bytes = bytesMake(size);
    for (const piece of [1, 7, 64, 100, 4096]) {
      const hasher = sha1Create();
      for (let offset = 0; offset < size; offset += piece) hasher.update(bytes.subarray(offset, Math.min(size, offset + piece)));
      if (size === 0) hasher.update(new Uint8Array(0));
      assert.equal(hasher.hexGet(), sha1Hex(bytes), `${size} bytes in pieces of ${piece}`);
      assert.equal(hasher.sizeGet(), size);
    }
  }
});

test('an upload in parts: every part sent a few side by side, its progress told, the hash of the whole said at complete', async () => {
  const point = pointFakeCreate();
  const bytes = bytesMake(5500);
  const statusList = [];
  let sizeDoneLast = 0;
  let isProgressBackward = false;
  const task = assetUploadTaskCreate({
    api: point.api, source: new Blob([bytes], { type: 'video/mp4' }), meta: { name: 'film.mp4' }, partParallel: 2, partPut: point.partPut,
    onChange: (state) => {
      if (statusList[statusList.length - 1] !== state.status) statusList.push(state.status);
      if (state.sizeDone < sizeDoneLast) isProgressBackward = true;
      sizeDoneLast = state.sizeDone;
    },
  });
  assert.equal(task.state.status, 'idle');
  task.start();
  const answer = await task.done;
  assert.equal(answer.code, 0, answer.message);
  assert.deepEqual(answer.data, { uploadId: 'u1', size: 5500, hash: sha1Hex(bytes), contentType: 'video/mp4' });
  assert.deepEqual(statusList, ['starting', 'sending', 'completing', 'done']);
  assert.equal(isProgressBackward, false);
  assert.deepEqual([task.state.sizeDone, task.state.partDoneCount, task.state.partCount], [5500, 6, 6]);
  assert.deepEqual([...point.state.putList].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
  assert.ok(point.state.inFlightMax <= 2 && point.state.inFlightMax >= 2, `at most two parts side by side (${point.state.inFlightMax})`);
  const session = point.state.uploadById.get('u1');
  assert.equal(Buffer.compare(session.bytes, Buffer.from(bytes)), 0);
  assert.deepEqual([session.contentType, session.meta], ['video/mp4', { name: 'film.mp4' }]);
});

test('paused while parts are on their way: they are dropped and sent again on resume; what is held is not', async () => {
  const point = pointFakeCreate();
  const bytes = bytesMake(6000);
  const task = assetUploadTaskCreate({ api: point.api, source: new Blob([bytes]), partParallel: 2, partPut: point.partPut });
  // the first two parts arrive, the next two are held on their way
  point.state.putHold = true;
  point.state.holdFrom = 3;
  task.start();
  for (let index = 0; index < 500 && !(point.state.uploadById.get('u1')?.partByNumber.size === 2 && point.state.inFlight === 2); index++) await tick();
  assert.ok(task.state.sizeSending > 0, 'parts on their way count in the progress');
  task.pause();
  assert.equal(task.state.status, 'paused');
  assert.equal(task.state.sizeSending, 0);
  await tick();
  const heldBefore = [...point.state.uploadById.get('u1').partByNumber.keys()].sort();
  assert.deepEqual(heldBefore, [1, 2]);
  point.state.putHold = false;
  point.state.putList.length = 0;
  task.resume();
  const answer = await task.done;
  assert.equal(answer.code, 0, answer.message);
  assert.equal(answer.data.hash, sha1Hex(bytes));
  for (const number of heldBefore) assert.equal(point.state.putList.includes(number), false, `part ${number} is not sent again`);
  assert.equal(Buffer.compare(point.state.uploadById.get('u1').bytes, Buffer.from(bytes)), 0);
});

test('a part refused is tried again; one refused every time stops the task with an error it is resumed from', async () => {
  const point = pointFakeCreate();
  const bytes = bytesMake(3000);
  point.state.putFail = { 2: 1 };
  const task = assetUploadTaskCreate({ api: point.api, source: new Blob([bytes]), partPut: point.partPut, retryWaitMs: 1 });
  task.start();
  assert.equal((await task.done).code, 0);
  assert.equal(point.state.putList.filter((one) => one === 2).length, 2);

  const pointOther = pointFakeCreate();
  pointOther.state.putFail = { 3: 10 };
  const stopped = assetUploadTaskCreate({ api: pointOther.api, source: new Blob([bytes]), partPut: pointOther.partPut, retryMax: 2, retryWaitMs: 1 });
  stopped.start();
  await statusWait(stopped, ['error']);
  assert.match(stopped.state.message, /part 3 was not taken \(500\)/);
  assert.equal(stopped.state.isResumable, true);
  assert.equal(pointOther.state.callList.includes('complete'), false);
  pointOther.state.putFail = {};
  stopped.resume();
  const answer = await stopped.done;
  assert.equal(answer.code, 0, answer.message);
  assert.equal(answer.data.hash, sha1Hex(bytes));
});

test('resumed after a reload: found by its file, the parts held not sent again, a part of the file changed since sent again', async () => {
  const point = pointFakeCreate();
  const bytes = bytesMake(4500);
  const file = new File([bytes], 'scan.pdf', { type: 'application/pdf', lastModified: 1764000000000 });
  const first = assetUploadTaskCreate({ api: point.api, source: file, meta: assetUploadMetaBuild(file), partPut: point.partPut, partParallel: 1 });
  first.start();
  for (let index = 0; index < 500 && (point.state.uploadById.get('u1')?.partByNumber.size ?? 0) < 3; index++) await tick();
  first.pause();
  await tick();
  const heldCount = point.state.uploadById.get('u1').partByNumber.size;
  assert.ok(heldCount >= 3 && heldCount < 5, `parts held: ${heldCount}`);

  // the page is loaded again: the upload of the file is found among those of the partition
  const listed = (await point.api.list()).data.uploadList;
  assert.equal(assetUploadMatch(listed, file)?.uploadId, 'u1');
  assert.equal(assetUploadMatch(listed, new File([bytes], 'other.pdf', { lastModified: 1764000000000 })), undefined);
  // the file changed meanwhile in its second part: that part is sent again, the others held are not
  const bytesChanged = Uint8Array.from(bytes);
  bytesChanged[1500] ^= 0xff;
  point.state.putList.length = 0;
  const second = assetUploadTaskCreate({ api: point.api, source: new Blob([bytesChanged]), uploadIdResume: 'u1', partPut: point.partPut });
  second.start();
  const answer = await second.done;
  assert.equal(answer.code, 0, answer.message);
  assert.equal(answer.data.hash, sha1Hex(bytesChanged));
  assert.equal(point.state.putList.includes(1), false);
  assert.equal(point.state.putList.includes(2), true);
  assert.equal(Buffer.compare(point.state.uploadById.get('u1').bytes, Buffer.from(bytesChanged)), 0);
  assert.equal(point.state.callList.filter((one) => one === 'begin').length, 1);

  // a complete upload not named yet: nothing is sent, the task is done at once
  point.state.putList.length = 0;
  const third = assetUploadTaskCreate({ api: point.api, source: new Blob([bytesChanged]), uploadIdResume: 'u1', partPut: point.partPut });
  third.start();
  assert.deepEqual((await third.done).data, { uploadId: 'u1', size: 4500, hash: sha1Hex(bytesChanged), contentType: 'application/pdf' });
  assert.deepEqual(point.state.putList, []);
});

test('a resume with a file of another size is refused; an upload given up is removed at the point', async () => {
  const point = pointFakeCreate();
  const task = assetUploadTaskCreate({ api: point.api, source: new Blob([bytesMake(2500)]), partPut: point.partPut });
  point.state.putHold = true;
  task.start();
  for (let index = 0; index < 200 && point.state.inFlight === 0; index++) await tick();
  const other = assetUploadTaskCreate({ api: point.api, source: new Blob([bytesMake(2400)]), uploadIdResume: 'u1', partPut: point.partPut });
  other.start();
  await statusWait(other, ['error']);
  assert.match(other.state.message, /the file has 2400 bytes/);
  assert.equal(other.state.isResumable, false);
  assert.equal((await other.done).code, -1, 'settled: nothing to resume');
  // dismissed, it leaves the upload of the other file as it is
  await other.abort();
  assert.equal(point.state.uploadById.has('u1'), true);
  await task.abort();
  assert.equal(task.state.status, 'aborted');
  assert.equal((await task.done).code, -1);
  assert.equal(point.state.uploadById.has('u1'), false);
  assert.equal(point.state.callList.includes('abort'), true);
});

test('a point taking no uploads in parts: the task stops at once, saying why', async () => {
  const api = { offerGet: async () => ok({ offer: null }) };
  const task = assetUploadTaskCreate({ api, source: new Blob([bytesMake(10)]) });
  task.start();
  await statusWait(task, ['error']);
  assert.match(task.state.message, /takes no uploads in parts/);
});
