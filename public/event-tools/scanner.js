import { parseWarpBayBadge, isSupportedVisitorBadge } from "./badge-format.js";
const $ = (id) => document.getElementById(id);
const DB_NAME = "futurex-visitor-scanner-v1";
let db, account = null, connected = false, syncing = false, stream = null, scanLoop = 0, cameraCapture = false;
function notice(message, kind = "") { $("status").textContent = message; $("status").className = `status ${kind}`; }
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore("pending", { keyPath: "requestId" }); req.result.createObjectStore("settings"); };
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
}
function storeRequest(name, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode); const req = fn(tx.objectStore(name));
    tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error || req.error); tx.onabort = () => reject(tx.error || new Error("Local storage operation failed."));
  });
}
const getAccount = () => storeRequest("settings", "readonly", (s) => s.get("account"));
const saveAccount = (a) => storeRequest("settings", "readwrite", (s) => s.put(a, "account"));
const allPending = () => storeRequest("pending", "readonly", (s) => s.getAll());
const savePending = (r) => storeRequest("pending", "readwrite", (s) => s.put(r));
const deletePending = (id) => storeRequest("pending", "readwrite", (s) => s.delete(id));
async function jsonRequest(url, options = {}) {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  try { response = await fetch(url, { ...options, credentials: "same-origin", cache: "no-store", signal: controller.signal }); }
  finally { clearTimeout(timer); }
  let data; try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) { const err = new Error(data.error || `Request failed (${response.status}).`); err.status = response.status; throw err; }
  return data;
}
function publish() {
  try { const channel = new BroadcastChannel("futurex-portal-updates-v1"); channel.postMessage("changed"); channel.close(); } catch { /* polling fallback */ }
}
let lookupSequence = 0;
async function lookup() {
  const sequence = ++lookupSequence;
  const badge = $("badge").value.trim(); const preview = $("visitor-preview"); preview.hidden = false; $("capture-result").hidden = false;
  if (!isSupportedVisitorBadge(badge)) { preview.textContent = "Enter or scan a valid badge."; return; }
  const external = parseWarpBayBadge(badge);
  const decoded = external ? `${external.name} · ${external.designation || "Visitor"}\n${external.company}\nBadge read. Contact details will be checked online.` : "Visitor identity will be verified when this scan syncs.";
  if (!navigator.onLine) { preview.textContent = `Offline. ${decoded}${account?.mode === "entrance" ? "\nEntry not verified." : ""}`; return; }
  preview.textContent = `${decoded}\nFinding registered details…`;
  try {
    const data = await jsonRequest("/api/engagement/staff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lookup", badge }) });
    if (sequence !== lookupSequence || $("badge").value.trim() !== badge) return;
    preview.textContent = `${data.name} · ${data.designation || "Visitor"}\n${data.company}\n${data.websiteMatched ? "Registered visitor found" : data.verified ? "Verified visitor" : "Badge read — entry not verified"}\n${data.email ? `Email: ${data.email}\n` : ""}${data.phone ? `Mobile: ${data.phone}\n` : ""}Previous visits: ${data.visits}${data.websiteMatched && !data.email && !data.phone ? "\nContact details not shared with this account." : ""}`;
  } catch { if (sequence === lookupSequence && $("badge").value.trim() === badge) preview.textContent = `${decoded}\nDetails unavailable right now. You can save and sync later.`; }
}
$("lookup").addEventListener("click", lookup);
$("badge").addEventListener("input", () => { $("visitor-preview").hidden = true; $("capture-result").hidden = true; });
for (const radio of document.querySelectorAll('input[name="interest"]')) radio.addEventListener("change", () => { $("rating").value = radio.value; });
function clearCapture() { lookupSequence++; cameraCapture = false; $("scan-form").reset(); $("badge").value = ""; $("rating").value = "0"; $("visitor-preview").hidden = true; $("capture-result").hidden = true; }
$("cancel-capture").addEventListener("click", clearCapture);
function applyAccount() {
  const valid = !!account && Date.now() - account.checkedAt < 7 * 86400000;
  $("save").disabled = !valid || saving; $("start").disabled = !valid; $("save").textContent = account?.mode === "entrance" ? "Save entry check" : "Save lead & scan next";
  $("lead-fields").hidden = account?.mode === "entrance";
  $("admin-link").hidden = account?.mode !== "entrance"; $("exhibitor-link").hidden = account?.mode !== "booth";
  $("ready").textContent = valid ? `${account.mode === "entrance" ? "Entrance check-in" : "Booth lead capture"} · ${connected ? "Account verified online" : "Offline session; server verification pending"}` : "Connect to the internet and verify your account to start.";
}
async function connect() {
  if (!db) return;
  const connectedBefore = connected;
  try {
    const current = await jsonRequest("/api/engagement/staff");
    if (typeof current.owner !== "string" || !["entrance", "booth"].includes(current.mode)) throw new Error("Invalid account response.");
    if (account && account.owner !== current.owner) { clearCapture(); stopCamera(); }
    account = { owner: current.owner, mode: current.mode, checkedAt: Date.now() }; await saveAccount(account); connected = true;
    if (!connectedBefore) notice("Ready to scan.", "success");
  } catch (err) {
    connected = false;
    if (err.status === 401 || err.status === 403 || err.status === 404) { account = null; await saveAccount(null); notice("Sign in to the original admin or exhibitor account online. Pending scans have not been deleted.", "error"); }
    else notice("Connection unavailable. Prepared devices can still save scans.");
  }
  applyAccount(); await renderQueue();
}
async function renderQueue() {
  const records = await allPending(); const own = records.filter((r) => r.owner === account?.owner);
  $("count").textContent = String(own.length); const list = $("queue"); list.replaceChildren();
  if (records.length > own.length) { const li = document.createElement("li"); li.textContent = `${records.length - own.length} scan(s) belong to a different or disconnected account. Sign in to that account to synchronize.`; list.append(li); }
  for (const r of own.sort((a, b) => a.observedAt.localeCompare(b.observedAt))) {
    const li = document.createElement("li"); li.textContent = `${new Date(r.observedAt).toLocaleString()} · ${parseWarpBayBadge(r.badge)?.name || r.badge.slice(-6)} · ${r.error || "Awaiting sync"} `;
    const del = document.createElement("button"); del.type = "button"; del.textContent = "Discard"; del.disabled = syncing;
    del.addEventListener("click", async () => { if (confirm("Permanently discard this unsynchronized scan?")) { await deletePending(r.requestId); await renderQueue(); } }); li.append(del); list.append(li);
  }
}
async function sync(retryRejected = false) {
  if (!db || syncing || !navigator.onLine) return;
  syncing = true; $("sync").disabled = true; let sent = 0, rejected = 0;
  try {
    // Recheck server identity before sending ANY pending scan.
    await connect(); if (!connected || !account) return;
    await renderQueue();
    for (const r of (await allPending()).filter((x) => x.owner === account.owner && (retryRejected || !x.error))) {
      try {
        await jsonRequest("/api/engagement/staff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...r, action: "scan" }) });
        await deletePending(r.requestId); sent++;
      } catch (err) {
        if (err.status === 401 || err.status === 403) { notice("Account changed or session expired. Sign in to the original account. Pending scans are safe.", "error"); break; }
        if (!err.status || err.status >= 500 || err.status === 429) { notice("Connection or server busy. Remaining scans are queued."); break; }
        await savePending({ ...r, error: err.message }); rejected++;
      }
    }
    if (sent) publish();
    if (sent || rejected) notice(`${sent} saved to your account${rejected ? `; ${rejected} need review` : ". Ready for next visitor."}`, rejected ? "error" : "success");
  } catch { notice("Local storage or connection problem. Do not close this page until you confirm pending scans.", "error"); }
  finally { syncing = false; $("sync").disabled = false; await renderQueue(); }
}
let saving = false;
$("scan-form").addEventListener("submit", async (e) => {
  e.preventDefault(); if (saving || !db || !account || $("save").disabled) return;
  saving = true; $("save").disabled = true;
  const activeAccount = account;
  try {
    const badge = $("badge").value.trim(); if (!isSupportedVisitorBadge(badge)) throw new Error("Use a valid exhibition visitor badge.");
    const records = await allPending(); if (records.length >= 500) throw new Error("Local queue is full. Synchronize before capturing more scans.");
    const last = await storeRequest("settings", "readonly", (s) => s.get("lastScan"));
    if (last?.owner === account.owner && last.badge === badge && Date.now() - last.at < 20000) throw new Error("This badge was just captured on this device. Wait 20 seconds before recording a new visit.");
    if (account?.owner !== activeAccount.owner) throw new Error("Account changed. Reverify before saving this visit.");
    const record = { owner: activeAccount.owner, requestId: crypto.randomUUID(), badge, observedAt: new Date().toISOString(), offline: !navigator.onLine || !connected, rating: activeAccount.mode === "booth" ? Number($("rating").value) : 0, notes: activeAccount.mode === "booth" ? $("notes").value.trim() : "" };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["pending", "settings"], "readwrite");
      tx.objectStore("pending").put(record);
      tx.objectStore("settings").put({ owner: activeAccount.owner, badge, at: Date.now() }, "lastScan");
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error("Local save cancelled."));
    });
    const reopenCamera = cameraCapture; clearCapture(); notice("Saved on this device. Ready for the next visitor.", "success"); await renderQueue(); if (navigator.onLine) void sync(); if (activeAccount.mode === "booth" && reopenCamera) $("start").click();
  } catch (err) { notice(err.message || "Could not save scan locally.", "error"); }
  finally { saving = false; applyAccount(); }
});
function stopCamera() { cancelAnimationFrame(scanLoop); stream?.getTracks().forEach((track) => track.stop()); stream = null; $("camera").hidden = true; $("camera").srcObject = null; $("stop").hidden = true; }
const canvas = document.createElement("canvas");
const context = canvas.getContext("2d", { willReadFrequently: true });
function decodeImage(source, width, height) {
  if (!context || typeof window.jsQR !== "function" || !width || !height) return null;
  const scale = Math.min(1, 1000 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return window.jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}
function acceptBadge(value, fromCamera = false) {
  if (!isSupportedVisitorBadge(value)) { notice("QR found, but its format is not supported for this event.", "error"); return false; }
  cameraCapture = fromCamera; $("badge").value = value; stopCamera();
  $("alternatives").open = false; $("capture-result").hidden = false; (account?.mode === "entrance" ? $("save") : document.querySelector('input[name="interest"]')).focus();
  notice("Visitor badge read."); void lookup(); return true;
}
$("start").addEventListener("click", async () => {
  stopCamera(); clearCapture();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera requires HTTPS (or localhost) and browser permission. Use a QR photo or paste the decoded value.");
    let detector = null;
    if ("BarcodeDetector" in window) { try { detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch { /* use local decoder */ } }
    if (!detector && typeof window.jsQR !== "function") throw new Error("Offline QR decoder is not installed. Reconnect and reload the scanner, or paste the decoded value.");
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    const video = $("camera"), activeStream = stream; video.srcObject = stream; video.hidden = false; $("stop").hidden = false; await video.play();
    let last = 0;
    async function frame(timestamp) {
      if (stream !== activeStream) return;
      if (timestamp - last < 180 || video.readyState < 2) { scanLoop = requestAnimationFrame(frame); return; }
      last = timestamp;
      try {
        let value = null;
        if (detector) { try { const codes = await detector.detect(video); value = codes.find((c) => isSupportedVisitorBadge(c.rawValue))?.rawValue ?? null; } catch { detector = null; } }
        if (!value) value = decodeImage(video, video.videoWidth, video.videoHeight);
        if (stream !== activeStream) return;
        if (value && acceptBadge(value, true)) return;
      } catch { /* wait for the next camera frame */ }
      if (stream === activeStream) scanLoop = requestAnimationFrame(frame);
    }
    scanLoop = requestAnimationFrame(frame);
  } catch (err) { stopCamera(); notice(err.message || "Camera could not start. Use QR photo or paste the decoded value.", "error"); }
});
$("photo").addEventListener("change", async () => {
  const file = $("photo").files?.[0]; if (!file) return;
  if (file.size > 15 * 1024 * 1024) { notice("Choose a QR image under 15 MB.", "error"); return; }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const value = decodeImage(image, image.naturalWidth, image.naturalHeight);
    if (!value) { notice("No readable QR found. Use a clear, close image of the QR.", "error"); return; }
    acceptBadge(value);
  } catch { notice("Could not read this image. Use a clear JPEG or PNG.", "error"); }
  finally { URL.revokeObjectURL(url); $("photo").value = ""; }
});
$("stop").addEventListener("click", stopCamera);
$("connect").addEventListener("click", () => { navigator.storage?.persist?.().catch(() => {}); void sync(); }); $("sync").addEventListener("click", () => sync(true));
$("forget").addEventListener("click", async () => {
  if (!db || syncing || saving) return;
  if (!confirm("Forget the locally prepared account? Pending scans will remain and can only be synchronized by the original account.")) return;
  account = null; connected = false; await saveAccount(null); stopCamera(); applyAccount(); await renderQueue(); notice("Local account cleared. Sign in online to prepare this device again.");
});
window.addEventListener("online", () => sync()); window.addEventListener("offline", () => { connected = false; applyAccount(); notice("Offline — scans will be saved on this device."); });
window.addEventListener("pagehide", stopCamera);
setInterval(() => { if (!document.hidden && navigator.onLine && db) void allPending().then(rows => { if (!connected || rows.some(r => r.owner === account?.owner && !r.error)) void sync(); }).catch(() => {}); }, 30000);
async function init() {
  try { db = await openDb(); account = await getAccount() || null; applyAccount(); await renderQueue(); if (navigator.onLine) void sync(); else notice("Offline scanner ready if this device was prepared online."); }
  catch { notice("Local browser storage is unavailable. Offline scanning cannot be safely used on this device.", "error"); }
  if ("serviceWorker" in navigator) {
    try { await navigator.serviceWorker.register("./sw.js", { scope: "./" }); await Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => setTimeout(() => reject(new Error("Offline shell installation timed out.")), 15000))]); $("ready").textContent += " · Offline shell installed. Test airplane mode before use."; }
    catch { notice("Offline shell could not be installed. Keep this page open and use online mode.", "error"); }
  }
}
init();

if (window.parent !== window) {
  document.documentElement.classList.add("embedded");
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => window.parent.postMessage({ type: "futurex-scanner-height", height: document.querySelector("main").getBoundingClientRect().height }, window.location.origin));
    observer.observe(document.body);
  }
}
