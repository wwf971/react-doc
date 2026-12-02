import { Component, useContext, useId, useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../frontend/src/store/context.js';
import { compDefinitionNormalize, compIdResolve, compInputNormalize } from './comp-registry.js';
import { compDefinitionGet } from './comp-definition.js';
import { COMP_PLACEMENT_DOC_LIST, compMetaGet, compViewModeDefaultIdGet, compViewModeListGet } from './comp-expose.js';
import { CompDataRefHost } from './CompDataRef.jsx';
import { CompAssetHost, compInputIsAssetRef } from '../asset/CompAssetHost.jsx';
import { DocEditBlockContext } from '../edit/DocEditDocContext.js';
import { compStateKeyBuild } from '../../frontend/src/lib/doc-comp-state.js';
import { assetFileUrlGet } from '../../frontend/src/lib/doc-asset-file.js';

// One runtime boundary for every component resolved through compRegistry.
// Registered render components always receive { data, config, onEvent }.
// An observer, so a component follows its component-level config values
// (the reader may change them in the settings panel).
// the state of a document where nothing can be edited (no edit layer: an embedding without it)
const DOC_STATE_READ = Object.freeze({ path: '', mode: 'read', isEditing: false, isEditAvailable: false, editReason: 'this page cannot be edited' });

// The boundary catches what a component throws while it draws (data of a shape it did not
// expect, a bug): the component is replaced by one line at its own place, saying which and why,
// and the rest of the page goes on (doc_page_impl_mdx_comp.md#a-component-that-fails-to-draw).
// Without it React unmounts the whole page, and one block of a document would take the side
// panel and every other block with it. Since every block, mode of a frontend object, view of an
// object and side-panel component is drawn through here, each fails alone; one inside another
// fails inside it.
export function RegisteredComp(props) {
  return (
    <CompDrawBoundary compLabel={props.compName ?? props.compId ?? 'a component'} resetKey={compDrawResetKeyGet(props)}>
      <RegisteredCompInner {...props} />
    </CompDrawBoundary>
  );
}

// what the boundary tries again on: another component, or other data (a block's text written, a
// mode switched, other parameters). data from elsewhere (an asset the component reads) is not
// seen here: Draw again tries once more
function compDrawResetKeyGet({ compId, compName, placement, input = {} }) {
  let text = typeof input.raw === 'string' ? input.raw : '';
  if (!text && input.data !== undefined) {
    try {
      text = JSON.stringify(input.data) ?? '';
    } catch {
      text = '';
    }
  }
  return `${compId ?? compName ?? ''}\u0000${placement ?? ''}\u0000${text}`;
}

class CompDrawBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, resetKey: props.resetKey };
    this.retry = () => this.setState({ error: null });
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(error, info) {
    console.warn(`[RegisteredComp] ${this.props.compLabel} failed to draw`, error, info?.componentStack ?? '');
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const message = String(error?.message ?? error) || 'an error without a message';
    // spans only: the component may stand inside a line of text, where a block would break the paragraph
    return (
      <span className="doc-comp-failed" role="alert" title="The error is in the browser console too. Nothing else of the page is affected.">
        <span className="doc-comp-failed-text">{this.props.compLabel} failed to draw: {message}</span>
        <button type="button" className="doc-button" onClick={this.retry}>Draw again</button>
      </span>
    );
  }
}

const RegisteredCompInner = observer(function RegisteredComp(props) {
  const {
    compDefinition,
    compId,
    compName,
    configRuntime = {},
    input = {},
    onEventRuntime,
    placement,
  } = props;
  const { assetStore, compById, compConfigHost, configStore, docStore, editStore, envStore, eventRouter, objectStore, onEvent: onEventPage, sourceStore } = useDocStores();
  const idFallback = useId();
  // the block of the edit body the component is rendered in, when it is
  const editBlock = useContext(DocEditBlockContext);
  const compIdResolved = compId ?? compIdResolve(sourceStore.configDoc, compName);
  const definitionValue = compDefinition ?? compDefinitionGet(compById, compIdResolved);
  const definition = compDefinitionNormalize(definitionValue);

  // a fenced block in the language "asset" is a reference into the asset
  // store, not the data: CompAssetHost reads the referenced version and
  // renders this boundary again with that text (doc_page_impl_asset.md)
  if (definition && placement === 'commentBlock' && compInputIsAssetRef(input)) {
    return <CompAssetHost input={input} registeredProps={{ ...props, compId: compIdResolved }} />;
  }

  if (!definition) {
    return (
      <CompError
        compId={compIdResolved}
        compName={compName}
        detail={`resolved id: ${compIdResolved || '(empty)'}`}
        raw={input.raw}
      />
    );
  }

  // what the component's metadata allows in a document
  // (doc_page_impl_mdx_comp.md#asset-only-and-not-in-doc): isNotInDoc refuses
  // the document, isAssetOnly refuses data written inline in it
  const meta = compMetaGet(definition);
  const isPlacementDoc = COMP_PLACEMENT_DOC_LIST.includes(placement);
  if (isPlacementDoc && meta.isNotInDoc) {
    return (
      <CompError
        compId={compIdResolved}
        compName={compName}
        message={`${compName ?? compIdResolved} cannot be used in a document.`}
      />
    );
  }

  if (definition.placementList && !definition.placementList.includes(placement)) {
    return (
      <CompError
        compId={compIdResolved}
        compName={compName}
        message={`component is not available for placement: ${placement}`}
        raw={input.raw}
      />
    );
  }

  if (isPlacementDoc && meta.isAssetOnly && !configRuntime.assetInfo?.isFromAsset) {
    return (
      <CompError
        compId={compIdResolved}
        compName={compName}
        message={`${compName ?? compIdResolved} keeps its data in the asset service layer only; move this block's data there with "to asset" in edit mode.`}
        raw={input.raw}
      />
    );
  }

  if (definition.isLegacy && input.propsAuthored?.dataRef !== undefined) {
    return (
      <CompError
        compId={compIdResolved}
        compName={compName}
        message={`${compName ?? compIdResolved} does not accept dataRef.`}
        detail={`dataRef: ${String(input.propsAuthored.dataRef)}`}
      />
    );
  }

  if (definition.isLegacy) {
    const CompLegacy = definition.CompRender;
    if (placement === 'commentBlock') {
      return (
        <CompLegacy
          raw={input.raw}
          lang={input.lang}
          {...(input.propsAuthored ?? {})}
        />
      );
    }
    if (placement === 'sidePanelDisplay') {
      return <CompLegacy data={input.data ?? {}} text={input.data?.text ?? ''} />;
    }
    if (placement === 'sidePanelPanel') {
      return (
        <CompLegacy
          data={input.data ?? {}}
          item={configRuntime.item}
          onNavigate={(target) => docStore.navigate(target)}
          toHref={(target) => docStore.toBrowserHref(target)}
        />
      );
    }
    return <CompLegacy {...(input.propsAuthored ?? {})} />;
  }

  const { data, config: configBuilt } = compInputNormalize(definition, input);
  // components rendered inside another compiled document (e.g. the SourceLink
  // render popup) belong to that document, not the outer page.
  // (a host drawing no documents, an app, has no docStore: a component inside another one, which
  // names no sourcePath, is in no document then)
  const sourcePath = configRuntime.sourcePath ?? docStore?.docCurrentPath ?? '';
  const instanceId = configRuntime.instanceId
    ?? data.id
    ?? `${compIdResolved}:${sourcePath || 'page'}:${idFallback}`;
  // the doc page source service layer resolves file references of the component relative to
  // the document it is in (doc_page_impl_source.md); a host may still hand
  // its own assetUrlGet in compConfigHost. A file kept as an item of the asset service layer
  // (asset:local/{itemId}) or waiting to be written as one (asset-pending:…) is resolved first,
  // by the asset store of the page or of its host (doc_page_impl_asset.md#files-of-a-components-data)
  const assetUrlGetOwn = compConfigHost.assetUrlGet
    ?? ((reference) => sourceStore.fileUrlGet(reference, sourcePath) ?? reference);
  const assetUrlGet = (reference) => assetFileUrlGet(assetStore, reference) ?? assetUrlGetOwn(reference);
  // host settings (e.g. mermaidLoad, assetUrlGet) have the lowest priority.
  // compConfig: the component's own keys resolved for this document
  // (doc_page_impl_config.md#component-level-config). assetInfo: where the
  // data came from, for a component declared isAssetAware
  // (doc_page_impl_mdx_comp.md#component-awareness); CompAssetHost hands the
  // asset's info in configRuntime, so a plain block means inline data.
  // the block the component is in: given by the editor of a session, else
  // by the wrapper of the edit body; undefined in reading mode, where the
  // document cannot be written
  const blockIndex = configRuntime.blockIndex ?? (editBlock?.path === sourcePath ? editBlock.blockIndex : undefined);
  // the second direction of the event layer
  // (doc_page_impl_event.md#events-delivered-to-components): the component
  // subscribes for the events the page delivers at its place, its document
  // and the marker line of its block (a component without a block of its
  // own, inside another component, hears nothing unless that one forwards)
  const sourceLine = configRuntime.sourceLine;
  // a component drawn by another one through a RegisteredComp of its own (a
  // mode of a frontend object) is handed the line of the outer block
  // (eventSourceLine): it hears the events of that block, not of every block
  const eventLine = sourceLine ?? configRuntime.eventSourceLine;
  const eventSubscribe = useMemo(
    () => (eventRouter
      ? (type, listener) => eventRouter.subscribe({ type, sourcePath, sourceLine: eventLine }, listener)
      : undefined),
    [eventRouter, sourcePath, eventLine],
  );
  // the view mode of a component that exposes view modes
  // (doc_page_impl_mdx_comp.md#view-modes-and-edit-modes): the one a reader
  // picked for this block through the mode menu, else the component's
  // default; absent for a component without view modes
  const viewMode = compViewModeListGet(definition).length > 0
    ? (blockIndex !== undefined ? editStore?.blockViewModeGet(sourcePath, blockIndex) : undefined) ?? compViewModeDefaultIdGet(definition, configRuntime.place)
    : undefined;
  // the key of the component's state object in the component state service
  // layer (doc_page_impl_mdx_comp_state.md): the asset item its data comes
  // from, else the block's id, else its place, else this mount. what the
  // component keeps between renders and across its unmount is found by it
  // (useCompState), and every mount of the same block shares it. only a
  // block of a document, or an editor given its document, is keyed by a
  // document: a side-panel panel or a tag overview is not tied to the
  // document that happens to be current.
  const stateKey = compStateKeyBuild({
    assetInfo: configRuntime.assetInfo,
    docPath: isPlacementDoc || configRuntime.sourcePath !== undefined ? sourcePath : '',
    id: data.id,
    sourceLine: configRuntime.sourceLine,
    instanceId,
  });
  // the state of the document the component is in (doc_page_impl_mdx_comp.md#the-state-of-the-document):
  // its mode (read, edit, select), read through getters; a page without the edit layer reads
  const docState = editStore?.docStateServiceGet(sourcePath) ?? DOC_STATE_READ;
  const packageName = definition.expose?.meta?.configPackage?.name;
  const config = {
    docState,
    // the environment of the page: env.isCapable('edit'), env.reasonGet(...),
    // env.kindGet() (doc_page_impl.md#the-environment)
    env: envStore.envService,
    source: sourceStore.sourceService,
    // the object registry (doc_page_impl_obj.md): resolve, query, read,
    // update, relationQuery, typeGet, typeIsAssignable, open
    ...(objectStore ? { object: objectStore.objectService } : {}),
    ...compConfigHost,
    // the host's own assetUrlGet answers after the files of the asset service layer (above)
    assetUrlGet,
    ...configBuilt,
    ...configRuntime,
    compConfig: configStore.compConfigGet(compIdResolved, sourcePath),
    // the preferences of the package whose group it carries (expose.meta.configPackage), resolved for
    // this document (doc_page_impl_config.md#package-level-config); a host without them answers none,
    // and the component takes the defaults of the group
    ...(packageName ? { packageConfig: configStore.packageConfigGet?.(packageName, sourcePath) ?? {} } : {}),
    ...(definition.isAssetAware ? { assetInfo: configRuntime.assetInfo ?? { isFromAsset: false } } : {}),
    ...(viewMode !== undefined ? { viewMode } : {}),
    blockIndex,
    compId: compIdResolved,
    eventSubscribe,
    instanceId,
    placement,
    sourcePath,
    stateKey,
  };

  // every report of the component becomes one event of the event layer
  // (doc_page_impl_event.md): the host application answers first, then the
  // place that rendered the component (onEventRuntime), then the domain
  // route of the event type. the third argument carries what the report
  // knows beyond its data: { point } where the pointer was (the pointer
  // event itself can be passed as point), so a handler can act where the
  // user pointed.
  const eventHandle = (eventType, eventData = {}, eventContext = {}) => {
    const event = eventRouter.eventBuild({
      type: eventType,
      data: eventData,
      source: {
        compId: compIdResolved,
        instanceId,
        itemId: config.itemId,
        placement,
        sourcePath: config.sourcePath,
        blockIndex,
        // the marker line of its block (counted without the frontmatter): how
        // a block is found in reading mode, where there is no block index
        sourceLine,
        // the asset the component's data came from, so a route that
        // replaces the data knows to update the asset, not the block
        asset: configRuntime.assetInfo?.isFromAsset ? configRuntime.assetInfo : undefined,
      },
      point: eventContext.point,
    });
    return eventRouter.dispatch(event, { onEventHost: onEventPage, onEventLocal: onEventRuntime });
  };

  const CompRender = definition.CompRender;
  if (data.dataRef === undefined) {
    return <CompRender data={data} config={config} onEvent={eventHandle} />;
  }
  return (
    <CompDataRefHost
      CompRender={CompRender}
      compLabel={compName ?? compIdResolved}
      config={config}
      data={data}
      definition={definition}
      onEvent={eventHandle}
    />
  );
});

function CompError({ compId, compName, detail, message, raw }) {
  return (
    <div className="border border-red-300 dark:border-red-700 rounded-sm p-2 text-sm select-text">
      <p className="text-red-600 dark:text-red-400 font-medium">
        {message ?? `unknown doc component: ${compName ?? compId}`}
      </p>
      {detail ? <p className="text-red-600 dark:text-red-400 text-xs">{detail}</p> : null}
      {raw ? <pre className="whitespace-pre-wrap">{raw}</pre> : null}
    </div>
  );
}