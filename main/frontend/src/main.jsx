import { createRoot } from 'react-dom/client';
import { ColorPicker, ConfigPanel, EditableValueComp, Menu, NumValue, PathBar, PropEditor, ScrollHorizontal, SegmentedControl, createColorPickerStore } from '@wwf971/react-comp-misc';
import * as docSource from 'virtual:doc-source';
import { DocPageMdx } from './DocPageMdx.jsx';
// the panel component that frames the popups of the page is host
// configuration (compConfigHost.panelComponent), not a document component;
// this standalone entry, which every launch uses, has one of its own
import { DocPanelStandalone } from '../../comp-doc/popup/DocPanelStandalone.jsx';
import {
  indexLanguageListGet,
  indexStructuredDataGet,
} from '../../../built-in/comp-mdx/index/IndexData.js';
import './style.css';
import './main.css';

// standalone entry: doc source collected by the vite plugin from config.yaml
createRoot(document.getElementById('root')).render(
  <DocPageMdx
    data={{
      configDoc: docSource.configDoc,
      fileManifest: docSource.fileManifest,
      // the folders of the source (doc_page_impl_source.md): where files
      // can be created, what path completion offers
      dirManifest: docSource.dirManifest,
      // the link index of the workspace (doc_page_impl_nav_backlink.md): the
      // references every document writes, kept up to date by the plugin,
      // from which the page lists the backlinks of a document
      linkIndex: docSource.docLinkIndex,
      // the bytes of the source files a build collected, by source path;
      // empty in development, where the source api answers them
      fileUrlByPath: docSource.fileUrlByPath,
      subscribe: docSource.subscribeDocSource,
      // the asset items bundled into a build; null in development, where
      // the asset api of the development server is used instead
      assetSnapshot: docSource.assetSnapshot,
      // the components of the doc pages (doc_page_impl_mdx_comp.md#components-of-a-doc-page):
      // found in their component folders (.doc-page/comp-mdx/ by convention) and
      // imported by the plugin; the page mounts them into its registry. the
      // demonstration components (StockTable, DemoCounter, the side-panel
      // item hook ...) come this way, from example_doc/.doc-page/comp-mdx/comp.yaml
      compMountList: docSource.docCompMountList,
      // what the packages bring beside components: the page drivers of their storage types
      // (doc_page_impl_asset_storage.md#points-of-the-page) and their auth kinds
      // (doc_page_impl_auth.md), imported by the plugin like the components
      storagePageDriverList: docSource.docStoragePageDriverList,
      authKindList: docSource.docAuthKindList,
      // the service backend types of the packages (doc_page_impl_service_dashboard.md#service-backends-of-a-page):
      // the driver of each backend a doc page declares beside the one of the development server
      serviceBackendTypeList: docSource.docServiceBackendTypeList,
    }}
    config={{
      language: 'en',
      routeMode: 'query',
      // the page names the tab of the browser: the site and the document shown
      // (doc_page_impl.md#the-tab-title); the html served already holds the site
      isTabTitleSet: true,
      // the environment the page runs in (doc_page_impl.md#the-environment):
      // the vite development server, or a static build
      // with the connection of the development server (its HMR socket): the
      // page turns view-only while the server is gone
      env: { ...docSource.docEnv, serverSubscribe: docSource.subscribeDocServer },
      // host components would go here as registry definitions (compDefine),
      // so they receive { data, config, onEvent } like every registered
      // component; the demonstration has none, its components are the doc
      // page's own (data.compMountList above)
      compById: {},
      // the doc page source service layer (doc_page_impl_source.md): the source api of the
      // development server (file bytes, file creation); empty in a build
      source: { endpoint: docSource.docSourceEndpoint },
      // in-place editing, answered by the development server only; the
      // virtual module exports an empty endpoint in a build
      edit: { endpoint: docSource.docEditEndpoint },
      // the asset service layer (doc_page_impl_asset.md): the asset api of the
      // development server and its change feed; both empty in a build
      asset: { endpoint: docSource.docAssetEndpoint, subscribe: docSource.subscribeDocAsset },
      // the service instances (doc_page_impl_service.md): the
      // service backend, reached through the development server; empty in
      // a build, where every dashboard shows that there is no backend (the
      // backends a doc page declares are reached by a build as well)
      service: { endpoint: docSource.docServiceEndpoint },
      // the unified api registry reached from outside the page
      // (doc_page_impl_api.md#remote-callers): the development server
      // forwards calls to the page through its HMR socket; empty in a build
      api: { endpoint: docSource.docApiEndpoint, subscribe: docSource.subscribeDocApi, send: docSource.docApiSend },
      // pages printed to a PDF by a browser of the development server's machine
      // (doc_page_impl_pagination.md#downloading-a-pdf); empty in a build, where a
      // download is a PDF of page images
      pdf: { endpoint: docSource.docPdfEndpoint },
      // host settings handed to every registered component's config:
      // DiagramMermaid loads mermaid on first use, ExcelUniver the Univer
      // sheet engine, and the page frames popups such as the tag overview
      // with panelComponent. file references of Image/ImageGrid/DiagramMermaid
      // are resolved by the doc page source service layer (config.assetUrlGet, default); a
      // host may hand its own assetUrlGet here.
      compConfigHost: {
        mermaidLoad: () => import('mermaid'),
        univerLoad: () => import('./univer-load.js'),
        panelComponent: DocPanelStandalone,
      },
      // the language selector and the page/part index switch both render
      // through this consumer-injected segmented control; the settings panel
      // through the injected config panel (no ConfigPanel, no settings
      // button); the mode menu of a block in edit mode through the injected
      // dropdown menu (no Menu, no mode button); the path of the Services
      // tab through the injected path bar (no PathBar: plain links); the
      // cells of the diagram's visual editor through the injected editable
      // value (no EditableValueComp: the cells are read-only); the edit card
      // of the diagram editor through the injected property editor (no
      // PropEditor: a plain form of the same fields); the document
      // toolbar through the injected horizontal scroller, moved by the mouse
      // wheel without a scrollbar (no ScrollHorizontal: the toolbar wraps); a color of one's own in
      // the diagram's edit card through the injected color picker and the factory of its store (no
      // ColorPicker: the browser's color input); a number on its own (the limit of the log of a
      // service, a number of the edit card drawn without PropEditor) through the injected number
      // value, dragged sideways, typed or stepped (no NumValue: the browser's number input)
      components: { ColorPicker, ConfigPanel, EditableValueComp, Menu, NumValue, PathBar, PropEditor, ScrollHorizontal, SegmentedControl, colorPickerStoreCreate: createColorPickerStore },
      // Index contributes its translations to the language selector and
      // its titles/descriptions to the search index. both maps are keyed by
      // author-facing tag name, so the compatibility tag DocIndex is listed too.
      compile: {
        languageListGetByComponent: {
          Index: indexLanguageListGet,
          DocIndex: indexLanguageListGet,
        },
        structuredDataGetByComponent: {
          Index: indexStructuredDataGet,
          DocIndex: indexStructuredDataGet,
        },
      },
    }}
  />,
);
