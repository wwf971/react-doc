import { compDefine } from '../../../main/comp-doc/registry/comp-registry.js';
import { codeExpose } from '../../../main/comp-doc/registry/registry-expose.js';
import { Code } from './Code.jsx';

// Code for an app with no documents (a card of a diagram an app draws, holding lines of code): lines
// of code held as data alone (placement commentBlock), drawn and edited as a code block
// of a document draws them (Code.jsx), without the registry of every component of a page. Registered as
// common/Code, tag Code, as main/comp-doc/registry/registry.js registers it, so a card holding it is the
// same as on a doc page (package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card). An app
// answers DynamicCodeBlock (the highlighter of a page, main/frontend/UICommon.js) with its own.
export const codeDefine = compDefine(Code, { placementList: ['commentBlock'], isAssetAware: true, expose: codeExpose });
