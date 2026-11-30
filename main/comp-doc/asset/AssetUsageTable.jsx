import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../frontend/src/store/context.js';
import { docPlaceTextGet } from '../../frontend/src/lib/doc-place.js';
import { LoaderCircle, RotateCw } from '../../frontend/UICommon.js';
import './DocAsset.css';

// The uses of asset items by blocks of the documents, one row per block
// (design: doc_page_impl_asset.md#usage): the component of the block, where
// it is (a link that goes there, and a read-again button for its document
// next to it), the version it reads (following the head, or pinned), and
// what is wrong with it. Shown by the asset panel (the backlinks of one
// item) and by the asset tab of the settings panel (the references that
// do not resolve); the host says which columns and notes it wants.
//
//   usageList           the uses shown (AssetUsage of DocAssetStore)
//   isItemShown       a column with the item each use names
//   componentNameItem the component the item declares: a block of
//                       another component is noted
//   usageIsCurrent      (usage) => true for the block the host was opened from
//   docPathRefreshing   the document being read again ('' for every document)
//   onDocRefresh        (docPath) => reads one document again
//   onNavigate          (place) => goes to the block
export const AssetUsageTable = observer(function AssetUsageTable({
  usageList,
  isItemShown = false,
  componentNameItem = '',
  usageIsCurrent,
  docPathRefreshing,
  onDocRefresh,
  onNavigate,
}) {
  const { assetStore } = useDocStores();
  return (
    <div className="doc-asset-table-scroll">
      <table className="doc-asset-table doc-asset-usage-table">
        <thead>
          <tr>
            <th>component</th>
            <th>place</th>
            {isItemShown ? <th>item</th> : null}
            <th>reads</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {usageList.map((usage) => {
            const docPath = usage.place.docPath;
            const isRefreshing = docPathRefreshing === docPath || docPathRefreshing === '';
            const problem = assetStore.usageProblemGet(usage);
            const isOtherComponent = componentNameItem !== '' && usage.compName !== componentNameItem;
            return (
              <tr key={`${docPath}#${usage.place.sourceLine}${usage.holder ? `/${usage.holder.part}` : ''}`}>
                <td className="doc-asset-value">{usage.compName || usage.componentId}</td>
                <td className="doc-asset-usage-place">
                  <button
                    type="button"
                    className="doc-asset-link is-inline"
                    title={`line ${usage.place.sourceLine} of ${docPath}${usage.place.fragment ? `, anchor #${usage.place.fragment}` : ''}${usage.holder ? `, the card ${usage.holder.label || usage.holder.part} of the ${usage.holder.compName} there` : ''}`}
                    onClick={() => onNavigate(usage.place, usage)}
                  >
                    {docPlaceTextGet(usage.place)}{usage.holder ? ` › ${usage.holder.label || usage.holder.part}` : ''}
                  </button>
                  <button
                    type="button"
                    className="doc-asset-icon-button"
                    disabled={isRefreshing}
                    title={`reads ${docPath} again`}
                    aria-label={`read ${docPath} again`}
                    onClick={() => onDocRefresh(docPath)}
                  >
                    {isRefreshing
                      ? <LoaderCircle size={11} className="doc-spin" aria-hidden="true" />
                      : <RotateCw size={11} aria-hidden="true" />}
                  </button>
                </td>
                {isItemShown ? (
                  <td className="doc-asset-value doc-asset-muted">{usage.reference.itemId || usage.reference.name || ''}</td>
                ) : null}
                <td>
                  {usage.reference.versionId === 'head'
                    ? <span className="doc-badge-outline" data-primary="" title="follows the head">head</span>
                    : <span className="doc-asset-value" title="pinned to this version">{usage.reference.versionId}</span>}
                </td>
                <td>
                  <span className="doc-asset-usage-notes">
                    {usageIsCurrent?.(usage) ? <span className="doc-badge-outline">this block</span> : null}
                    {isOtherComponent ? <span className="doc-asset-muted">the item is for {componentNameItem}</span> : null}
                    {problem ? <span className="doc-asset-usage-problem" title={problem}>{problem}</span> : null}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});
