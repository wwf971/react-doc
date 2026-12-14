import { createContext, useContext } from 'react';

// one context carrying all stores: { sourceStore, docStore, tagStore, compStateStore, editStore, assetStore, ... }
// (DocPageMdx builds it; compStateStore is the component state service layer, doc_page_impl_mdx_comp_state.md)
export const StoreContext = createContext(null);

export function useDocStores() {
  const stores = useContext(StoreContext);
  if (!stores) throw new Error('useDocStores must be used inside <DocPageMdx/>');
  return stores;
}

// what the person may do with what stands behind an auth provider (doc_page_impl_auth.md#a-session-of-a-link):
//   access       'full' a person signed in, 'edit' or 'read' whoever came by a link, 'none' nobody
//   link         the link the tab uses the account through ({ linkId, permission, app, timeExpire }), or null
//   isReadOnly   the tab only reads: an app shows what it has without its ways to change it
//   isPending    who the person is is still being read: say "one moment", never "sign in"
// read in an observer component: it follows the session
export function useAuthSessionAccess(providerRef) {
  const { authStore } = useDocStores();
  const access = authStore?.sessionAccessGet(providerRef) ?? 'none';
  return {
    access,
    link: authStore?.sessionLinkGet(providerRef) ?? null,
    isReadOnly: access === 'read',
    isPending: authStore?.sessionIsPending(providerRef) ?? false,
  };
}
