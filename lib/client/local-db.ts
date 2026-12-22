/**
 * Small key-value store on IndexedDB, for what must survive closing the app: unlike localStorage, it holds photos and
 * audio. Everything here can fail (private mode, full storage, old Safari): whoever calls it decides what to do without it.
 */

const STORE = "captures";
/** Safari sometimes never answers when opening the database. */
const OPEN_TIMEOUT_MS = 3000;

let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    setTimeout(() => reject(new Error("IndexedDB did not open")), OPEN_TIMEOUT_MS);
    const request = indexedDB.open("coti", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = null;
      };
      resolve(db);
    };
  }).catch((err) => {
    database = null;
    throw err;
  });
  return database;
}

async function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
  let tx: IDBTransaction;
  try {
    tx = (await open()).transaction(STORE, mode);
  } catch (err) {
    // iOS drops the connection of an app that spent a while in the background: it is opened once more.
    if (!database) throw err;
    database = null;
    tx = (await open()).transaction(STORE, mode);
  }
  return new Promise<T>((resolve, reject) => {
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
    const result = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result());
  });
}

/** Another tab is deleting what this business has on the phone: nothing of it is saved again. */
let closedTo: string | null = null;
export const blockWrites = (business: string | null) => void (closedTo = business);

/** Saves everything or nothing. `undefined` deletes the key. Keys are `<what>/<business>/<which>`. */
export function write(entries: [key: string, value: unknown][]): Promise<void> {
  if (closedTo && entries.some(([key, value]) => value !== undefined && key.split("/")[1] === closedTo)) {
    return Promise.reject(new Error("This work is being deleted"));
  }
  return transaction("readwrite", (store) => {
    for (const [key, value] of entries) {
      if (value === undefined) store.delete(key);
      else store.put(value, key);
    }
    return () => undefined;
  });
}

const startingWith = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

/** Deletes at once everything under those prefixes. */
export function erase(prefixes: string[]): Promise<void> {
  return transaction("readwrite", (store) => {
    for (const prefix of prefixes) store.delete(startingWith(prefix));
    return () => undefined;
  });
}

/** What is saved under the keys that start with `prefix`, without the prefix. */
export function readAll(prefix: string): Promise<[key: string, value: unknown][]> {
  return transaction("readonly", (store) => {
    const range = startingWith(prefix);
    const keys = store.getAllKeys(range);
    const values = store.getAll(range);
    return () => keys.result.map((key, i) => [String(key).slice(prefix.length), values.result[i]]);
  });
}
