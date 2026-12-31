const DB_NAME = "ro-tickets-offline";
const DB_VERSION = 3;
const statusNode = document.querySelector("#status");
const eventSelect = document.querySelector("#event");
const codeInput = document.querySelector("#code");
const pendingNode = document.querySelector("#pending");
const syncButton = document.querySelector("#sync");

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("operations")) db.createObjectStore("operations", { keyPath: "localOperationId" });
      if (!db.objectStoreNames.contains("devices")) db.createObjectStore("devices", { keyPath: "eventId" });
      if (!db.objectStoreNames.contains("manifests")) db.createObjectStore("manifests", { keyPath: "deviceId" });
      if (!db.objectStoreNames.contains("scans")) db.createObjectStore("scans", { keyPath: "scanKey" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readAll(storeName) {
  const db = await openDb();
  const values = await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return values;
}

async function readOne(storeName, key) {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly").objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

async function writeOne(storeName, value) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function deleteOne(storeName, key) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function reserveCheckIn(operation) {
  const db = await openDb();
  const scanKey = `${operation.payload.deviceId}:${operation.payload.ticketCodeHash}`;
  const reserved = await new Promise((resolve, reject) => {
    let added = false;
    const tx = db.transaction(["operations", "scans"], "readwrite");
    const scans = tx.objectStore("scans");
    const lookup = scans.get(scanKey);
    lookup.onsuccess = () => {
      if (lookup.result) return;
      scans.add({ scanKey, eventId: operation.eventId, deviceId: operation.payload.deviceId, ticketCodeHash: operation.payload.ticketCodeHash, createdAt: operation.createdAt });
      tx.objectStore("operations").add(operation);
      added = true;
    };
    lookup.onerror = () => tx.abort();
    tx.oncomplete = () => resolve(added);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Réservation du scan impossible."));
  });
  db.close();
  return reserved;
}

async function hashCode(code) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function pruneManifest(deviceId, codeHash) {
  const manifest = await readOne("manifests", deviceId);
  if (!manifest) return;
  manifest.ticketCodeHashes = manifest.ticketCodeHashes.filter((hash) => hash !== codeHash);
  await writeOne("manifests", manifest);
}

function setStatus(message, type = "info") {
  statusNode.textContent = message;
  statusNode.style.color = type === "error" ? "#9b1c1c" : type === "success" ? "#176b3a" : "#3d3154";
}

async function refresh() {
  const [manifests, operations] = await Promise.all([readAll("manifests"), readAll("operations")]);
  const choices = manifests.filter((manifest) => new Date(manifest.expiresAt).getTime() > Date.now());
  eventSelect.replaceChildren(...choices.map((manifest) => {
    const option = document.createElement("option");
    option.value = manifest.eventId;
    option.textContent = `${manifest.eventTitle || manifest.eventId} · ${manifest.ticketCodeHashes.length} billets en cache`;
    return option;
  }));
  const checkIns = operations.filter((operation) => operation.operationType === "CHECK_IN");
  pendingNode.replaceChildren(...checkIns.map((operation) => {
    const row = document.createElement("p");
    row.className = "pending";
    row.textContent = `${operation.lastError ? "À vérifier" : "En attente"} · ${operation.eventId} · ${new Date(operation.createdAt).toLocaleString("fr-FR")}${operation.lastError ? ` · ${operation.lastError}` : ""}`;
    return row;
  }));
  syncButton.disabled = !navigator.onLine || !checkIns.some((operation) => !operation.manualOnly);
  if (!choices.length) setStatus("Aucun manifeste disponible ou le manifeste a expiré. Reconnecte-toi et prépare l’événement.", "error");
}

async function scanOffline() {
  const eventId = eventSelect.value;
  const token = codeInput.value.trim();
  if (!eventId || !token) return;
  try {
    const manifest = (await readAll("manifests")).find((item) => item.eventId === eventId);
    if (!manifest || new Date(manifest.expiresAt).getTime() <= Date.now()) throw new Error("Manifeste absent ou expiré.");
    const device = await readOne("devices", eventId);
    if (!device || device.deviceId !== manifest.deviceId) throw new Error("Clé d’appareil absente. Reconnecte et prépare de nouveau cet appareil.");
    const ticketCodeHash = await hashCode(token);
    const operations = await readAll("operations");
    const localScan = await readOne("scans", `${device.deviceId}:${ticketCodeHash}`);
    if (localScan || operations.some((operation) => operation.operationType === "CHECK_IN" && operation.eventId === eventId && operation.payload?.ticketCodeHash === ticketCodeHash)) {
      throw new Error("Ce billet a déjà été scanné sur cet appareil.");
    }
    if (!manifest.ticketCodeHashes.includes(ticketCodeHash)) throw new Error("Billet absent du manifeste local; aucune validation hors ligne.");
    const operation = {
      localOperationId: crypto.randomUUID(), operationType: "CHECK_IN", eventId,
      payload: { deviceId: device.deviceId, ticketCodeHash }, createdAt: new Date().toISOString(),
    };
    if (!await reserveCheckIn(operation)) throw new Error("Ce billet a déjà été scanné sur cet appareil.");
    await pruneManifest(device.deviceId, ticketCodeHash);
    codeInput.value = "";
    setStatus("Billet reconnu localement. Contrôle provisoire enregistré; synchronisation serveur requise.", "success");
    await refresh();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Contrôle local impossible.", "error");
  }
}

async function syncPending() {
  if (!navigator.onLine) { setStatus("Toujours hors connexion. Les contrôles restent sur cet appareil.", "error"); return; }
  syncButton.disabled = true;
  try {
    const operations = (await readAll("operations")).filter((operation) => operation.operationType === "CHECK_IN" && !operation.manualOnly);
    const groups = new Map();
    for (const operation of operations) {
      const group = groups.get(operation.payload.deviceId) ?? [];
      group.push(operation);
      groups.set(operation.payload.deviceId, group);
    }
    for (const [deviceId, group] of groups) {
      const device = await readOne("devices", group[0].eventId);
      if (!device || device.deviceId !== deviceId) {
        for (const operation of group) await writeOne("operations", { ...operation, lastError: "Clé locale introuvable.", manualOnly: true });
        continue;
      }
      const response = await fetch("/api/organizer/offline/sync", {
        method: "POST", headers: { "Content-Type": "application/json", "x-ro-device-key": device.deviceKey },
        body: JSON.stringify({ operations: group.map((operation) => ({ localOperationId: operation.localOperationId, eventId: operation.eventId, payload: { ticketCodeHash: operation.payload.ticketCodeHash } })) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(payload.results)) {
        for (const operation of group) await writeOne("operations", { ...operation, lastError: payload.error || "Synchronisation refusée.", manualOnly: true });
        if (response.status === 403) {
          await deleteOne("devices", group[0].eventId);
          await deleteOne("manifests", deviceId);
          setStatus("Appareil révoqué ou accès retiré. Clé et manifeste locaux effacés; les contrôles en attente restent à examiner.", "error");
        }
        continue;
      }
      for (const result of payload.results) {
        const operation = group.find((item) => item.localOperationId === result.localOperationId);
        if (!operation) continue;
        if (result.status === "SYNCED") {
          await pruneManifest(deviceId, operation.payload.ticketCodeHash);
          await deleteOne("operations", operation.localOperationId);
          setStatus(result.message || "Contrôle synchronisé.", "success");
        } else if (result.status === "REJECTED") {
          await pruneManifest(deviceId, operation.payload.ticketCodeHash);
          await writeOne("operations", { ...operation, lastError: result.message || "Contrôle refusé.", manualOnly: true });
          setStatus(`Conflit à vérifier : ${result.message || "contrôle refusé"}`, "error");
        } else {
          await writeOne("operations", { ...operation, lastError: result.message || "Erreur temporaire.", manualOnly: false });
        }
      }
    }
    await refresh();
  } catch {
    setStatus("Connexion interrompue. Les opérations restent conservées localement.", "error");
  } finally { syncButton.disabled = false; }
}

document.querySelector("#scan").addEventListener("click", scanOffline);
codeInput.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); scanOffline(); } });
syncButton.addEventListener("click", syncPending);
window.addEventListener("online", () => { void syncPending(); });
window.addEventListener("offline", () => setStatus("Hors connexion. Les contrôles resteront provisoires jusqu’à synchronisation."));
void refresh().catch(() => setStatus("Stockage hors ligne indisponible dans ce navigateur.", "error"));
