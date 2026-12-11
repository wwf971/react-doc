import preactText from './runtime/preact.umd.txt?raw';
import preactHooksText from './runtime/preact-hooks.umd.txt?raw';
import preactCompatText from './runtime/preact-compat.umd.txt?raw';

// The runtime a drawing runs on in its frame (../../doc/README.md#the-frame-a-drawing-runs-in):
// Preact 10 with its hooks and its compat, which gives React by its names (createElement, Fragment,
// useState, …). Its scripts are written into the document of every frame as they are: the frame
// reaches no address, so nothing is loaded from one. Kept beside this file as text (runtime/,
// with the licence of Preact), so a page draws the same whatever its installed packages are.
export const SANDBOX_RUNTIME_TEXT_LIST = [preactText, preactHooksText, preactCompatText];
