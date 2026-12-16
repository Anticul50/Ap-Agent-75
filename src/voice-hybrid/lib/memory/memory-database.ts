import { globalStop } from "../global-stop";
import { MEMORY_CONFIG } from "./memory-config";
import { applyMemoryMigrations } from "./memory-schema";

export interface MemoryDatabaseOptions {
  databaseName?: string;
  schemaVersion?: number;
  indexedDBFactory?: IDBFactory;
}

export class MemoryDatabase {
  private readonly databaseName: string;
  private readonly schemaVersion: number;
  private readonly customFactory?: IDBFactory;

  private db: IDBDatabase | null = null;
  private openingPromise: Promise<IDBDatabase> | null = null;

  constructor(options: MemoryDatabaseOptions = {}) {
    this.databaseName = options.databaseName ?? MEMORY_CONFIG.databaseName;
    this.schemaVersion = options.schemaVersion ?? MEMORY_CONFIG.schemaVersion;
    this.customFactory = options.indexedDBFactory;
  }

  private getFactory(): IDBFactory {
    const factory = this.customFactory ?? globalThis.indexedDB;
    if (!factory) {
      throw new Error("IndexedDB indisponibil în acest mediu");
    }
    return factory;
  }

  getName(): string {
    return this.databaseName;
  }

  getTargetVersion(): number {
    return this.schemaVersion;
  }

  isOpen(): boolean {
    return this.db !== null;
  }

  getVersion(): number | null {
    return this.db?.version ?? null;
  }

  getObjectStoreNames(): string[] {
    if (!this.db) return [];
    return Array.from(this.db.objectStoreNames);
  }

  async open(
    versionOverride?: number,
    signal?: AbortSignal
  ): Promise<IDBDatabase> {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    const targetVersion = versionOverride ?? this.schemaVersion;

    if (this.db && this.db.version === targetVersion) {
      return this.db;
    }

    if (this.db && this.db.version !== targetVersion) {
      this.close();
    }

    if (this.openingPromise) {
      return this.openingPromise;
    }

    const factory = this.getFactory();

    this.openingPromise = new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        this.openingPromise = null;
        fn();
      };

      const onAbort = () => {
        finish(() =>
          reject(new DOMException("Deschiderea IndexedDB anulată", "AbortError"))
        );
      };

      signal?.addEventListener("abort", onAbort, { once: true });

      const request = factory.open(this.databaseName, targetVersion);

      request.onupgradeneeded = event => {
        const db = request.result;
        const tx = request.transaction;
        if (!tx) return;
        const oldVersion = event.oldVersion ?? 0;
        const newVersion = event.newVersion ?? targetVersion;
        applyMemoryMigrations(db, tx, oldVersion, newVersion);
      };

      request.onblocked = () => {
        finish(() =>
          reject(
            new Error(
              "Actualizarea bazei de date locale este blocată de o altă conexiune"
            )
          )
        );
      };

      request.onerror = () => {
        finish(() =>
          reject(
            request.error ??
              new Error("Eroare la deschiderea bazei de date IndexedDB")
          )
        );
      };

      request.onsuccess = () => {
        const db = request.result;
        if (signal?.aborted) {
          db.close();
          onAbort();
          return;
        }

        db.onversionchange = () => {
          db.close();
          if (this.db === db) {
            this.db = null;
          }
        };

        db.onclose = () => {
          if (this.db === db) {
            this.db = null;
          }
        };

        this.db = db;
        finish(() => resolve(db));
      };
    });

    return this.openingPromise;
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.openingPromise = null;
  }

  async deleteDatabase(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    this.close();

    const factory = this.getFactory();

    await new Promise<void>((resolve, reject) => {
      const request = factory.deleteDatabase(this.databaseName);

      request.onsuccess = () => resolve();
      request.onerror = () =>
        reject(
          request.error ??
            new Error("Eroare la ștergerea bazei de date IndexedDB")
        );
      request.onblocked = () =>
        reject(
          new Error(
            "Ștergerea bazei de date locale este blocată de o altă conexiune"
          )
        );
    });
  }

  async runTransaction<T>(
    storeNames: string | string[],
    mode: IDBTransactionMode,
    executor: (
      tx: IDBTransaction,
      getStore: (name: string) => IDBObjectStore
    ) => Promise<T> | T,
    signal?: AbortSignal
  ): Promise<T> {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    const db = await this.open(undefined, signal);
    signal?.throwIfAborted();

    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let resultValue: T;
      let hasResult = false;
      let abortedBySignal = false;

      const onAbort = () => {
        abortedBySignal = true;
        try {
          tx.abort();
        } catch {
          // transaction may already be finished
        }
      };

      signal?.addEventListener("abort", onAbort, { once: true });

      tx.oncomplete = () => {
        signal?.removeEventListener("abort", onAbort);
        if (abortedBySignal) {
          reject(new DOMException("Operație IndexedDB anulată", "AbortError"));
          return;
        }
        resolve(resultValue);
      };

      tx.onabort = () => {
        signal?.removeEventListener("abort", onAbort);
        if (abortedBySignal) {
          reject(new DOMException("Operație IndexedDB anulată", "AbortError"));
        } else {
          reject(tx.error ?? new Error("Tranzacție IndexedDB anulată"));
        }
      };

      tx.onerror = () => {
        signal?.removeEventListener("abort", onAbort);
        reject(tx.error ?? new Error("Eroare în tranzacția IndexedDB"));
      };

      Promise.resolve(executor(tx, name => tx.objectStore(name)))
        .then(value => {
          resultValue = value;
          hasResult = true;
        })
        .catch(error => {
          if (!hasResult) {
            try {
              tx.abort();
            } catch {
              // ignore abort error
            }
          }
          signal?.removeEventListener("abort", onAbort);
          reject(error);
        });
    });
  }
}

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Eroare IndexedDB request"));
  });
}

export const memoryDatabase = new MemoryDatabase();
