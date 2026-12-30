/**
 * Small key-value store on IndexedDB, for what must survive closing the app: unlike localStorage, it holds photos and
 * audio. Everything here can fail (private mode, full storage, old Safari): whoever calls it decides what to do without it.
 */

const STORE = "captures";
/** Safari sometimes never answers when opening the database. */
export const OPEN_TIMEOUT_MS = 3000;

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
    tx.onabort = () => reject(tx.error ?? new Error("Not saved"));
    tx.onerror = () => reject(tx.error);
    const result = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result());
  });
}

type Entries = [key: string, value: unknown][];

/** Changes every time someone deletes their work. A page that started before that has the deleted work in memory. */
const ERASED = "erased";
/** The mark this page started with. Undefined until something is read or saved. */
let started: { mark: unknown } | undefined;
/**
 * The same mark, for what is kept elsewhere and must not outlive a deletion either. `null`: nothing was ever deleted.
 * Undefined: the phone has not answered this page yet.
 */
export const pageMark = () => started && ((started.mark as string | undefined) ?? null);
let onErased = () => {};
/** What to do when another tab deleted the work and this page tried to save it again. */
export const whenErased = (react: () => void) => void (onErased = react);

/**
 * Saves everything or nothing. `undefined` deletes the key. The mark is read in the same transaction: whatever a page
 * from before the deletion tries to save is refused, no matter when it learns about it.
 */
export const write = (entries: Entries): Promise<void> => save(() => () => entries);

/**
 * The same, after seeing what is saved under `prefix`, in one step: another tab may be writing there. The keys that
 * `to` gets and returns go without the prefix.
 */
export const change = (prefix: string, to: (saved: Entries) => Entries): Promise<void> =>
  save((store) => {
    const saved = list(store, prefix);
    return () => to(saved()).map(([key, value]) => [prefix + key, value]);
  });

function save(work: (store: IDBObjectStore) => () => Entries): Promise<void> {
  return transaction("readwrite", (store) => {
    const toSave = work(store);
    // Asked last: when it answers, what `work` asked for has answered too.
    const current = store.get(ERASED);
    current.onsuccess = () => {
      started ??= { mark: current.result };
      const entries = toSave();
      if (started.mark !== current.result && entries.some(([, value]) => value !== undefined)) {
        store.transaction.abort();
        onErased();
        return;
      }
      try {
        for (const [key, value] of entries) {
          if (value === undefined) store.delete(key);
          else store.put(value, key);
        }
      } catch {
        store.transaction.abort();
      }
    };
    return () => undefined;
  });
}

/** Deletes the key only if what it has now is `same`, in one step: another form may be writing there. */
export function removeIf(key: string, same: (value: unknown) => boolean): Promise<void> {
  return transaction("readwrite", (store) => {
    const current = store.get(key);
    current.onsuccess = () => {
      if (same(current.result)) store.delete(key);
    };
    return () => undefined;
  });
}

const startingWith = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

/** Asks for everything under `prefix`, without the prefix. What it returns gives it once the phone has answered. */
function list(store: IDBObjectStore, prefix: string): () => Entries {
  const keys = store.getAllKeys(startingWith(prefix));
  const values = store.getAll(startingWith(prefix));
  return () => keys.result.map((key, i) => [String(key).slice(prefix.length), values.result[i]]);
}

/** Deletes at once everything under those prefixes, and keeps the other tabs from saving it again. */
export async function erase(prefixes: string[]): Promise<void> {
  const mark = crypto.randomUUID();
  const remove = (marked: boolean) =>
    transaction("readwrite", (store) => {
      for (const prefix of prefixes) store.delete(startingWith(prefix));
      if (marked) store.put(mark, ERASED);
      return () => {
        if (marked) started = { mark };
      };
    });
  await remove(true).catch(async () => {
    // On a full phone the mark may not fit until the rest is gone. The second pass also deletes what another tab saved
    // in between. If not even the mark fits then, neither does a capture.
    await remove(false);
    await remove(true).catch(() => {});
  });
}

/** What is saved under the keys that start with `prefix`, without the prefix. */
export function readAll(prefix: string): Promise<Entries> {
  return transaction("readonly", (store) => {
    const saved = list(store, prefix);
    const current = store.get(ERASED);
    return () => {
      started ??= { mark: current.result };
      return saved();
    };
  });
}
