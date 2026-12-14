import { useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { LoaderCircle } from '../../frontend/UICommon.js';
import { useDocStores } from '../../frontend/src/store/context.js';
import { RegisteredComp } from '../registry/RegisteredComp.jsx';
import { OBJECT_FRONTEND_PLACEMENT } from '../../frontend/src/lib/doc-object-frontend.js';
import { objectFrontendServiceBuild } from './object-frontend-service.js';
import './ObjectFrontend.css';

// A mode of a frontend object drawn where no document is (doc_page_impl_obj_frontend.md#a-mode-outside-a-document):
// in a portal (doc_page_impl_portal.md), in a panel of a component. The entry component
// ObjectFrontend draws a mode for a block, whose text holds the mode and its parameters and
// whose document says whether it is edited; here the one that draws it holds both:
//
//   object         the object: its reference (frontend:{id}), or its id
//   mode           a mode of its type; absent: the default
//   param          over the mode's own parameters, a key at a time
//   onBlockChange({ mode, param })   the mode switched itself (modeSet, paramSet, blockSet of its
//                  api): the host keeps what it is handed and gives it back as mode and param.
//                  absent, a switch is answered as not kept
//   docState       { isEditing, mode, editReason }: what the host says where a block's document
//                  would: whether the mode offers what changes the object (a portal:
//                  config.portal.docState). absent: reading
//   instanceKey    names this drawing among the others of the host: the state the mode keeps
//                  (useCompState) is found again under it
//   isBarHidden    the mode draws no bar of its own (its controls above what it draws: undo, a dialog of
//                  it, a switch of its way): the host draws them where its own controls stand
//   onBarChange(bar)   the mode hands what its bar holds to the host, whenever that changes, and null when
//                  it is gone: { controlList, message } (doc_page_impl_obj_frontend.md#its-bar-drawn-by-the-host),
//                  so the host's own buttons do what the mode's would
//   onControl(control, gone) the mode hands a control of itself to the host, once it is drawn, and null when
//                  it is gone, with the control that is gone as the second argument
//                  (doc_page_impl_obj_frontend.md#a-control-handed-to-the-host): what the host
//                  may ask of what the mode draws by code (read what it shows, change it as its own
//                  editing does). what a control holds is the mode's to say; a mode that has none hands nothing
//
// The mode's component receives what it receives in a block: data { ref, mode, param } and
// config.objectFrontend, the api of the object; and config.modeHost { isBarHidden, onBarChange, onControl },
// what the host asks of its bar and of its control (in a block: none, the mode draws its bar).
export const ObjectFrontendMode = observer(function ObjectFrontendMode({ object, mode: modeIdAsked = '', param: paramAsked, onBlockChange, docState, instanceKey = '', isBarHidden = false, onBarChange, onControl }) {
  const { objectFrontendStore } = useDocStores();
  const paramBlock = paramAsked ?? PARAM_NONE;
  const state = objectFrontendStore.objectGet(object);
  const { modeList, mode, param } = objectFrontendStore.modeResolve(state, modeIdAsked, paramBlock);
  const instanceId = `objectFrontendMode:${instanceKey}:${state.ref || object}:${mode?.id ?? ''}`;
  const modeHost = useMemo(() => ({ isBarHidden: isBarHidden === true, onBarChange, onControl }), [isBarHidden, onBarChange, onControl]);
  const service = useMemo(
    () => objectFrontendServiceBuild({
      objectFrontendStore,
      ref: state.ref,
      mode,
      modeList,
      param,
      paramBlock,
      blockSwitch: async (change) => {
        if (!onBlockChange) return { code: 0, message: 'switched while it is shown: nothing keeps it here' };
        onBlockChange({ mode: change.mode ?? mode?.id ?? '', param: change.param ?? paramBlock });
        return { code: 0, message: '' };
      },
      docState,
      blockKey: instanceId,
    }),
    // rebuilt with what it describes; its getters read the store
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [objectFrontendStore, state.ref, mode?.id, JSON.stringify(param), modeList.length, docState, instanceId, onBlockChange],
  );
  if (!object) return <p className="doc-note doc-object-frontend-line">No object is named.</p>;
  if (state.status === 'loading') {
    return (
      <p className="doc-status doc-object-frontend-line">
        <LoaderCircle aria-hidden="true" size={12} className="doc-spin" />
        <span>Frontend object {object}</span>
      </p>
    );
  }
  if (state.status !== 'found') return <p className="doc-error doc-object-frontend-line">Frontend object {object}: {state.message}</p>;
  if (!mode) {
    return (
      <p className="doc-error doc-object-frontend-line">
        {state.name || state.id}: the type {objectFrontendStore.typeLabelGet(state.typeId)} has no mode “{modeIdAsked}” (modes: {modeList.map((item) => item.id).join(', ')})
      </p>
    );
  }
  return (
    <div className="doc-object-frontend" data-object-ref={state.ref} data-mode={mode.id}>
      <RegisteredComp
        compName={mode.comp}
        placement={OBJECT_FRONTEND_PLACEMENT}
        input={{ data: { ref: state.ref, mode: mode.id, param } }}
        configRuntime={{ objectFrontend: service, docState: docState ?? DOC_STATE_READ, sourcePath: '', instanceId, modeHost }}
      />
    </div>
  );
});

const PARAM_NONE = Object.freeze({});
// what a host saying nothing means: the object is read
const DOC_STATE_READ = Object.freeze({ path: '', mode: 'read', isEditing: false, isEditAvailable: false, editReason: 'shown read-only here' });
