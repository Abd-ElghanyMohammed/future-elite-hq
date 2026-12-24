/*
 * The single boundary between the app and where its data comes from.
 * remote.js is the live team; local.js is the demo roster the published build
 * carries. Screens only ever see this shape.
 */
import { createRemoteStore } from './remote.js';
import { createLocalStore } from './local.js';

export { createRemoteStore, createLocalStore };
