const $ = (id) => document.getElementById(id);
let access = "", dashboard = null, directory = [];
function notice(message, kind = "") { $("status").textContent = message; $("status").className = `status ${kind}`; }
async function api(payload) {
  const res = await fetch("/api/engagement/visitor", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000) });
  let data; try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) { const err = new Error(data.error || `Request failed (${res.status}).`); err.status = res.status; throw err; }
  return data;
}
function errorMessage(err) { return navigator.onLine ? err.message || "Could not complete request. Retry." : "You are offline. Reconnect before registering or sending meetings. Your downloaded QR remains usable."; }
function element(tag, value, className) { const el = document.createElement(tag); el.textContent = value; if (className) el.className = className; return el; }
function renderDirectory() {
  const parent = $("companies"); parent.replaceChildren(); const query = $("search").value.trim().toLowerCase();
  const matches = directory.filter((d) => `${d.name} ${d.hall} ${d.stall}`.toLowerCase().includes(query));
  if (!matches.length) parent.append(element("p", "No matching published exhibitors."));
  for (const d of matches) {
    const card = document.createElement("article"); card.append(element("h3", d.name), element("p", d.stall ? `${d.hall} · ${d.stall}` : "Stall allocation pending", "muted"));
    if (d.description) card.append(element("p", d.description));
    if (typeof d.similarity === "number") card.append(element("p", `Semantic similarity: ${d.similarity.toFixed(2)} (not a probability)`, "muted"));
    if (d.match > 0) card.append(element("p", `${d.match} matching interest term(s)`, "muted"));
    if (dashboard?.status === "approved") {
      const details = document.createElement("details"); details.append(element("summary", "Plan a visit / send meeting message"));
      const form = document.createElement("form"); const date = document.createElement("input"); date.type = "date"; date.required = true; date.min = dashboard.start; date.max = dashboard.end; date.value = dashboard.start; date.setAttribute("aria-label", "Visit day");
      const time = document.createElement("input"); time.type = "time"; time.required = true; time.value = dashboard.open || "11:00"; time.min = dashboard.open || "00:00"; time.max = dashboard.close || "23:59"; time.setAttribute("aria-label", "Preferred visit time (event local time)");
      const message = document.createElement("textarea"); message.required = true; message.maxLength = 500; message.placeholder = "I would like to visit your stall to discuss…"; message.setAttribute("aria-label", "Meeting message");
      const submit = element("button", "Request meeting", "primary"); submit.type = "submit";
      form.append(element("label", "Exhibition day"), date, element("label", "Preferred time"), time, element("label", "Message"), message, submit);
      form.addEventListener("submit", async (event) => { event.preventDefault(); submit.disabled = true; try { await api({ action: "meeting", access, companyId: d.id, day: date.value, time: time.value, message: message.value }); notice("Meeting request saved. Awaiting exhibitor confirmation.", "success"); await loadDashboard(); } catch (err) { notice(errorMessage(err), "error"); } finally { submit.disabled = false; } });
      details.append(form); card.append(details);
    }
    parent.append(card);
  }
}
async function loadDashboard() {
  const current = access;
  const data = await api({ action: "dashboard", access: current });
  if (access !== current) return;
  dashboard = data; directory = data.directory;
  $("register-panel").hidden = true; $("access-panel").hidden = true; $("badge-panel").hidden = false; $("meetings").hidden = false; $("ai-panel").hidden = data.status !== "approved" || !data.aiAvailable;
  $("visitor-name").textContent = `${data.name} · ${data.eventName}`; $("visitor-status").textContent = data.status === "approved" ? "Approved visitor · Present this QR at the entrance and at exhibitor stalls." : "Registration pending organizer approval. Refresh status later.";
  $("qr").hidden = !data.qr; $("download").hidden = !data.qr; $("badge-code").textContent = data.badge || "";
  if (data.qr) { $("qr").src = data.qr; $("download").href = data.qr; } else { $("qr").removeAttribute("src"); $("download").removeAttribute("href"); }
  renderMeetings(data.meetings); renderDirectory();
}
function renderMeetings(meetings) {
  const list = $("meeting-list"); list.replaceChildren();
  for (const m of meetings) list.append(element("p", `${directory.find((d) => d.id === m.companyId)?.name || "Exhibitor"} · ${m.day} · ${m.time} · ${m.status}\n${m.message}`));
  if (!meetings.length) list.append(element("p", "No meeting requests yet."));
}
let statusBusy = false;
async function pollStatus() {
  if (statusBusy || !access || !dashboard || !navigator.onLine || document.hidden) return;
  // Do not interrupt an active meeting form.
  if (document.activeElement?.closest("#companies form")) return;
  statusBusy = true;
  const current = access;
  try {
    const data = await api({ action: "status", access: current });
    if (access !== current || !dashboard) return;
    if (data.status !== dashboard.status) await loadDashboard();
    else renderMeetings(data.meetings);
  } catch (err) {
    if (err.status === 403 && access === current) { $("logout").click(); notice("Your visitor access is invalid or revoked. Contact the organizer.", "error"); }
    // Transient failures retain the current view; the server still verifies every scan.
  }
  finally { statusBusy = false; }
}
setInterval(pollStatus, 20000);
window.addEventListener("online", pollStatus);

$("register").addEventListener("submit", async (e) => {
  e.preventDefault(); const button = e.submitter; button.disabled = true;
  try {
    const data = await api({ action: "register", name: $("name").value, email: $("email").value, company: $("company").value, designation: $("designation").value, phone: $("phone").value, interests: $("interests").value, consent: $("consent").checked, shareContact: $("share").checked });
    access = data.access; $("access").value = access;
    // A separate private credential is never added to the badge or service-worker cache.
    const blob = new Blob([`Futurex visitor private access code\n${access}\nKeep this code private.\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "Futurex-private-visitor-access.txt"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    notice(`Registration saved. Save this private access code safely before closing: ${access}`, "success");
    await loadDashboard();
  } catch (err) { notice(access ? `Registration was saved. Keep your private code: ${access}. Dashboard unavailable; retry opening it.` : errorMessage(err), "error"); }
  finally { button.disabled = false; }
});
$("access-form").addEventListener("submit", async (e) => { e.preventDefault(); access = $("access").value.trim(); try { await loadDashboard(); notice("Visitor portal opened.", "success"); } catch (err) { access = ""; notice(errorMessage(err), "error"); } });
$("refresh").addEventListener("click", async () => { try { await loadDashboard(); notice("Latest visitor status loaded.", "success"); } catch (err) { notice(errorMessage(err), "error"); } });
$("logout").addEventListener("click", () => { access = ""; dashboard = null; directory = []; $("access").value = ""; $("badge-panel").hidden = true; $("meetings").hidden = true; $("ai-panel").hidden = true; $("ai-consent").checked = false; $("qr").removeAttribute("src"); $("download").removeAttribute("href"); $("badge-code").textContent = ""; $("visitor-name").textContent = ""; $("visitor-status").textContent = ""; $("meeting-list").replaceChildren(); $("register-panel").hidden = false; $("access-panel").hidden = false; $("register").reset(); renderDirectory(); notice("Private portal closed. Enter your private code to reopen it."); });
$("search").addEventListener("input", renderDirectory);
$("load-directory").addEventListener("click", async () => { try { if (access && dashboard) await loadDashboard(); else { directory = (await api({ action: "directory" })).directory; renderDirectory(); } notice("Directory updated.", "success"); } catch (err) { notice(errorMessage(err), "error"); } });
$("ai-match").addEventListener("click", async () => {
  if (!$("ai-consent").checked) { notice("Select the AI data-processing consent first.", "error"); return; }
  $("ai-match").disabled = true;
  try { const result = await api({ action: "semantic", access, consent: true }); directory = result.directory; renderDirectory(); notice("AI semantic matching completed for up to 100 published exhibitors.", "success"); }
  catch (err) { notice(`AI matching unavailable: ${errorMessage(err)} Standard recommendations remain available.`, "error"); }
  finally { $("ai-match").disabled = false; }
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
