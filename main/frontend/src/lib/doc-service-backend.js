// The service backends of a page, the pure part (design:
// doc_page_impl_service_dashboard.md#service-backends-of-a-page). The page has one backend of its
// own, the one the development server forwards to ("local"); a doc page declares others
// (.doc-page/service.yaml: backendList), each of a type a package brings, and says the service
// templates it relies on (requireList). DocServiceStore keeps their state; here is what it
// decides with, as functions of plain values:
//
//   serviceBackendStateBuild(patch)             the state of a backend, every key present
//   serviceBackendStateOfAnswerGet(result)      what an answer of a backend says of it:
//                                               { status, code, reason, message, refusal }
//   serviceBackendLevelRefusalGet(state)        what a refused backend asked of the session beyond
//                                               who it is (a second code, a way it began), or null
//   serviceRequireStateBuild(require, list)     whether a requirement is met, and where
//   serviceBackendIdOfTargetGet(target, input)  the backend a call of a target goes to
//
// the codes a backend of a declared type answers are those of its type; the three every type keeps
// (they are the page's, of the auth layer and the remote storage) are read here:
//   -7  nobody is signed in, or the session is not accepted
//   -8  refused, with data.reason
//   -9  not reached
// a refusal of the LEVEL of a session (-7/-8 mfaStepUpRequired, mfaSetupRequired, mfaSignInRequired,
// wayNotAllowed: lib/doc-auth-level.js) is no "signed out": the backend serves the account once the
// session passes it, and the store hands it to the auth layer (levelRefusalTake), which asks the person
// and sends the request again once
import { authLevelRefusalRead } from './doc-auth-level.js';

export const SERVICE_BACKEND_ID_LOCAL = 'local';

export const SERVICE_BACKEND_CODE_SIGN_IN = -7;
export const SERVICE_BACKEND_CODE_REFUSED = -8;
export const SERVICE_BACKEND_CODE_UNREACHABLE = -9;

export const serviceBackendStatusList = ['loading', 'up', 'down', 'signedOut', 'refused', 'typeMissing', 'configInvalid'];
export const serviceRequireStatusList = ['met', 'noInstance', 'templateMissing', 'notAllowed', 'backendMissing', 'signedOut', 'refused', 'loading', 'down'];

// the state of a backend: what it last said, and whether it can be asked now
//   status     loading        being asked, or its session is being read
//              up             it answered its registry for the account signed in
//              down           not reached, or it failed (message)
//              signedOut      it asks an account and nobody is signed in to its auth provider
//              refused        it does not serve the account (reason: roleRequired, mfaSetupRequired, …;
//                             refusal: the answer it refused with, { code, message, data })
//              typeMissing    no package of the page brings its type
//              configInvalid  its config, or its auth provider, does not read (message)
//   info       what it says of itself (its status route), when it was reached
//   account, templateList, instanceList, infraList   its registry, while up
export function serviceBackendStateBuild(patch = {}) {
  return {
    status: 'loading', code: 0, reason: '', message: '', refusal: null, info: null, account: null,
    templateList: [], instanceList: [], infraList: [],
    ...patch,
  };
}

// what a failed answer of a backend says of the backend
export function serviceBackendStateOfAnswerGet(result) {
  const code = Number(result?.code ?? -1);
  const reason = String(result?.data?.reason ?? '');
  const message = String(result?.message ?? '');
  if (code === SERVICE_BACKEND_CODE_SIGN_IN && !reason) return { status: 'signedOut', code, reason, message, refusal: null };
  if (code === SERVICE_BACKEND_CODE_SIGN_IN || code === SERVICE_BACKEND_CODE_REFUSED) {
    return { status: 'refused', code, reason, message, refusal: { code, message, data: result?.data ?? null } };
  }
  return { status: 'down', code, reason, message, refusal: null };
}

// what a refused backend asked of the session beyond who it is, as the auth layer reads it (a second
// code it did not give, a way it did not begin by): what a person can pass, where the page offers it
// on a click. null for a backend that is not refused so, and for an answer kept before refusals were
export function serviceBackendLevelRefusalGet(state) {
  if (state?.status !== 'refused' || !state.refusal) return null;
  return authLevelRefusalRead(state.refusal) ?? null;
}

// the instances of a registry made of a template of a name: by the name each recorded when it was made
export function serviceInstanceListOfTemplateNameGet(instanceList, templateName) {
  return (instanceList ?? []).filter((instance) => instance?.template?.name === templateName);
}

// whether a requirement is met: the template at a backend of the page, and the instances the
// account holds of it there.
//   require       { template, backend ('' any), isRequired, note }
//   backendList   the backends of the page in the order they are looked at, each
//                 { id, label, state }: the local one first when the page has one
//   -> { status, message, backendId, templateId, instanceList }
//   status   met              an instance of the template is held at a backend
//            noInstance       the template is there and may be used: make the first instance
//            notAllowed       the template is there and the account may not use it
//            templateMissing  the backend is up and has no such template (or shows none to this account)
//            backendMissing   the page has no backend of the id named, or none at all
//            signedOut, refused, loading, down     the backend cannot say: its own state
export function serviceRequireStateBuild(require, backendList) {
  const templateName = String(require?.template ?? '');
  const backendIdAsked = String(require?.backend ?? '');
  const candidateList = backendIdAsked ? backendList.filter((backend) => backend.id === backendIdAsked) : backendList;
  const answer = (status, message, backend, patch = {}) => ({ status, message, backendId: backend?.id ?? '', templateId: '', instanceList: [], ...patch });
  if (candidateList.length === 0) {
    return answer('backendMissing', backendIdAsked
      ? `the doc page names no service backend ${backendIdAsked} (.doc-page/service.yaml: backendList)`
      : 'the page has no service backend');
  }
  const nameOf = (backend) => backend.label || backend.id;
  let found;
  for (const backend of candidateList) {
    if (backend.state.status !== 'up') continue;
    const template = backend.state.templateList.find((one) => one.name === templateName);
    const instanceList = serviceInstanceListOfTemplateNameGet(backend.state.instanceList, templateName);
    const templateId = template?.templateId ?? instanceList[0]?.template?.templateId ?? '';
    if (instanceList.length > 0) {
      return answer('met', `${instanceList.length} instance${instanceList.length === 1 ? '' : 's'} at ${nameOf(backend)}`, backend, { templateId, instanceList });
    }
    if (found) continue;
    if (!template) {
      found = answer('templateMissing', `${nameOf(backend)} has no service template ${templateName} for this account`, backend);
    } else if (template.usage && template.usage.isAllowed === false) {
      found = answer('notAllowed', `the account may not use the service template ${templateName} at ${nameOf(backend)}`, backend, { templateId });
    } else {
      found = answer('noInstance', `no instance of ${templateName} yet at ${nameOf(backend)}: make the first one`, backend, { templateId });
    }
  }
  // a backend that has the template says more than one that lacks it
  const upList = candidateList.filter((backend) => backend.state.status === 'up');
  if (found && found.status === 'templateMissing' && upList.length > 1) {
    for (const backend of upList) {
      const template = backend.state.templateList.find((one) => one.name === templateName);
      if (!template) continue;
      const isAllowed = !(template.usage && template.usage.isAllowed === false);
      return answer(isAllowed ? 'noInstance' : 'notAllowed', isAllowed
        ? `no instance of ${templateName} yet at ${nameOf(backend)}: make the first one`
        : `the account may not use the service template ${templateName} at ${nameOf(backend)}`, backend, { templateId: template.templateId });
    }
  }
  if (found && (found.status !== 'templateMissing' || upList.length === candidateList.length)) return found;
  // no backend that is up has it: the first that cannot say decides
  const backend = candidateList.find((one) => one.state.status !== 'up');
  if (!backend) return found;
  const { status, message } = backend.state;
  if (status === 'loading') return answer('loading', `asking ${nameOf(backend)}…`, backend);
  if (status === 'signedOut') return answer('signedOut', message || `sign in to reach ${nameOf(backend)}`, backend);
  if (status === 'refused') return answer('refused', message || `${nameOf(backend)} does not serve this account`, backend);
  return answer('down', message || `${nameOf(backend)} cannot be asked`, backend);
}

// the backend a call of a target goes to: its id ('local' for the backend of the development
// server), or '' with why when none can take it.
//   target   { serviceId } | { templateId, versionId? } | { templateName } | { infra }, and
//            optionally backendId: the backend itself, named
//   input    { backendList: [{ id, state }]   the declared backends
//              requireList: [{ template, backend, state }]
//              local: { isPresent, instanceList, templateList } }
//   -> { backendId, message }
export function serviceBackendIdOfTargetGet(target, input) {
  const { backendList, requireList, local } = input;
  const isDeclared = (id) => backendList.some((backend) => backend.id === id);
  const backendIdGiven = String(target?.backendId ?? '');
  if (backendIdGiven) {
    if (backendIdGiven === SERVICE_BACKEND_ID_LOCAL || isDeclared(backendIdGiven)) return { backendId: backendIdGiven, message: '' };
    return { backendId: '', message: `the page has no service backend ${backendIdGiven}` };
  }
  if (typeof target?.serviceId === 'string' && target.serviceId !== '') {
    const backend = backendList.find((one) => one.state.instanceList.some((instance) => instance.serviceId === target.serviceId));
    if (backend) return { backendId: backend.id, message: '' };
    // an instance no list holds: the local backend's, as before there were others; a page
    // without one asks the backend it has when it has only one
    if (local.isPresent) return { backendId: SERVICE_BACKEND_ID_LOCAL, message: '' };
    if (backendList.length === 1) return { backendId: backendList[0].id, message: '' };
    return { backendId: '', message: `no service backend of the page lists the instance ${target.serviceId}: name its backend (target.backendId)` };
  }
  if (typeof target?.templateName === 'string' && target.templateName !== '') {
    const name = target.templateName;
    // the backend a requirement of that name resolved to, then the one it names
    const require = requireList.find((one) => one.template === name);
    if (require?.state?.backendId) return { backendId: require.state.backendId, message: '' };
    if (require?.backend && isDeclared(require.backend)) return { backendId: require.backend, message: '' };
    if (local.isPresent && (local.templateList.some((one) => one.name === name) || serviceInstanceListOfTemplateNameGet(local.instanceList, name).length > 0)) {
      return { backendId: SERVICE_BACKEND_ID_LOCAL, message: '' };
    }
    const backend = backendList.find((one) => one.state.templateList.some((template) => template.name === name)
      || serviceInstanceListOfTemplateNameGet(one.state.instanceList, name).length > 0);
    if (backend) return { backendId: backend.id, message: '' };
    if (local.isPresent) return { backendId: SERVICE_BACKEND_ID_LOCAL, message: '' };
    if (backendList.length === 1) return { backendId: backendList[0].id, message: '' };
    return { backendId: '', message: `no service backend of the page has a service template ${name}` };
  }
  if (typeof target?.templateId === 'string' && target.templateId !== '') {
    const backend = backendList.find((one) => one.state.templateList.some((template) => template.templateId === target.templateId));
    if (backend) return { backendId: backend.id, message: '' };
  }
  // an infra name, a template by its id: the backend of the development server, as before
  if (local.isPresent) return { backendId: SERVICE_BACKEND_ID_LOCAL, message: '' };
  if (backendList.length === 1) return { backendId: backendList[0].id, message: '' };
  return { backendId: '', message: backendList.length === 0 ? 'the page has no service backend' : 'the target names no service backend of the page (target.backendId)' };
}

// a target as a backend takes it: without the key that named the backend
export function serviceTargetClean(target) {
  if (!target || typeof target !== 'object') return target;
  const { backendId: _backendId, ...rest } = target;
  return rest;
}

// the state of a backend, or of a requirement, as a tone of the page's status classes
// (.doc-status[data-tone]) and a few words
const BACKEND_STATUS_SAYS = {
  loading: { tone: 'busy', text: 'asking' },
  up: { tone: 'ok', text: 'up' },
  down: { tone: 'error', text: 'not reached' },
  signedOut: { tone: 'plain', text: 'signed out' },
  refused: { tone: 'error', text: 'refused' },
  typeMissing: { tone: 'error', text: 'type missing' },
  configInvalid: { tone: 'error', text: 'bad config' },
};
const REQUIRE_STATUS_SAYS = {
  met: { tone: 'ok', text: 'met' },
  noInstance: { tone: 'plain', text: 'no instance' },
  templateMissing: { tone: 'error', text: 'no such template' },
  notAllowed: { tone: 'error', text: 'not allowed' },
  backendMissing: { tone: 'error', text: 'no backend' },
  signedOut: { tone: 'plain', text: 'signed out' },
  refused: { tone: 'error', text: 'refused' },
  loading: { tone: 'busy', text: 'asking' },
  down: { tone: 'error', text: 'not reached' },
};

// reason: why a refused backend refused; one that asks more of the session says what is asked
const LEVEL_REFUSED_SAYS_BY_REASON = {
  mfaStepUpRequired: { tone: 'plain', text: 'a code is asked' },
  mfaSetupRequired: { tone: 'plain', text: 'a second code is asked' },
  mfaSignInRequired: { tone: 'plain', text: 'sign in again' },
  wayNotAllowed: { tone: 'plain', text: 'sign in another way' },
};

export function serviceBackendStatusSaysGet(status, reason = '') {
  if (status === 'refused' && LEVEL_REFUSED_SAYS_BY_REASON[reason]) return LEVEL_REFUSED_SAYS_BY_REASON[reason];
  return BACKEND_STATUS_SAYS[status] ?? { tone: 'plain', text: String(status ?? '') };
}

export function serviceRequireStatusSaysGet(status) {
  return REQUIRE_STATUS_SAYS[status] ?? { tone: 'plain', text: String(status ?? '') };
}
