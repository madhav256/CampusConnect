/**
 * Portfolio-only adapter for the small Firebase client API subset used by the
 * current UI. This is NOT Firestore Rules, a server, or a concurrency simulator.
 * It is selected only by the explicit portfolio Vite build; all state is in memory.
 */
import { buildPortfolioFixtures, PORTFOLIO_USER } from "./fixtures.js";
import { reducePortfolioWaitlist } from "./waitlistScenario.js";

const clone = (value) => structuredClone(value);
const metadata = { fromCache: false, hasPendingWrites: false };
let records = buildPortfolioFixtures();
let nextId = 0;
let pending = Promise.resolve();
const listeners = new Set();
const authListeners = new Set();
const singleton = {};
const localAuth = { currentUser: { ...PORTFOLIO_USER } };

export const initializeApp = () => singleton;
export const deleteApp = async () => {};
export const getAuth = () => localAuth;
export const getFirestore = () => singleton;
export const getFunctions = () => singleton;
export const connectAuthEmulator = () => {};
export const connectFirestoreEmulator = () => {};
export const connectFunctionsEmulator = () => {};
export const browserLocalPersistence = {};
export const setPersistence = async () => {};
export function onAuthStateChanged(auth, handler) {
  const notify = () => {
    if (authListeners.has(notify)) handler(auth.currentUser);
  };
  authListeners.add(notify);
  queueMicrotask(notify);
  return () => authListeners.delete(notify);
}
const disabled = () => new Error("Portfolio demo: real accounts and server actions are unavailable.");
export async function createUserWithEmailAndPassword() { throw disabled(); }
export async function signInWithEmailAndPassword() { throw disabled(); }
export async function sendPasswordResetEmail() { throw disabled(); }
export async function deleteUser() { throw disabled(); }
export async function updateProfile(user, changes) {
  const changed = Object.entries(changes).some(([key, value]) => user[key] !== value);
  Object.assign(user, changes);
  // The fictional identity lives in memory. Refresh AuthContext after a profile
  // edit without reloading (which would discard all portfolio session changes).
  if (changed && user === localAuth.currentUser) {
    for (const notify of authListeners) queueMicrotask(notify);
  }
}
export async function signOut() { throw new Error("Use Reset demo to restart this fictional session."); }
export const httpsCallable = (_functions, name) => async (payload) => serial(() => {
  const result = reducePortfolioWaitlist(records, name, payload, localAuth.currentUser.uid);
  records = result.records;
  for (const listener of [...listeners]) listener();
  return { data: result.data };
});

export class Timestamp {
  static fromDate(date) { return new Timestamp(date.getTime()); }
  static fromMillis(ms) { return new Timestamp(ms); }
  static now() { return Timestamp.fromMillis(Date.now()); }
  constructor(ms) { this.seconds = Math.floor(ms / 1000); this.nanoseconds = (ms - this.seconds * 1000) * 1000000; }
  toMillis() { return this.seconds * 1000 + this.nanoseconds / 1000000; }
  toDate() { return new Date(this.toMillis()); }
}
const pathOf = (base, parts) => [base.path, ...parts].filter(Boolean).join("/");
const ref = (path, type) => ({ path, type, id: path.split("/").at(-1) });
export function collection(base, ...parts) { return ref(pathOf(base, parts), "collection"); }
export function doc(base, ...parts) { return ref(pathOf(base, parts.length ? parts : ["local-" + (++nextId)]), "document"); }
const snap = (reference, source) => {
  const value = source.get(reference.path);
  return { ref: reference, id: reference.id, metadata, exists: () => value !== undefined,
    data: () => value === undefined ? undefined : clone(value) };
};
export const getDoc = async (reference) => snap(reference, records);
export const where = (field, op, value) => ({ type: "where", field, op, value });
export const orderBy = (field, direction = "asc") => ({ type: "order", field, direction });
export const limit = (count) => ({ type: "limit", count });
export const documentId = () => "__name__";
export const startAfter = (...values) => ({ type: "startAfter", values });
export const startAt = (...values) => ({ type: "startAt", values });
export const endBefore = (...values) => ({ type: "endBefore", values });
export const endAt = (...values) => ({ type: "endAt", values });
export const query = (base, ...constraints) => ({ ...base, type: "query", constraints: [...(base.constraints || []), ...constraints] });

const scalar = (v) => v instanceof Date ? v.getTime() :
  v && typeof v.seconds === "number" ? v.seconds * 1000 + (v.nanoseconds || 0) / 1000000 : v;
const compare = (a, b) => {
  a = scalar(a); b = scalar(b);
  return a === b ? 0 : a == null ? -1 : b == null ? 1 : a < b ? -1 : 1;
};
const field = (item, key) => key === "__name__" ? item.id :
  key.split(".").reduce((value, part) => value?.[part], item.data());
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function evaluate(reference) {
  const constraints = reference.constraints || [];
  let docs = [...records.keys()].filter(path => path.startsWith(reference.path + "/") &&
    path.split("/").length === reference.path.split("/").length + 1).map(path => snap(ref(path, "document"), records));
  for (const c of constraints.filter(c => c.type === "where")) {
    if (!["==", "array-contains"].includes(c.op)) throw new Error("Unsupported portfolio query operator: " + c.op);
    docs = docs.filter(item => {
      const value = field(item, c.field);
      return c.op === "==" ? same(value, c.value) : Array.isArray(value) && value.some(v => same(v, c.value));
    });
  }
  const orders = constraints.filter(c => c.type === "order");
  const direction = orders.at(-1)?.direction === "desc" ? -1 : 1;
  const compareDocs = (a, b) => {
    for (const o of orders) {
      const val = compare(field(a, o.field), field(b, o.field));
      if (val) return (o.direction === "desc" ? -1 : 1) * val;
    }
    return direction * compare(a.id, b.id);
  };
  docs = docs.filter(item => orders.every(o => field(item, o.field) !== undefined)).sort(compareDocs);
  for (const c of constraints.filter(c => ["startAfter", "startAt", "endBefore", "endAt"].includes(c.type))) {
    docs = docs.filter(item => {
      const first = c.values[0];
      let cmp = 0;
      if (first?.data instanceof Function) cmp = compareDocs(item, first);
      else for (let i = 0; i < c.values.length; i++) {
        const o = orders[i] || { field: "__name__", direction: "asc" };
        cmp = compare(field(item, o.field), c.values[i]) * (o.direction === "desc" ? -1 : 1);
        if (cmp) break;
      }
      return c.type === "startAfter" ? cmp > 0 : c.type === "startAt" ? cmp >= 0 : c.type === "endBefore" ? cmp < 0 : cmp <= 0;
    });
  }
  const count = constraints.find(c => c.type === "limit")?.count;
  return count === undefined ? docs : docs.slice(0, count);
}
function querySnapshot(reference, previous = []) {
  const docs = evaluate(reference);
  const old = new Map(previous.map(d => [d.id, d]));
  const changes = docs.flatMap(d => {
    const before = old.get(d.id);
    return !before ? [{ type: "added", doc: d }] : same(before.data(), d.data()) ? [] : [{ type: "modified", doc: d }];
  });
  const ids = new Set(docs.map(d => d.id));
  for (const d of previous) if (!ids.has(d.id)) changes.push({ type: "removed", doc: d });
  return { docs, metadata, empty: !docs.length, size: docs.length, forEach: fn => docs.forEach(fn), docChanges: () => changes };
}
export const getDocs = async reference => querySnapshot(reference);

// Portfolio-only embellishment of the fictional directory projection.
// Membership is still dictated by directoryIndex. No public record (or
// another campus) can create a directory result through this helper.
export function getPortfolioDirectoryBio(uid, campusId) {
  if (!campusId || records.get("users/" + localAuth.currentUser?.uid)?.campusId !== campusId) return "";
  const entry = records.get("directoryIndex/" + uid);
  const profile = records.get("publicProfiles/" + uid);
  const account = records.get("users/" + uid);
  if (entry?.campusId !== campusId || profile?.campusId !== campusId || account?.isDiscoverable === false) return "";
  return typeof profile.bio === "string" ? profile.bio : "";
}
export const getDocsFromServer = getDocs;
export const getCountFromServer = async reference => ({ data: () => ({ count: evaluate(reference).length }) });
export function onSnapshot(reference, ...args) {
  const [callback, onError] = typeof args[0] === "function" ? args : args.slice(1);
  let previous = null;
  const notify = () => {
    try {
      const result = reference.type === "document" ? snap(reference, records) : querySnapshot(reference, previous?.docs);
      const changed = !previous || (reference.type === "document" ? !same(result.data(), previous.data()) : result.docChanges().length > 0);
      previous = result;
      if (changed) callback(result);
    } catch (error) { onError?.(error); }
  };
  listeners.add(notify);
  queueMicrotask(() => { if (listeners.has(notify)) notify(); });
  return () => listeners.delete(notify);
}

export const serverTimestamp = () => ({ __portfolioTransform: "time" });
export const increment = (by) => ({ __portfolioTransform: "increment", by });
function assign(current, value, now) {
  if (value?.__portfolioTransform === "time") return new Date(now);
  if (value?.__portfolioTransform === "increment") return (Number(current) || 0) + value.by;
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(v => assign(undefined, v, now));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, assign(current?.[key], v, now)]));
  return value;
}
function apply(source, operations, now) {
  const updated = new Map(source);
  for (const [op, reference, value, options] of operations) {
    const current = updated.get(reference.path);
    if (op === "delete") { updated.delete(reference.path); continue; }
    if (op === "update" && !current) throw new Error("Demo document not found.");
    if (op === "set" && !options?.merge) updated.set(reference.path, assign(current, value, now));
    else {
      const next = clone(current || {});
      for (const [key, v] of Object.entries(value)) {
        const parts = key.split(".");
        let node = next;
        for (const part of parts.slice(0, -1)) { node[part] ??= {}; node = node[part]; }
        const last = parts.at(-1);
        node[last] = assign(node[last], v, now);
      }
      updated.set(reference.path, next);
    }
  }
  return updated;
}
function serial(work) {
  const result = pending.then(work);
  pending = result.catch(() => {});
  return result;
}
function commit(operations) {
  records = apply(records, operations, Date.now());
  for (const listener of [...listeners]) listener();
}
function operationsBuilder(operations) {
  const builder = {
    set: (...args) => { operations.push(["set", ...args]); return builder; },
    update: (...args) => { operations.push(["update", ...args]); return builder; },
    delete: (...args) => { operations.push(["delete", ...args]); return builder; },
  };
  return builder;
}
export function writeBatch() {
  const operations = [];
  return { ...operationsBuilder(operations), commit: () => serial(() => commit(operations)) };
}
export const setDoc = (reference, value, options) => serial(() => commit([["set", reference, value, options]]));
export const updateDoc = (reference, value) => serial(() => commit([["update", reference, value]]));
export const deleteDoc = reference => serial(() => commit([["delete", reference]]));
export async function addDoc(base, value) { const reference = doc(base); await setDoc(reference, value); return reference; }
export const runTransaction = (_db, handler) => serial(async () => {
  const operations = [];
  const result = await handler({ ...operationsBuilder(operations), get: async reference => snap(reference, records) });
  commit(operations);
  return result;
});
