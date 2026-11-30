import { sha1Create } from './doc-sha1.js';

// An upload in parts, run in the page (design: doc_page_impl_asset_storage.md#uploads-in-parts):
// the bytes of one file sent to a partition whose storage point has the api set upload, a part at
// a time and a few side by side, with its progress; paused and resumed in this page, or after a
// reload by the id of its upload. It is of the storage layer: it knows the uploads of a partition
// (partitionUploadGet of a mode), not what the file becomes; the mode names the completed upload
// in the write making its asset (assetCreate({ upload })).
//
// the file is read once, in order, a part at a time (never whole): each part's SHA-1 is what the
// point signs it with, and the parts feed the SHA-1 of the whole bytes, the hash of the version
//
//   assetUploadTaskCreate({ api, source, contentType?, meta?, partSize?, uploadIdResume?, partParallel?,
//                           retryMax?, partPut?, onChange? })
//     api             { offerGet, begin, partTargetGet, get, complete, abort } of one partition
//     source          a Blob (a File), read by slices
//     contentType     of the bytes; absent: the type of the Blob
//     meta            kept with the upload, to find it again after a reload (assetUploadMetaBuild)
//     partSize        asked of the point (it holds it within its bounds); absent: its default
//     uploadIdResume  an upload begun before (assetUploadMatch of what api.list() answers): the parts
//                     the point holds are not sent again, unless the file has another SHA-1 there now
//     partParallel    parts sent side by side (3)
//     retryMax        tries of a part before the task stops with an error (4); resume() tries again
//     retryWaitMs     the wait before the second try (1000), doubled for each next one, 15 s at most
//     partPut         (target, bytes, { onProgress(loaded), signal }) => Promise<{ status }>: how one
//                     part travels; by default an XMLHttpRequest, which tells how far it got
//     onChange(state) every change of the state
//
//   task   { state, start(), pause(), resume(), abort(), done }
//     state    { status, uploadId, size, partSize, partCount, partDoneCount, sizeDone, sizeSending,
//                speed (bytes a second), timeExpire, message, isResumable, result }
//              status: idle | starting | sending | paused | completing | done | error | aborted
//              result: { uploadId, size, hash, contentType } once done
//     done     Promise<{ code, data?: result, message }>: settled when done (0), given up (-1), or
//              stopped by an error it cannot be resumed from (-1, isResumable false); a task stopped by
//              another error is resumed, or given up, and settles then
export const ASSET_UPLOAD_PART_PARALLEL = 3;
export const ASSET_UPLOAD_RETRY_MAX = 4;
const RETRY_WAIT_MS_DEFAULT = 1000;
const RETRY_WAIT_MAX_MS = 15000;
const SPEED_WINDOW_MS = 5000;

export function assetUploadTaskCreate({
  api, source, contentType, meta, partSize: partSizeAsked, uploadIdResume = '', partParallel = ASSET_UPLOAD_PART_PARALLEL,
  retryMax = ASSET_UPLOAD_RETRY_MAX, retryWaitMs = RETRY_WAIT_MS_DEFAULT, partPut = partPutDefault, onChange,
}) {
  const size = Number(source?.size ?? 0);
  const type = String(contentType || source?.type || '');
  let state = {
    status: 'idle', uploadId: String(uploadIdResume || ''), size, partSize: 0, partCount: 0, partDoneCount: 0,
    sizeDone: 0, sizeSending: 0, speed: 0, timeExpire: '', message: '', isResumable: true, result: undefined,
  };
  // what is known of the parts: the SHA-1 (base64) of each read, those the point holds, the bytes
  // the ones on their way sent so far, and how far the hash of the whole has read in order
  const sha1ByNumber = new Map();
  const heldSha1ByNumber = new Map();
  const doneSet = new Set();
  const sendingLoadedByNumber = new Map();
  const hasher = sha1Create();
  let hashedCount = 0;
  let isSessionRead = false;
  // a run is one pass of the loop; pause and abort end it (a stale run stops at its next step)
  let runId = 0;
  const controllerSet = new Set();
  const speedSampleList = [];
  let doneSettle;
  const done = new Promise((resolve) => { doneSettle = resolve; });

  const sizeOfPart = (number) => (number < state.partCount ? state.partSize : size - state.partSize * (state.partCount - 1));
  const patch = (change) => {
    state = { ...state, ...change };
    onChange?.(state);
  };
  const progressPatch = () => {
    let sizeSending = 0;
    for (const loaded of sendingLoadedByNumber.values()) sizeSending += loaded;
    let sizeDone = 0;
    for (const number of doneSet) sizeDone += sizeOfPart(number);
    const timeNow = Date.now();
    speedSampleList.push([timeNow, sizeDone + sizeSending]);
    while (speedSampleList.length > 2 && speedSampleList[0][0] < timeNow - SPEED_WINDOW_MS) speedSampleList.shift();
    const [timeFirst, sizeFirst] = speedSampleList[0];
    const speed = timeNow > timeFirst ? Math.max(0, Math.round(((sizeDone + sizeSending - sizeFirst) * 1000) / (timeNow - timeFirst))) : state.speed;
    patch({ sizeDone, sizeSending, partDoneCount: doneSet.size, speed });
  };
  // stopped by an error: one it is resumed from keeps it open; one it is not (no uploads at the
  // point, another file, the upload gone) settles it, and it holds no session of its own
  const fail = (message, isResumable = true) => {
    for (const controller of controllerSet) controller.abort();
    controllerSet.clear();
    sendingLoadedByNumber.clear();
    runId += 1;
    patch({ status: 'error', message, isResumable, sizeSending: 0, speed: 0 });
    if (!isResumable) doneSettle({ code: -1, message });
  };

  const partRead = async (number) => {
    const start = (number - 1) * state.partSize;
    const buffer = await source.slice(start, start + sizeOfPart(number)).arrayBuffer();
    return new Uint8Array(buffer);
  };

  // one part to the point: a target asked (its url is valid a few minutes), the bytes put, tried again
  // after a wait when it fails. answers 'done', 'stopped' (paused or given up) or an error message
  const partSend = async (run, number, bytes) => {
    for (let attempt = 0; attempt <= retryMax; attempt++) {
      if (run !== runId) return 'stopped';
      if (attempt > 0) {
        await waitMs(Math.min(RETRY_WAIT_MAX_MS, retryWaitMs * 2 ** (attempt - 1)));
        if (run !== runId) return 'stopped';
      }
      const target = await api.partTargetGet({ uploadId: state.uploadId, partList: [{ partNumber: number, sha1: sha1ByNumber.get(number) }] });
      if (run !== runId) return 'stopped';
      if (target.code === -3) return `the upload is gone at the point (expired, or given up elsewhere): ${target.message}`;
      if (target.code !== 0) {
        if (attempt === retryMax) return `part ${number}: ${target.message}`;
        continue;
      }
      const one = target.data?.partList?.[0];
      if (target.data?.timeExpire) patch({ timeExpire: target.data.timeExpire });
      const controller = new AbortController();
      controllerSet.add(controller);
      sendingLoadedByNumber.set(number, 0);
      const put = await partPut(one, bytes, {
        signal: controller.signal,
        onProgress: (loaded) => {
          if (run !== runId) return;
          sendingLoadedByNumber.set(number, Math.min(loaded, bytes.length));
          progressPatch();
        },
      }).catch((error) => ({ status: 0, message: String(error?.message ?? error) }));
      controllerSet.delete(controller);
      sendingLoadedByNumber.delete(number);
      if (run !== runId) return 'stopped';
      if (put.status >= 200 && put.status < 300) {
        doneSet.add(number);
        progressPatch();
        return 'done';
      }
      progressPatch();
      if (attempt === retryMax) return `part ${number} was not taken (${put.status || put.message || 'not reached'})`;
    }
    return `part ${number} was not taken`;
  };

  // the session: begun, or read again (the parts held, with their SHA-1s)
  const sessionEnsure = async (run) => {
    if (isSessionRead) return true;
    if (!state.uploadId) {
      const offered = await api.offerGet();
      if (run !== runId) return false;
      if (offered.code !== 0 || !offered.data?.offer) {
        fail(offered.message || 'the storage point takes no uploads in parts', offered.code !== 0);
        return false;
      }
      const begun = await api.begin({ size, contentType: type || undefined, ...(partSizeAsked ? { partSize: partSizeAsked } : {}), ...(meta ? { meta } : {}) });
      // begun while it was paused: the session is kept all the same, and resumed later
      if (begun.code === 0) {
        state = { ...state, uploadId: begun.data.uploadId, partSize: begun.data.partSize, partCount: begun.data.partCount, timeExpire: begun.data.timeExpire ?? '' };
        isSessionRead = true;
        // given up while it was being begun: the point removes it at once
        if (state.status === 'aborted') void Promise.resolve(api.abort({ uploadId: begun.data.uploadId })).catch(() => undefined);
      }
      if (run !== runId) return false;
      if (begun.code !== 0) {
        fail(begun.message, begun.code !== -10 && begun.code !== -1);
        return false;
      }
      patch({});
      return true;
    }
    const got = await api.get({ uploadId: state.uploadId });
    if (run !== runId) return false;
    if (got.code !== 0) {
      fail(got.message, got.code !== -3);
      return false;
    }
    const upload = got.data.upload;
    if (Number(upload.size) !== size) {
      fail(`the file has ${size} bytes, the upload ${state.uploadId} was begun for ${upload.size}: choose the same file`, false);
      return false;
    }
    patch({ partSize: upload.partSize, partCount: upload.partCount, timeExpire: upload.timeExpire ?? '' });
    if (upload.status === 'complete') {
      // completed before and not named by a write yet: nothing is sent, the mode names it
      for (let number = 1; number <= upload.partCount; number++) doneSet.add(number);
      progressPatch();
      finish({ uploadId: state.uploadId, size, hash: upload.hash, contentType: upload.contentType || type });
      return false;
    }
    heldSha1ByNumber.clear();
    for (const one of got.data.partList ?? []) if (one.sha1 && Number(one.size) === sizeOfPart(one.partNumber)) heldSha1ByNumber.set(one.partNumber, one.sha1);
    isSessionRead = true;
    return true;
  };

  const finish = (result) => {
    runId += 1;
    patch({ status: 'done', message: '', sizeDone: size, sizeSending: 0, speed: 0, partDoneCount: state.partCount, result });
    doneSettle({ code: 0, data: result, message: '' });
  };

  // one pass: every part not sent yet read in order (the hash of the whole fed as it goes), a part
  // the point holds with the same SHA-1 not sent again, the rest sent a few side by side
  const run = async () => {
    const run = ++runId;
    patch({ status: state.uploadId && isSessionRead ? 'sending' : 'starting', message: '' });
    if (!await sessionEnsure(run)) return;
    patch({ status: 'sending' });
    progressPatch();
    const sendingSet = new Set();
    let message = '';
    const sendStart = (number, bytes) => {
      const sending = partSend(run, number, bytes).then((answer) => {
        sendingSet.delete(sending);
        if (answer !== 'done' && answer !== 'stopped' && !message) message = answer;
      });
      sendingSet.add(sending);
    };
    for (let number = 1; number <= state.partCount; number++) {
      if (run !== runId || message) break;
      if (doneSet.has(number) && number <= hashedCount) continue;
      while (sendingSet.size >= Math.max(1, partParallel)) await Promise.race(sendingSet);
      if (run !== runId || message) break;
      let bytes;
      try {
        bytes = await partRead(number);
      } catch (error) {
        message = `the file was not read (part ${number}): ${String(error?.message ?? error)}`;
        break;
      }
      if (run !== runId) break;
      if (number === hashedCount + 1) {
        hasher.update(bytes);
        hashedCount = number;
      }
      if (!sha1ByNumber.has(number)) sha1ByNumber.set(number, await sha1Base64(bytes));
      if (run !== runId) break;
      if (doneSet.has(number)) continue;
      if (heldSha1ByNumber.get(number) === sha1ByNumber.get(number)) {
        doneSet.add(number);
        progressPatch();
        continue;
      }
      sendStart(number, bytes);
    }
    await Promise.all(sendingSet);
    if (run !== runId) return;
    if (message) {
      fail(message, !/is gone at the point/.test(message));
      return;
    }
    if (doneSet.size < state.partCount || hashedCount < state.partCount) {
      fail(`${state.partCount - doneSet.size} part(s) were not sent`);
      return;
    }
    patch({ status: 'completing', sizeSending: 0 });
    const completed = await api.complete({ uploadId: state.uploadId, hash: hasher.hexGet() });
    if (run !== runId) return;
    if (completed.code !== 0) {
      // a part the point does not hold after all is sent again on resume
      for (const number of [...(completed.data?.partMissingList ?? []), ...(completed.data?.partWrongList ?? [])]) {
        doneSet.delete(number);
        heldSha1ByNumber.delete(number);
      }
      fail(completed.message, completed.code !== -3);
      return;
    }
    finish({ uploadId: state.uploadId, size, hash: completed.data.hash, contentType: type });
  };

  const stop = (status, message = '') => {
    runId += 1;
    for (const controller of controllerSet) controller.abort();
    controllerSet.clear();
    sendingLoadedByNumber.clear();
    patch({ status, message, sizeSending: 0, speed: 0 });
  };

  const task = {
    get state() { return state; },
    done,
    start: () => {
      if (state.status !== 'idle') return;
      void run();
    },
    // the parts on their way are dropped (sent again on resume); what the point holds stays
    pause: () => {
      if (!['starting', 'sending'].includes(state.status)) return;
      stop('paused');
    },
    resume: () => {
      if (!(state.status === 'paused' || (state.status === 'error' && state.isResumable))) return;
      speedSampleList.length = 0;
      void run();
    },
    // given up: the point removes what it holds of it
    abort: async () => {
      if (state.status === 'done' || state.status === 'aborted') return;
      const isSessionOwn = !(state.status === 'error' && !state.isResumable);
      stop('aborted');
      if (state.uploadId && isSessionOwn) await Promise.resolve(api.abort({ uploadId: state.uploadId })).catch(() => undefined);
      doneSettle({ code: -1, message: 'the upload was given up' });
    },
  };
  return task;
}

// what an upload keeps of its file, to be found again after a reload: its name, size and time
export function assetUploadMetaBuild(file) {
  return { name: String(file?.name ?? ''), size: Number(file?.size ?? 0), timeModified: Number(file?.lastModified ?? 0) };
}

// the upload of a file among those a partition has not named yet (api.list()): the newest open or
// complete one begun for a file of the same name, size and time; undefined when none
export function assetUploadMatch(uploadList, file) {
  const wanted = assetUploadMetaBuild(file);
  const list = (uploadList ?? []).filter((one) => Number(one.size) === wanted.size && one.meta?.name === wanted.name
    && Number(one.meta?.size) === wanted.size && Number(one.meta?.timeModified) === wanted.timeModified);
  return list[list.length - 1];
}

const waitMs = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function sha1Base64(bytes) {
  let digest;
  if (globalThis.crypto?.subtle) digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', bytes));
  else {
    const hasher = sha1Create();
    hasher.update(bytes);
    digest = hasher.digestGet();
  }
  let binary = '';
  for (const one of digest) binary += String.fromCharCode(one);
  return btoa(binary);
}

// a part put by an XMLHttpRequest, which tells how far the body got; fetch where there is none
function partPutDefault(target, bytes, { onProgress, signal }) {
  if (typeof XMLHttpRequest === 'undefined') {
    return fetch(target.url, { method: target.method || 'PUT', headers: target.headerMap ?? {}, body: bytes, signal })
      .then((response) => {
        onProgress?.(bytes.length);
        return { status: response.status };
      });
  }
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open(target.method || 'PUT', target.url);
    for (const [name, value] of Object.entries(target.headerMap ?? {})) request.setRequestHeader(name, String(value));
    request.upload.onprogress = (event) => onProgress?.(event.loaded);
    request.onload = () => resolve({ status: request.status });
    request.onerror = () => resolve({ status: 0, message: 'the part was not sent (network)' });
    request.onabort = () => resolve({ status: 0, message: 'stopped' });
    signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(bytes);
  });
}
