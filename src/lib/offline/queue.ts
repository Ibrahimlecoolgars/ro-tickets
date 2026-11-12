export type QueuedOfflineOperation = {
  localOperationId: string;
  operationType: 'CASH_SALE_DRAFT' | 'CHECK_IN';
  eventId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  lastError?: string;
  manualOnly?: boolean;
};

const DB_NAME = 'ro-tickets-offline';
const STORE = 'operations';
const DEVICES_STORE = 'devices';
const MANIFESTS_STORE = 'manifests';
const SCANS_STORE = 'scans';

export type OfflineDeviceCredential = {
  deviceId: string;
  eventId: string;
  deviceKey: string;
  label: string;
  createdAt: string;
};

export type OfflineTicketManifest = {
  deviceId: string;
  eventId: string;
  eventTitle: string;
  generatedAt: string;
  expiresAt: string;
  ticketCodeHashes: string[];
};

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB indisponible'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'localOperationId' });
      }
      if (!request.result.objectStoreNames.contains(DEVICES_STORE)) {
        request.result.createObjectStore(DEVICES_STORE, { keyPath: 'eventId' });
      }
      if (!request.result.objectStoreNames.contains(MANIFESTS_STORE)) {
        request.result.createObjectStore(MANIFESTS_STORE, { keyPath: 'deviceId' });
      }
      if (!request.result.objectStoreNames.contains(SCANS_STORE)) {
        request.result.createObjectStore(SCANS_STORE, { keyPath: 'scanKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function enqueueOfflineOperation(operation: QueuedOfflineOperation): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(operation);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function reserveOfflineCheckIn(operation: QueuedOfflineOperation & {
  payload: { deviceId: string; ticketCodeHash: string };
}): Promise<boolean> {
  const db = await openDb();
  const scanKey = `${operation.payload.deviceId}:${operation.payload.ticketCodeHash}`;
  const reserved = await new Promise<boolean>((resolve, reject) => {
    let added = false;
    const tx = db.transaction([STORE, SCANS_STORE], 'readwrite');
    const scans = tx.objectStore(SCANS_STORE);
    const lookup = scans.get(scanKey);
    lookup.onsuccess = () => {
      if (lookup.result) return;
      scans.add({ scanKey, eventId: operation.eventId, deviceId: operation.payload.deviceId, ticketCodeHash: operation.payload.ticketCodeHash, createdAt: operation.createdAt });
      tx.objectStore(STORE).add(operation);
      added = true;
    };
    lookup.onerror = () => tx.abort();
    tx.oncomplete = () => resolve(added);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Impossible de réserver le scan local.'));
  });
  db.close();
  return reserved;
}

export async function listOfflineOperations(): Promise<QueuedOfflineOperation[]> {
  const db = await openDb();
  const result = await new Promise<QueuedOfflineOperation[]>((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as QueuedOfflineOperation[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result;
}

export async function removeOfflineOperation(localOperationId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(localOperationId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveOfflineDevice(device: OfflineDeviceCredential): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DEVICES_STORE, 'readwrite');
    tx.objectStore(DEVICES_STORE).put(device);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getOfflineDevice(eventId: string): Promise<OfflineDeviceCredential | null> {
  const db = await openDb();
  const device = await new Promise<OfflineDeviceCredential | undefined>((resolve, reject) => {
    const request = db.transaction(DEVICES_STORE, 'readonly').objectStore(DEVICES_STORE).get(eventId);
    request.onsuccess = () => resolve(request.result as OfflineDeviceCredential | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return device ?? null;
}

export async function removeOfflineDevice(eventId: string, deviceId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([DEVICES_STORE, MANIFESTS_STORE], 'readwrite');
    const current = tx.objectStore(DEVICES_STORE).get(eventId);
    current.onsuccess = () => {
      if (current.result?.deviceId === deviceId) tx.objectStore(DEVICES_STORE).delete(eventId);
    };
    tx.objectStore(MANIFESTS_STORE).delete(deviceId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveOfflineManifest(manifest: OfflineTicketManifest): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MANIFESTS_STORE, 'readwrite');
    tx.objectStore(MANIFESTS_STORE).put(manifest);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getOfflineManifest(deviceId: string): Promise<OfflineTicketManifest | null> {
  const db = await openDb();
  const manifest = await new Promise<OfflineTicketManifest | undefined>((resolve, reject) => {
    const request = db.transaction(MANIFESTS_STORE, 'readonly').objectStore(MANIFESTS_STORE).get(deviceId);
    request.onsuccess = () => resolve(request.result as OfflineTicketManifest | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return manifest ?? null;
}

export async function markOfflineTicketUsed(deviceId: string, ticketCodeHash: string): Promise<void> {
  const manifest = await getOfflineManifest(deviceId);
  if (!manifest || !manifest.ticketCodeHashes.includes(ticketCodeHash)) return;
  await saveOfflineManifest({
    ...manifest,
    ticketCodeHashes: manifest.ticketCodeHashes.filter((hash) => hash !== ticketCodeHash),
  });
}

export async function rememberOfflineScan(deviceId: string, eventId: string, ticketCodeHash: string): Promise<void> {
  const db = await openDb();
  const scanKey = `${deviceId}:${ticketCodeHash}`;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SCANS_STORE, 'readwrite');
    tx.objectStore(SCANS_STORE).put({ scanKey, deviceId, eventId, ticketCodeHash, createdAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

// Ne jamais considérer une vente hors ligne comme payée par Wave/Orange Money.
// Les brouillons espèces et scans sont rejoués côté serveur avec une clé idempotente.
