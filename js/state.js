"use strict";
/* ================================================================
 *  state.js – gemeinsamer App-Zustand (von allen Modulen genutzt)
 * ================================================================ */
const sessions = new Map();   // email (lowercase) -> Session
let S = null;                 // aktive Session
let activeAcc = null;         // aktiver Konto-Datensatz
const App = { view: "home", cache: {}, caps: {} };
const views = {};             // view-id -> async render(container, force)
