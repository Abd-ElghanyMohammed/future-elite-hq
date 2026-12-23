/*
 * trace.js — one switch for the optional on-screen diagnostics.
 *
 * ?trace=1 turns on the debug hooks the office keeps while we are measuring it
 * (window.__cam, window.__posLog, window.__scene). Nothing reads it in normal
 * use, so it is one constant in one place rather than one per file.
 */
export const TRACE = typeof window !== 'undefined' && typeof location !== 'undefined' && /[?&]trace=1/.test(location.search);
