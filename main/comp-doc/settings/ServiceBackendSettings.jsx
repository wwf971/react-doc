import { observer } from 'mobx-react-lite';
import { Cloud, LoaderCircle, LogIn, Plug, Plus, RotateCw, Server, Trash2, TriangleAlert } from '../../frontend/UICommon.js';
import { useDocStores } from '../../frontend/src/store/context.js';
import { serviceBackendLevelRefusalGet, serviceBackendStatusSaysGet, serviceRequireStatusSaysGet, SERVICE_BACKEND_ID_LOCAL } from '../../frontend/src/lib/doc-service-backend.js';
import { authLevelActionLabelGet, authLevelRefusalTextGet } from '../../frontend/src/lib/doc-auth-level.js';
import { timeTextDisplay } from '../../frontend/src/lib/time-text.js';
import { DocTable } from '../kit/index.js';
import { ServiceCard, StatusSays, ViewHead } from './ServiceSettingsParts.jsx';
import '../service/DocService.css';

// The Services tab, the part of the backends a doc page declares and of what it relies on
// (design: doc_page_impl_service_dashboard.md#service-backends-of-a-page). The page has one
// backend of its own, the one the development server forwards to; a doc page says others in its
// service.yaml (backendList), each of a type a package brings, and the service templates it relies
// on (requireList). Their state is DocServiceStore's (backendList, requireList); here:
//
//   BackendGroup    the cards of the group Backends of the overview: this machine, then one per
//                   declared backend (its label, its type, its state), and what did not read
//   RequireGroup    the cards of the group Relies on: the template, where, whether it is met, the
//                   one thing to do
//   BackendView     one declared backend: where it is and who is signed in, why it cannot be asked
//                   and what to do, what the doc pages rely on there, its templates (+ New makes an
//                   instance at once) and the instances of the account (disable, delete)
//
// A backend is asked when the page starts, when its session changes, after a write and by the
// refresh of the tab: nothing here asks on a timer.

const LOCAL_SAYS_BY_STATUS = {
  none: { tone: 'plain', text: 'none' },
  loading: { tone: 'busy', text: 'asking' },
  up: { tone: 'ok', text: 'up' },
  down: { tone: 'error', text: 'down' },
};

// what a requirement card says under its state: the one thing to do
const REQUIRE_DO_BY_STATUS = {
  noInstance: 'make the first one',
  signedOut: 'sign in',
  refused: 'see the backend',
  notAllowed: 'ask whoever runs it',
  templateMissing: 'see the backend',
  backendMissing: 'declare it',
  down: 'see the backend',
};

// ---------- the overview ----------

export const BackendGroup = observer(function BackendGroup() {
  const { serviceStore } = useDocStores();
  const problemList = serviceStore.serviceDeclared.problemList;
  const localSays = LOCAL_SAYS_BY_STATUS[serviceStore.backendStatus] ?? LOCAL_SAYS_BY_STATUS.none;
  return (
    <div className="doc-service-group">
      <div className="doc-service-settings-subtitle" title="where services are asked: the backend of this machine, and the ones a doc page declares in its service.yaml (backendList)">Backends</div>
      <div className="doc-service-card-list">
        <ServiceCard
          icon={<Server size={20} aria-hidden="true" />}
          name="This machine"
          badgeList={<span className="doc-badge-outline" title="the service backend the development server forwards to: its folders are those of the doc pages">local</span>}
          status={<StatusSays tone={localSays.tone} text={localSays.text} />}
          title={serviceStore.backendStatus === 'up'
            ? 'the service backend of this machine: its kernel, the doc pages it mounted, the problems of its scan'
            : serviceStore.unavailableReason || 'the service backend of this machine'}
          onSelect={() => serviceStore.settingsViewSet('server')}
        />
        {serviceStore.backendList.map((backend) => <BackendCard key={backend.id} backend={backend} />)}
      </div>
      {problemList.map((problem, index) => (
        <div key={`${problem.file}:${index}`} className="doc-service-error" role="alert">{problem.file}: {problem.message}</div>
      ))}
    </div>
  );
});

const BackendCard = observer(function BackendCard({ backend }) {
  const { serviceStore } = useDocStores();
  const type = serviceStore.backendTypeGet(backend.type);
  const says = serviceBackendStatusSaysGet(backend.state.status, backend.state.reason);
  return (
    <ServiceCard
      icon={<Cloud size={20} aria-hidden="true" />}
      name={backend.label}
      group={backend.docPageAlias ? `page ${backend.docPageAlias}` : ''}
      badgeList={<span className="doc-badge-outline" title={type?.description || `the service backend type ${backend.type}`}>{type?.label ?? backend.type}</span>}
      status={<StatusSays tone={says.tone} text={says.text} />}
      title={backend.state.message || `the backend ${backend.id}, declared by the doc page ${backend.docPageAlias}`}
      onSelect={() => serviceStore.settingsBackendSelect(backend.id)}
    />
  );
});

export const RequireGroup = observer(function RequireGroup() {
  const { serviceStore } = useDocStores();
  const requireList = serviceStore.requireList;
  if (requireList.length === 0) return null;
  return (
    <div className="doc-service-group">
      <div className="doc-service-settings-subtitle" title="the service templates the doc pages rely on (service.yaml: requireList): met when the account holds an instance at a backend of the page">Relies on</div>
      <div className="doc-service-card-list">
        {requireList.map((require) => <RequireCard key={`${require.docPageAlias}:${require.backend}:${require.template}`} require={require} />)}
      </div>
    </div>
  );
});

const RequireCard = observer(function RequireCard({ require }) {
  const { serviceStore } = useDocStores();
  const says = serviceRequireStatusSaysGet(require.state.status);
  const backendId = require.state.backendId || require.backend;
  const backend = serviceStore.backendGet(backendId);
  const where = backendId === SERVICE_BACKEND_ID_LOCAL ? 'this machine' : backend?.label ?? backendId;
  const thingToDo = REQUIRE_DO_BY_STATUS[require.state.status] ?? '';
  return (
    <ServiceCard
      icon={<Plug size={20} aria-hidden="true" />}
      name={require.template}
      group={where ? `at ${where}` : 'at any backend'}
      badgeList={require.isRequired ? null : <span className="doc-badge-outline" title="the doc page works without it">optional</span>}
      status={(
        <span className="doc-service-require-state">
          <StatusSays tone={says.tone} text={says.text} />
          {thingToDo ? <span>{thingToDo}</span> : null}
        </span>
      )}
      title={[require.state.message, require.note, `said by the doc page ${require.docPageAlias}`].filter(Boolean).join('\n')}
      onSelect={() => {
        if (backend) serviceStore.settingsBackendSelect(backend.id);
        else if (backendId === SERVICE_BACKEND_ID_LOCAL || !backendId) serviceStore.settingsViewSet('server');
      }}
    />
  );
});

// ---------- one declared backend ----------

function FactRow({ label, title, children }) {
  return (
    <div className="doc-fact" title={title}>
      <span className="doc-fact-label">{label}</span>
      <span className="doc-fact-value">{children}</span>
    </div>
  );
}

// the access rules a backend says of itself, in words: "doc-page-user, or doc-page-manage with MFA"
function accessRuleListText(ruleList) {
  if (!Array.isArray(ruleList) || ruleList.length === 0) return '';
  return ruleList.map((rule) => `${rule?.role || 'any account'}${rule?.isMfaRequired ? ' with MFA' : ''}`).join(', or ');
}

export const BackendView = observer(function BackendView({ backend }) {
  const { serviceStore, authStore } = useDocStores();
  const { state } = backend;
  const type = serviceStore.backendTypeGet(backend.type);
  const says = serviceBackendStatusSaysGet(state.status, state.reason);
  const providerRef = serviceStore.backendProviderRefGet(backend);
  const provider = providerRef ? authStore?.providerGet(providerRef) : undefined;
  const session = providerRef ? authStore?.sessionGet(providerRef) : undefined;
  const accountName = state.account?.userName || state.account?.name || (session?.status === 'signedIn' ? session.identity?.userName || session.identity?.name : '') || '';
  const requireList = serviceStore.requireList.filter((require) => (require.state.backendId || require.backend) === backend.id);
  const configEntryList = Object.entries(backend.config ?? {}).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value));
  const serves = accessRuleListText(state.info?.access?.use);
  return (
    <div className="doc-service-area">
      <ViewHead Icon={Cloud} name={backend.label} note="service backend">
        <span className="doc-badge-outline" title={type?.description || `the service backend type ${backend.type}`}>{type?.label ?? backend.type}</span>
        <StatusSays tone={says.tone} text={says.text} title={state.message} />
      </ViewHead>
      <div className="doc-fact-grid">
        {configEntryList.map(([key, value]) => (
          <FactRow key={key} label={key === 'url' ? 'Address' : key} title={String(value)}>{String(value)}</FactRow>
        ))}
        <FactRow label="Type" title={type?.description}>{backend.type}</FactRow>
        <FactRow label="Declared by" title={`the service.yaml of the doc page ${backend.docPageAlias}`}>{backend.docPageAlias ? `page ${backend.docPageAlias}` : 'the page'}</FactRow>
        <FactRow label="Signs in with" title={providerRef}>{providerRef ? provider?.name || providerRef : 'nobody'}</FactRow>
        {accountName ? <FactRow label="Account">{accountName}</FactRow> : null}
        {serves ? <FactRow label="Serves" title={`who the backend serves, as it says itself: ${serves}`}>{serves}</FactRow> : null}
      </div>
      <BackendStateNotice backend={backend} providerRef={providerRef} providerName={provider?.name || providerRef} />
      {requireList.length > 0 ? (
        <div className="doc-service-group">
          <div className="doc-service-settings-subtitle" title="what the doc pages rely on at this backend (service.yaml: requireList)">Relies on</div>
          {requireList.map((require) => <RequireLine key={`${require.docPageAlias}:${require.template}`} backend={backend} require={require} />)}
        </div>
      ) : null}
      {state.status === 'up' ? (
        <>
          <BackendTemplateTable backend={backend} />
          <BackendInstanceTable backend={backend} />
        </>
      ) : null}
    </div>
  );
});

// why a backend cannot be asked, and the one thing to do about it
const BackendStateNotice = observer(function BackendStateNotice({ backend, providerRef, providerName }) {
  const { serviceStore, authStore } = useDocStores();
  const { state } = backend;
  if (state.status === 'up') return null;
  if (state.status === 'loading') {
    return (
      <div className="doc-status" role="status">
        <LoaderCircle size={12} aria-hidden="true" className="doc-spin" />
        <span>{state.message || `asking ${backend.label}…`}</span>
      </div>
    );
  }
  const isSignedOut = state.status === 'signedOut';
  const roleList = (state.info?.access?.use ?? []).map((rule) => rule?.role).filter(Boolean);
  // it asks more of the session than who it is (a second code, a way it began): the person passes it
  // here, then the backend is asked again
  const levelRefusal = serviceBackendLevelRefusalGet(state);
  const hint = levelRefusal
    ? authLevelRefusalTextGet(levelRefusal)
    : state.status === 'refused' && state.reason === 'roleRequired' && roleList.length > 0
      ? 'An account admin gives the account one of these roles; then ask again.'
      : state.status === 'typeMissing'
        ? 'The doc page names that package in the packageList of its entry.'
        : '';
  return (
    <div className="doc-service-notice" data-error={isSignedOut ? undefined : ''} role={isSignedOut ? 'status' : 'alert'}>
      <div className="doc-service-notice-title">
        <TriangleAlert size={15} aria-hidden="true" />
        <span>{BACKEND_NOTICE_TITLE_BY_STATUS[state.status] ?? 'The backend cannot be asked'}</span>
      </div>
      <div className="doc-service-notice-message">{state.message}</div>
      {hint ? <div className="doc-service-notice-hint">{hint}</div> : null}
      <div className="doc-service-settings-line">
        {isSignedOut && providerRef && authStore ? (
          <button type="button" className="doc-button" data-primary="" onClick={() => void authStore.signInOpen(providerRef, { reason: `The service backend ${backend.label} asks an account.` })}>
            <LogIn size={12} aria-hidden="true" />
            <span>Sign in to {providerName}</span>
          </button>
        ) : null}
        {levelRefusal && providerRef && authStore ? (
          <button
            type="button" className="doc-button" data-primary=""
            onClick={async () => {
              if (await authStore.levelRefusalTake(providerRef, state.refusal, { isAsked: true })) void serviceStore.backendRefresh(backend.id);
            }}
          >
            <span>{authLevelActionLabelGet(levelRefusal)}</span>
          </button>
        ) : null}
        {state.status === 'down' || state.status === 'refused' ? (
          <button type="button" className="doc-button" disabled={serviceStore.isBackendRefreshing} onClick={() => void serviceStore.backendRefresh(backend.id)}>
            {serviceStore.isBackendRefreshing ? <LoaderCircle size={12} aria-hidden="true" className="doc-spin" /> : <RotateCw size={12} aria-hidden="true" />}
            <span>Ask again</span>
          </button>
        ) : null}
      </div>
    </div>
  );
});

const BACKEND_NOTICE_TITLE_BY_STATUS = {
  signedOut: 'Nobody is signed in',
  refused: 'The backend does not serve this account',
  down: 'The backend was not reached',
  typeMissing: 'No package of the page brings its type',
  configInvalid: 'Its declaration does not read',
};

// one thing a doc page relies on at this backend: the template, whether it is met, the one thing to do
const RequireLine = observer(function RequireLine({ backend, require }) {
  const { serviceStore } = useDocStores();
  const says = serviceRequireStatusSaysGet(require.state.status);
  const create = serviceStore.settings.create;
  return (
    <div className="doc-service-settings-line">
      <Plug size={12} aria-hidden="true" />
      <span>{require.template}</span>
      <StatusSays tone={says.tone} text={says.text} />
      <span className="doc-service-settings-muted">{require.state.message}{require.note ? ` · ${require.note}` : ''}{require.isRequired ? '' : ' · optional'}</span>
      {require.state.status === 'noInstance' ? (
        <button
          type="button"
          className="doc-button doc-service-button"
          disabled={create.status === 'submitting'}
          title={`make an instance of ${require.template} at ${backend.label}, with a name and the config its template gives`}
          onClick={() => void serviceStore.instanceCreate({ backendId: backend.id, templateName: require.template })}
        >
          {create.status === 'submitting' ? <LoaderCircle size={11} aria-hidden="true" className="doc-spin" /> : <Plus size={11} aria-hidden="true" />}
          <span>New</span>
        </button>
      ) : null}
    </div>
  );
});

// why an instance of a template cannot be made now: { text (a few words, shown in place of the
// button), reason (the whole of it) }, or undefined when it can
function templateNewReasonGet(template) {
  if (template.status && template.status !== 'ready') {
    return { text: 'not ready', reason: `the template is in ${template.status}${template.message ? `: ${template.message}` : ''}` };
  }
  const usage = template.usage;
  if (usage && usage.isAllowed === false) return { text: 'not allowed', reason: 'the account may not use this template' };
  const isSingle = template.expose?.instance?.mode === 'single';
  const max = isSingle ? 1 : usage?.instanceCountMax;
  if (max !== undefined && max !== null && Number(usage?.instanceCount ?? 0) >= Number(max)) {
    return Number(max) === 1
      ? { text: 'one at most', reason: 'the account holds its one instance of this template' }
      : { text: 'limit reached', reason: `the account holds as many instances of this template as it may (${max})` };
  }
  return undefined;
}

// the templates of a backend the account may use, each with how many instances it holds; + New
// makes one at once (a name and the config of the template: changed afterwards, where it is shown)
const BackendTemplateTable = observer(function BackendTemplateTable({ backend }) {
  const { serviceStore } = useDocStores();
  const create = serviceStore.settings.create;
  const columnList = [
    {
      id: 'name', label: 'Template', width: 170,
      render: (template) => <span title={template.description || template.expose?.meta?.description}>{template.expose?.meta?.label || template.name}</span>,
    },
    { id: 'id', label: 'Name', width: 120, render: (template) => <span className="doc-service-settings-muted">{template.name}</span> },
    { id: 'kind', label: 'Kind', width: 60, render: (template) => template.kind ?? 'app' },
    {
      id: 'usage', label: 'Instances', width: 90, align: 'right',
      render: (template) => {
        const usage = template.usage ?? {};
        const count = Number(usage.instanceCount ?? 0);
        const isSingle = template.expose?.instance?.mode === 'single';
        const max = isSingle ? 1 : usage.instanceCountMax;
        return <span title={isSingle ? 'an account holds one instance of this template at most' : 'the instances the account holds, of how many it may'}>{max === undefined || max === null ? count : `${count} of ${max}`}</span>;
      },
    },
    {
      id: 'new', label: '', width: 110, minWidth: 96, align: 'right',
      render: (template) => {
        const reason = templateNewReasonGet(template);
        if (reason) return <span className="doc-service-settings-muted" title={reason.reason}>{reason.text}</span>;
        return (
          <button
            type="button"
            className="doc-button doc-service-button"
            disabled={create.status === 'submitting'}
            title={`make an instance of ${template.name} at once, with a name and the config its template gives`}
            onClick={() => void serviceStore.instanceCreate({ backendId: backend.id, templateId: template.templateId })}
          >
            {create.status === 'submitting' ? <LoaderCircle size={11} aria-hidden="true" className="doc-spin" /> : <Plus size={11} aria-hidden="true" />}
            <span>New</span>
          </button>
        );
      },
    },
  ];
  return (
    <div className="doc-service-group">
      <div className="doc-service-settings-subtitle" title="the service templates this backend offers the account: an instance is made of one">
        Templates <span className="doc-service-settings-muted">{backend.state.templateList.length}</span>
      </div>
      <DocTable
        tableId={`doc-service-backend-template.${backend.id}`}
        columnList={columnList}
        rowList={backend.state.templateList}
        rowIdGet={(template) => template.templateId}
        emptyText="This backend offers the account no service template."
        rowCountMax={8}
      />
      {create.status === 'error' ? <div className="doc-service-error" role="alert">{create.message}</div> : null}
    </div>
  );
});

// the instances the account holds at a backend: disabled and enabled in their row, and removed
// after a question asked under the table (the row asked about is lit), never in a dialog
const BackendInstanceTable = observer(function BackendInstanceTable({ backend }) {
  const { serviceStore } = useDocStores();
  const { settings } = serviceStore;
  const isSubmitting = settings.enableSet.status === 'submitting' || settings.delete.status === 'submitting';
  const instanceAsked = backend.state.instanceList.find((instance) => instance.serviceId === settings.serviceIdDeleteAsked);
  const columnList = [
    { id: 'name', label: 'Instance', width: 130, render: (instance) => <span title={instance.description}>{instance.name}</span> },
    {
      id: 'template', label: 'Template', width: 96,
      render: (instance) => (
        <span title={instance.templateState === 'gone' ? 'its template is no longer registered at this backend' : undefined}>
          {instance.template?.name ?? ''}{instance.templateState === 'gone' ? ' (gone)' : ''}
        </span>
      ),
    },
    {
      id: 'state', label: 'State', width: 88,
      render: (instance) => (
        <StatusSays
          tone={instance.status === 'ready' ? 'ok' : instance.status === 'error' ? 'error' : 'plain'}
          text={instance.status}
          title={instance.message}
        />
      ),
    },
    {
      // the year is in the title: the column keeps the day, the minute and the zone
      id: 'time', label: 'Made', width: 124,
      render: (instance) => <span title={timeTextDisplay(instance.timeCreated, { part: 'second' })}>{timeTextDisplay(instance.timeCreated, { isYearShown: false })}</span>,
    },
    {
      id: 'act', label: '', width: 146, minWidth: 146, align: 'right',
      render: (instance) => (
        <span className="doc-service-inline" data-nowrap="">
          <button
            type="button"
            className="doc-button doc-service-button"
            disabled={isSubmitting}
            title={instance.isEnabled === false ? 'take calls again' : 'stop what the instance runs; its calls are refused until it is enabled again'}
            onClick={() => void serviceStore.instanceEnableSet(instance.serviceId, instance.isEnabled === false, backend.id)}
          >
            {instance.isEnabled === false ? 'Enable' : 'Disable'}
          </button>
          <button
            type="button"
            className="doc-button doc-service-button"
            disabled={isSubmitting}
            title="remove the instance: its service stops what it runs and removes what it kept for it"
            onClick={() => serviceStore.settingsDeleteAskSet(instance.serviceId)}
          >
            <Trash2 size={11} aria-hidden="true" />
            <span>Delete</span>
          </button>
        </span>
      ),
    },
  ];
  return (
    <div className="doc-service-group">
      <div className="doc-service-settings-subtitle" title="the instances the account signed in holds at this backend, each made of a template">
        Instances <span className="doc-service-settings-muted">{backend.state.instanceList.length}</span>
      </div>
      <DocTable
        tableId={`doc-service-backend-instance.${backend.id}`}
        columnList={columnList}
        rowList={backend.state.instanceList}
        rowIdGet={(instance) => instance.serviceId}
        rowIdChosen={instanceAsked?.serviceId ?? ''}
        emptyText="The account holds no instance here yet: New on a template makes one."
        rowCountMax={10}
      />
      {instanceAsked ? (
        <span className="doc-service-confirm">
          <span className="doc-service-settings-muted">
            remove {instanceAsked.name}? its service stops what it runs and removes what it kept for it.
          </span>
          <button type="button" className="doc-button doc-service-button" data-primary="" disabled={isSubmitting} onClick={() => void serviceStore.instanceDelete(instanceAsked.serviceId, backend.id)}>
            {settings.delete.status === 'submitting' ? <LoaderCircle size={11} aria-hidden="true" className="doc-spin" /> : <Trash2 size={11} aria-hidden="true" />}
            <span>Delete</span>
          </button>
          <button type="button" className="doc-button doc-service-button" disabled={isSubmitting} onClick={() => serviceStore.settingsDeleteAskSet('')}>Cancel</button>
        </span>
      ) : null}
      {settings.enableSet.status === 'error' ? <div className="doc-service-error" role="alert">{settings.enableSet.message}</div> : null}
      {settings.delete.status === 'error' ? <div className="doc-service-error" role="alert">{settings.delete.message}</div> : null}
    </div>
  );
});
