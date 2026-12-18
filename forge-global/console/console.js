(() => {
"use strict";
if (window.ForgeConsole) return;

const MERMAID_SRC = "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js";
const MERMAID_SRI = "sha384-WmdflGW9aGfoBdHc4rRyWzYuAjEmDwMdGdiPNacbwfGKxBW/SO6guzuQ76qjnSlr";
const STORE_KEY = "forgeConsole.project";
const THEME_KEY = "forgeConsole.theme";

const S = {
  projects: [], projectId: "", board: null, loading: false, error: "", loadedAt: 0,
  view: "overview", phase: "all", filters: {}, query: {}, dragging: false, flowsFor: "",
  welcome: null, adding: "", hosted: false,
};
let mounted = false, pollTimer = null, clockTimer = null, toastTimer = null, sortables = [];

const $ = (id) => document.getElementById("fc-" + id);
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bold = (v) => esc(v).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const cls = (s) => String(s || "").replace(/[^A-Za-z0-9]+/g, "-");
const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? c : "");
const safeUrl = (u) => (/^https:\/\//i.test(String(u || "")) ? u : "");
const pad = (n) => String(n).padStart(2, "0");
function ago(t) {
  if (!t) return "";
  const m = Math.round((Date.now() - (typeof t === "string" ? Date.parse(t) : t)) / 60000);
  return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago";
}

function toast(msg) {
  const t = $("toast"); if (!t) return;
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 3500);
}

async function api(path, body) {
  const res = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json", "X-Forge-Console": "1" }, body: JSON.stringify(body) } : { cache: "no-store" });
  if (res.status === 401) { location.reload(); throw new Error("Login required."); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed (" + res.status + ").");
  return json;
}

/* ---------- data helpers ---------- */
const B = () => S.board || { issues: [], statuses: [], milestones: [], labels: [], content: null };
const C = () => B().content || {};
const live = () => B().issues;
const phaseOf = (i) => i.milestone || "";
const isDone = (i) => i.statusType === "completed";
const isReview = (name) => /review|test/i.test(name || "");
const statusLabel = (name) => (C().statusLabels && C().statusLabels[name]) || name;
function statusColor(st) {
  if (!st) return "var(--st-backlog)";
  if (st.type === "started" && isReview(st.name)) return "var(--st-review)";
  return "var(--st-" + st.type + ")";
}
const statusByName = (name) => B().statuses.find((s) => s.name === name);
const labelColor = (name) => { const l = B().labels.find((x) => x.name === name); return (l && safeColor(l.color)) || "var(--muted)"; };
function phaseNames() {
  if (B().milestones.length) return B().milestones.map((m) => m.name);
  return [...new Set(live().map(phaseOf).filter(Boolean))].sort();
}
function currentPhase() {
  const names = phaseNames();
  for (const n of names) if (live().some((i) => phaseOf(i) === n && !isDone(i))) return n;
  return names[names.length - 1] || "";
}
const short = (n) => (n || "").split(":")[0];
// Glossary tabs live inside the Library now, so they don't get a room of their own.
const tabs = () => (Array.isArray(C().tabs) ? C().tabs.filter((t) => t && t.kind !== "glossary" && /^[a-z0-9-]+$/i.test(t.id || "") && !SHELL_VIEWS.includes(t.id)) : []);
// Rooms every project gets from the Console itself, whatever its console.json says.
// A project tab can't take one of these ids.
const SHELL_VIEWS = ["overview", "board", "flows", "library", "changes", "security", "artifacts", "projects"];
const glossaryIds = () => (Array.isArray(C().tabs) ? C().tabs.filter((t) => t && t.kind === "glossary").map((t) => t.id) : []).concat(["glossary"]);
const changes = () => live().filter((i) => i.labels.includes("Change"));
const needsYou = () => live().filter((i) => !isDone(i) && (isReview(i.status) || i.labels.includes("Decision")));

/* ---------- theme ---------- */
function theme() { return ($("root") && $("root").dataset.theme) || "dark"; }
function setTheme(t) {
  $("root").dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
  paintThemeButton();
  if (S.view === "flows") { S.flowsFor = ""; render(); }
}
function paintThemeButton() {
  const b = $("theme"); if (!b) return;
  const next = theme() === "dark" ? "light" : "dark";
  b.textContent = next === "light" ? "Light" : "Dark";
  b.setAttribute("aria-label", "Switch to " + next + " mode");
}
function paintTitle() {
  const p = S.projects.find((x) => x.id === S.projectId);
  const name = C().title || (p && p.name) || "Forge";
  $("pname").textContent = name;
  document.title = name + " · Forge Console";
  const host = $("host");
  if (host) host.textContent = S.hosted ? location.host : "This computer";
}
function tick() {
  const el = $("clock"); if (!el) return;
  const d = new Date(); el.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

/* ---------- routing ---------- */
// Numbering: Console rooms, then the project's own tabs, then Changes, Security,
// Artifacts and Projects. Security and Artifacts always sit right after Changes.
function views() { return ["overview", "board", "flows", "library"].concat(tabs().map((t) => t.id), ["changes", "security", "artifacts", "projects"]); }
function renderNav() {
  const items = [["overview", "Overview"], ["board", isGuide() ? "Checklist" : "Board"], ["flows", (C().flows && C().flows.label) || "Flows"], ["library", "Library"]];
  tabs().forEach((t) => items.push([t.id, t.label || t.id]));
  items.push(["changes", "Changes"], ["security", "Security"], ["artifacts", "Artifacts"], ["projects", "Projects"]);
  const n = changes().filter((i) => !isDone(i)).length;
  $("nav").innerHTML = items.map(([k, l], idx) => '<a href="#' + esc(k) + '" class="' + (S.view === k ? "on" : "") + '"' + (S.view === k ? ' aria-current="page"' : "") + "><i>" + pad(idx + 1) + "</i>" + esc(l) +
    (k === "changes" && n ? '<span class="fc-badge">' + n + "</span>" : "") + "</a>").join("");
}
function route() {
  if (!mounted) return;
  let h = (location.hash || "#overview").slice(1);
  if (glossaryIds().includes(h)) {
    // Old Glossary links open the Library's Glossary.
    Object.assign(window.ForgeLibrary.state, { view: "glossary", q: "", article: "" });
    history.replaceState(history.state, "", "#library"); h = "library";
  }
  S.artRecord = "";
  if (h.startsWith("artifacts/")) { S.artRecord = decodeURIComponent(h.slice(10)); h = "artifacts"; }
  S.view = views().includes(h) ? h : S.projects.length || !S.welcome ? "overview" : "projects";
  render();
}

/* ---------- loading ---------- */
async function loadProjects() {
  const { projects, hosted } = await api("/api/console/projects");
  if (!mounted) return;
  // A copy of the Console hosted on a website says so here. It hides what
  // only works on the computer that runs Forge.
  S.hosted = hosted === true;
  S.projects = projects;
  if (!projects.length) { S.view = "projects"; loadWelcome(); return; }
  const fromUrl = new URLSearchParams(location.search).get("p");
  let saved = null; try { saved = localStorage.getItem(STORE_KEY); } catch (e) {}
  // Start on your own first project; the Forge Guide when you don't have one yet.
  const own = projects.find((p) => !p.guide);
  const pick = [fromUrl, saved].find((id) => projects.some((p) => p.id === id)) || (own || projects[0] || {}).id || "";
  $("project").innerHTML = projects.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>").join("");
  if (pick) await selectProject(pick);
}
async function selectProject(id) {
  S.projectId = id; S.art = null; S.sec = null; S.secMsg = null; S.secSel = ""; S.secMore = false; S.phase = "all"; S.filters = {}; S.query = {}; S.flowsFor = ""; S.error = ""; S.loadedAt = 0;
  $("project").value = id;
  try { localStorage.setItem(STORE_KEY, id); } catch (e) {}
  const url = new URL(location.href); url.searchParams.set("p", id); history.replaceState(history.state, "", url);
  S.board = null; paintTitle(); render();
  await loadBoard();
}
// Each load has a number. Switching projects starts a new load at once, even while the
// last project's board is still on its way; an answer for a project no longer picked is
// dropped. (Before, a switch during a load was ignored and the page stayed on Loading.)
let loadSeq = 0;
async function loadBoard(quiet, fresh) {
  if (!S.projectId) return;
  if (S.loading && S.loadingFor === S.projectId && !fresh) return;
  const id = S.projectId, seq = ++loadSeq;
  S.loading = true; S.loadingFor = id; if (!quiet) renderSync();
  try {
    const board = await api("/api/console/board?project=" + encodeURIComponent(id) + (fresh ? "&fresh=1" : ""));
    if (!mounted || seq !== loadSeq || id !== S.projectId || board.project.id !== id) return;
    const contentChanged = JSON.stringify((S.board && S.board.content) || null) !== JSON.stringify(board.content || null);
    S.board = board; S.error = ""; S.loadedAt = Date.now();
    if (contentChanged) { S.flowsFor = ""; paintTitle(); }
  } catch (e) { if (seq === loadSeq && id === S.projectId) S.error = e.message; }
  finally { if (seq === loadSeq) { S.loading = false; S.loadingFor = ""; } }
  if (!mounted || seq !== loadSeq) return;
  if (!views().includes(S.view)) S.view = "overview";
  render();
}

/* ---------- render ---------- */
// The Forge version this copy came from: the website loads console.js?v=<version>; the
// Console on this computer shows it in the header. The footer repeats it on both copies.
const SCRIPT_VERSION = ((/[?&]v=(\d+\.\d+\.\d+)/.exec((document.currentScript && document.currentScript.src) || "")) || [])[1] || "";
function renderFooter() {
  const head = document.getElementById("fo-version");
  const v = SCRIPT_VERSION || (head && /^\d/.test(head.textContent.trim()) ? head.textContent.trim().replace(/^v/, "") : "");
  let f = $("foot");
  if (!f) { const main = $("main"); if (!main) return; f = document.createElement("p"); f.id = "fc-foot"; f.className = "fc-wrap fc-foot"; main.after(f); }
  f.textContent = v ? "Forge Console v" + v : "Forge Console";
}
function render() {
  if (!mounted || S.dragging) return;
  renderNav(); renderSync(); renderFooter();
  const main = $("main");
  // A new tab or project fades in, so the change is plain to see.
  const key = S.view + "|" + S.projectId + "|" + (S.board ? 1 : 0);
  if (main && key !== S.paintKey) { S.paintKey = key; main.classList.remove("fc-enter"); void main.offsetWidth; main.classList.add("fc-enter"); clearTimeout(S.enterTimer); S.enterTimer = setTimeout(() => main.classList.remove("fc-enter"), 700); }
  if (S.view === "projects") { renderWelcome(main); return; }
  if (S.view === "library") {
    if (!S.lib) loadLibrary();
    window.ForgeLibrary.render(main, { data: S.lib, projectId: S.projectId });
    return;
  }
  const pb = $("projbtn"); if (pb) pb.hidden = S.hosted || isGuide();
  // Security and Artifacts don't need the board, so they open at once on a project switch.
  if (!S.board && !["security", "artifacts"].includes(S.view)) { main.innerHTML = S.error ? '<div class="fc-banner bad">' + esc(S.error) + "</div>" : '<p class="fc-empty fc-loading">Loading ' + esc(projectName()) + "…</p>"; return; }
  const banner = (S.error ? '<div class="fc-banner bad">' + esc(S.error) + " Showing the last data.</div>" : "") + (["security", "artifacts", "projects", "library"].includes(S.view) ? "" : sourceBanner());
  if (S.view === "overview") renderOverview(main, banner);
  else if (S.view === "board") renderBoard(main, banner);
  else if (S.view === "flows") renderFlows(main);
  else if (S.view === "changes") renderChanges(main, banner);
  else if (S.view === "security") renderSecurity(main, banner);
  else if (S.view === "artifacts") renderArtifacts(main, banner);
  else {
    const t = tabs().find((x) => x.id === S.view);
    if (t && t.kind === "catalog") renderCatalog(main, t);
    else if (t && t.kind === "glossary") renderGlossary(main, t);
    else main.innerHTML = '<p class="fc-empty">This tab has no layout yet.</p>';
  }
}
function boardSource() {
  const src = (S.board && S.board.boardSource) || "linear";
  return src === "local" || src === "guide" ? src : "linear";
}
function boardLabel() {
  return boardSource() === "guide" ? "Getting started" : boardSource() === "local" ? "Local notes" : linearDown() ? "Linear unreachable" : "Linear";
}
/** Linear couldn't be reached: the cards shown are the last good copy (or none). */
function linearDown() { return boardSource() === "linear" && !!(S.board && S.board.linearError); }
/** Cards can't be moved or made: local notes, the Guide, or Linear is down. */
function isLocalBoard() {
  return boardSource() !== "linear" || linearDown();
}
function clockTime(t) { const d = new Date(t); return isNaN(d) ? "" : d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
function linearWhen(t) {
  const d = new Date(t); if (!t || isNaN(d)) return "";
  return (new Date().toDateString() === d.toDateString() ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ", ") + clockTime(t);
}
/** Says plainly where the cards come from whenever they aren't live Linear cards. */
function sourceBanner() {
  if (!S.board || isGuide()) return "";
  if (linearDown()) {
    const e = S.board.linearError, at = S.board.linearAt;
    return '<div class="fc-banner bad fc-linear-down" role="alert"><b>Can\'t reach Linear. These are not your live cards.</b> ' + esc(e.message || "") +
      " " + (at ? "Showing your last Linear copy, from " + esc(linearWhen(at)) + "." : "No Linear copy is saved on this computer yet, so the Board is empty.") +
      ' <button class="fc-btn small" data-act="refresh">Retry</button></div>';
  }
  if (boardSource() === "local") {
    if (S.hosted) return '<div class="fc-banner fc-local-notes"><b>Local notes, not Linear.</b> This project isn\'t linked to a Linear project yet. Link it from Project settings in the Console on your computer.</div>';
    return '<div class="fc-banner fc-local-notes"><b>Local notes, not Linear.</b> Forge couldn\'t find a Linear project named ' + esc(projectName()) + ". Pick its Linear project and the Board switches over by itself. " +
      '<button class="fc-btn small go" data-act="proj-open">Link to Linear</button></div>';
  }
  return "";
}
function isGuide() { return S.projectId === "forge-guide"; }
async function loadLibrary() {
  if (S.libLoading) return;
  S.libLoading = true;
  try { S.lib = await api("/api/console/library"); } catch (e) { S.lib = { articles: [], projects: [], error: e.message }; }
  S.libLoading = false;
  if (S.view === "library") render();
}
function renderSync() {
  let c = "", msg;
  const label = boardLabel();
  // Right after a project switch there's no board yet. (This line used to crash here,
  // which stopped the new project from loading.)
  if (!S.board) msg = S.error ? label + " · " + S.error : "Loading " + projectName() + "…";
  else if (S.error) { c = "bad"; msg = label + " " + (S.loadedAt ? "· last data " + ago(S.loadedAt) : "· offline"); }
  else if (linearDown()) { c = "bad"; msg = label + (S.board.linearAt ? " · copy from " + linearWhen(S.board.linearAt) : ""); }
  else if (S.loadedAt && boardSource() === "linear" && S.board.linearAt) { c = "ok"; msg = "Updated from Linear at " + clockTime(S.board.linearAt); }
  else if (S.loadedAt) { c = "ok"; msg = label + " · " + ago(S.loadedAt); }
  else msg = label + " · connecting";
  $("sync").innerHTML = '<i class="fc-led ' + c + '"></i><span>' + esc(msg) + '</span><button class="fc-btn small ghost" data-act="refresh">Refresh</button>';
}

function pillHtml(i, extra) {
  const lab = i.labels.find((l) => l !== "Change") || i.labels[0];
  const st = statusByName(i.status);
  return '<button class="fc-pill" style="border-left-color:' + statusColor(st) + '" data-act="issue" data-id="' + esc(i.uuid) + '">' +
    '<span class="id">' + esc(i.id) + '</span><span class="t">' + esc(i.title) + (extra ? "<small>" + esc(extra) + "</small>" : "") + "</span>" +
    (lab ? '<span class="fc-lab" style="color:' + labelColor(lab) + '">' + esc(lab) + "</span>" : "") + "</button>";
}
const widget = (title, count, body) => '<div class="fc-widget"><div class="fc-wh"><h3>' + esc(title) + '</h3><span class="count">' + pad(count) + "</span></div>" + body + "</div>";

function readinessTab() { return tabs().find((t) => t.kind === "catalog" && t.readiness && Array.isArray(t.statuses) && Array.isArray(t.items)); }

function renderOverview(main, banner) {
  const names = phaseNames(), now = currentPhase(), L = live();
  const open = L.filter((i) => !isDone(i)), done = L.filter(isDone);
  const bugs = open.filter((i) => i.labels.includes("Bug")), active = open.filter((i) => i.statusType === "started");
  const pct = L.length ? Math.round((done.length / L.length) * 100) : 0;
  const stat = (label, value, tone) => '<div class="fc-stat ' + (tone || "") + '"><span class="fc-label">' + esc(label) + "</span><b>" + esc(value) + "</b></div>";
  const telemetry = '<div class="fc-telemetry">' +
    stat("Current milestone", short(now) || "None") + stat("Open cards", pad(open.length)) + stat("In motion", pad(active.length)) +
    stat("Needs you", pad(needsYou().length), needsYou().length ? "warn" : "") + stat("Open bugs", pad(bugs.length), bugs.length ? "bad" : "") + stat("Complete", pct + "%") + "</div>";

  const progressTypes = B().statuses.filter((s) => s.type === "completed" || s.type === "started").reverse();
  const phases = names.map((n) => {
    const its = L.filter((i) => phaseOf(i) === n), tot = its.length || 1;
    const segs = progressTypes.map((s) => { const c = its.filter((i) => i.status === s.name).length; return '<i style="width:' + (c / tot * 100) + "%;background:" + statusColor(s) + '"></i>'; }).join("");
    const d = its.filter(isDone).length;
    const parts = n.split(":"), head = parts.length > 1 ? parts[0] : "Milestone", title = parts.length > 1 ? parts.slice(1).join(":").trim() : n;
    return '<div class="fc-phase ' + (n === now ? "now" : "") + '"><div class="pn">' + esc(head) + (n === now ? " · active" : "") + '</div><div class="pt">' + esc(title) + "</div>" +
      '<div class="fc-bar" role="img" aria-label="' + d + " of " + its.length + ' done">' + segs + '</div><div class="pc">' + pad(d) + " / " + pad(its.length) + " done</div></div>";
  }).join("");

  const W = [
    { t: "Needs you", items: needsYou(), extra: (i) => (isReview(i.status) ? "Review it" : "Your call"), none: "Nothing waiting on you." },
    { t: "In progress", items: L.filter((i) => i.statusType === "started" && !isReview(i.status)), none: "Nothing in progress." },
    { t: "Next up" + (now ? " · " + short(now) : ""), items: L.filter((i) => (!now || phaseOf(i) === now) && (i.statusType === "unstarted" || i.statusType === "backlog") && !i.labels.includes("Change")).sort((a, b) => (a.statusType === "unstarted" ? -1 : 1) - (b.statusType === "unstarted" ? -1 : 1)).slice(0, 8), none: "This milestone is clear." },
    { t: "Bugs", items: bugs, none: "No open bugs." },
    { t: "Recently done", items: done.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6), none: "Nothing done yet." },
  ];
  let html = W.map((w) => widget(w.t, w.items.length, w.items.length ? w.items.map((i) => pillHtml(i, w.extra ? w.extra(i) : "")).join("") : '<div class="fc-empty">' + esc(w.none) + "</div>")).join("");

  const rt = readinessTab();
  if (rt) {
    const items = rt.items, tot = items.length || 1, key = rt.statusKey || "s";
    const bar = rt.statuses.map((s) => '<i style="width:' + (items.filter((t) => t[key] === s.k).length / tot * 100) + "%;background:" + (safeColor(s.color) || "var(--muted)") + '"></i>').join("");
    const leg = rt.statuses.map((s) => '<span><b style="background:' + (safeColor(s.color) || "var(--muted)") + '"></b>' + esc(s.label) + " " + items.filter((t) => t[key] === s.k).length + "</span>").join("");
    html += widget(rt.readiness, items.length, '<div class="fc-readiness" role="img" aria-label="Status breakdown">' + bar + '</div><div class="fc-leg">' + leg + "</div>" +
      '<div class="fc-row" style="margin-top:14px"><a class="fc-btn small" href="#' + esc(rt.id) + '">Open ' + esc(rt.label) + '</a><a class="fc-btn small" href="#flows">Open ' + esc((C().flows && C().flows.label) || "Flows") + "</a></div>");
  }
  const waiting = changes().filter((i) => !isDone(i));
  html += widget("Changes waiting", waiting.length, waiting.length ? waiting.slice(0, 5).map((i) => pillHtml(i)).join("") + '<a class="fc-btn small" href="#changes">Open Changes</a>' : '<div class="fc-empty">No changes waiting.</div>');

  const note = !B().content && B().contentNote ? '<div class="fc-banner">' + esc(B().contentNote) + "</div>" : "";
  main.innerHTML = banner + note + telemetry +
    '<div class="fc-strip-head"><span class="fc-label">Milestones</span></div><div class="fc-phases">' + (phases || '<div class="fc-empty">This project has no milestones in Linear.</div>') + "</div>" +
    '<div class="fc-widgets">' + html + "</div>";
}

function renderBoard(main, banner) {
  const names = phaseNames();
  const chips = ['<button class="fc-chip ' + (S.phase === "all" ? "on" : "") + '" data-act="phase" data-k="all">All milestones</button>'].concat(names.map((n) =>
    '<button class="fc-chip ' + (S.phase === n ? "on" : "") + '" data-act="phase" data-k="' + esc(n) + '">' + esc(short(n)) + "</button>")).join("");
  const its = live().filter((i) => S.phase === "all" || phaseOf(i) === S.phase);
  const cols = B().statuses.map((s) => {
    const list = its.filter((i) => i.status === s.name);
    return '<div class="fc-col"><h3><i style="background:' + statusColor(s) + '"></i>' + esc(statusLabel(s.name)) + "<span>" + pad(list.length) + "</span></h3>" +
      '<div class="fc-drop" data-status="' + esc(s.id) + '">' + list.map((i) => pillHtml(i, short(phaseOf(i)))).join("") + "</div>" +
      (isLocalBoard() ? "" : '<button class="fc-add" data-act="new" data-status="' + esc(s.id) + '">+ New card</button>') + "</div>";
  }).join("");
  const hint = linearDown() ? "Read-only until Linear answers again."
    : isLocalBoard() ? "Read-only local notes from memory/backlog.md. Link Linear to move cards."
    : (B().linearAt ? "Updated from Linear at " + linearWhen(B().linearAt) + ". " : "") + "Drag a card to another column to change its status in Linear. Click a card to see or edit it.";
  main.innerHTML = banner + '<div class="fc-chips mb">' + chips + '</div><p class="fc-hint">' + esc(hint) + '</p><div class="fc-cols" id="fc-cols">' + cols + "</div>";
  destroySortables();
  if (isLocalBoard() || !window.Sortable) return;
  document.querySelectorAll("#fc-cols .fc-drop").forEach((el) => {
    sortables.push(window.Sortable.create(el, {
      group: "board", animation: 150, delay: 180, delayOnTouchOnly: true,
      onStart: () => { S.dragging = true; },
      onEnd: (ev) => {
        S.dragging = false;
        const i = live().find((x) => x.uuid === ev.item.dataset.id), to = ev.to.dataset.status;
        if (i && to && i.statusId !== to) moveIssue(i, to); else render();
      },
    }));
  });
}
function destroySortables() { sortables.forEach((x) => { try { x.destroy(); } catch (e) {} }); sortables = []; }
async function moveIssue(i, stateId) {
  const st = B().statuses.find((s) => s.id === stateId); if (!st) return render();
  const from = { status: i.status, statusId: i.statusId, statusType: i.statusType };
  Object.assign(i, { status: st.name, statusId: st.id, statusType: st.type }); render();
  try { await api("/api/console/issue", { id: i.uuid, stateId }); toast(i.id + " moved to " + statusLabel(st.name)); loadBoard(true, true); }
  catch (e) { Object.assign(i, from); render(); toast("Didn't move: " + e.message); }
}

/* ---------- flows ---------- */
let mermaidPromise = null;
function loadMermaid() {
  if (window.mermaid) return Promise.resolve(window.mermaid);
  if (!mermaidPromise) mermaidPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = MERMAID_SRC; s.integrity = MERMAID_SRI; s.crossOrigin = "anonymous";
    s.onload = () => resolve(window.mermaid); s.onerror = () => { mermaidPromise = null; reject(new Error("Diagrams did not load.")); };
    document.head.appendChild(s);
  });
  return mermaidPromise;
}
function renderFlows(main) {
  const f = C().flows;
  if (!f || !Array.isArray(f.items) || !f.items.length) {
    S.flowsFor = "";
    main.innerHTML = '<div class="fc-panel"><div class="fc-wh"><h3>No flows yet</h3></div><p class="fc-hint">' +
      esc(B().contentNote || "This project's docs/console/console.json has no flows.") +
      "</p><p class=\"fc-hint\">" + (S.hosted ? "Flows come from <code>docs/console/console.json</code> in this project's GitHub repo. In the Console on your computer, press Connect your AI to have your agent draw them."
        : "Your agent can draw them from the code and keep them up to date. Press Connect your AI for the prompt, and to teach this project's agents to do it by themselves.") + "</p>" +
      (S.hosted ? "" : '<div class="fc-row"><button class="fc-btn go" data-act="ai-open">Connect your AI</button><button class="fc-btn" data-act="art-get"' + (S.artSending ? " disabled" : "") + ">" + (S.artSending ? "Catching up…" : "Check GitHub for flows") + "</button></div>") + "</div>";
    return;
  }
  const items = f.items;
  if (S.flowsFor === S.projectId + theme() && main.querySelector("#fc-flowlist")) return;
  const links = (Array.isArray(f.links) ? f.links : []).filter((l) => safeUrl(l.url)).map((l) => '<a class="fc-btn" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label || "Open") + "</a>").join("");
  main.innerHTML = (f.hint ? '<p class="fc-hint">' + esc(f.hint) + "</p>" : "") + (links ? '<div class="fc-row" style="margin-bottom:16px">' + links + "</div>" : "") +
    '<div id="fc-flowlist">' + items.map((it, k) => '<article class="fc-flow"><div class="fh"><span class="num">' + pad(k + 1) + "</span><h3>" + esc(it.title) + "</h3>" +
      '<button class="fc-linkbtn" data-act="suggest" data-target="Flow: ' + esc(it.title) + '">Suggest change</button></div>' + (it.text ? "<p>" + esc(it.text) + "</p>" : "") +
      '<div class="fc-diagram" data-n="' + k + '"><div class="fallback">Drawing the diagram…</div></div></article>').join("") + "</div>";
  S.flowsFor = S.projectId + theme();
  const project = S.projectId;
  loadMermaid().then(async (mermaid) => {
    const css = getComputedStyle($("root")), v = (k) => css.getPropertyValue(k).trim();
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base", fontFamily: css.getPropertyValue("--ui"),
      flowchart: { curve: "basis", padding: 12, htmlLabels: true },
      themeVariables: { background: v("--bg"), primaryColor: v("--panel2"), primaryTextColor: v("--text"), primaryBorderColor: v("--line2"),
        lineColor: v("--muted"), secondaryColor: v("--panel2"), tertiaryColor: v("--panel"), fontSize: "14px", edgeLabelBackground: v("--bg") } });
    const defs = typeof f.classDefs === "string" ? "\n" + f.classDefs.split(/\n/).map((l) => " " + l.trim()).join("\n") : "";
    for (let k = 0; k < items.length; k++) {
      if (!mounted || S.projectId !== project || S.view !== "flows") return;
      const box = main.querySelector('.fc-diagram[data-n="' + k + '"]'); if (!box) return;
      const src = String(items[k].mermaid || "");
      try { const out = await mermaid.render("fc-mm-" + k + "-" + Date.now(), src.replace(/^(\s*(?:flowchart|graph) \w+)/, "$1" + defs)); box.innerHTML = out.svg; }
      catch (e) { box.innerHTML = '<div class="fallback">' + esc(src) + "</div>"; }
    }
  }).catch((e) => main.querySelectorAll(".fc-diagram").forEach((box, k) => { box.innerHTML = '<div class="fallback">' + esc(e.message + "\n\n" + (items[k].mermaid || "")) + "</div>"; }));
}

/* ---------- catalog ---------- */
function renderCatalog(main, t) {
  const items = Array.isArray(t.items) ? t.items : [], statuses = Array.isArray(t.statuses) ? t.statuses : [];
  const groups = Array.isArray(t.groups) ? t.groups : [], facet = t.facet || null;
  const k = { title: t.titleKey || "name", alias: t.aliasKey || "", group: t.groupKey || "group", status: t.statusKey || "status", note: t.noteKey || "" };
  const fs = S.filters[t.id] || (S.filters[t.id] = { facet: "all", status: "all" });
  const q = (S.query[t.id] || "").toLowerCase();
  const fields = Array.isArray(t.fields) ? t.fields : [], keys = Array.isArray(t.keys) ? t.keys : [];
  const statusOf = (key) => statuses.find((s) => s.k === key);
  const matches = (it) => {
    if (facet && fs.facet !== "all" && !(it[facet.key] === fs.facet || (facet.both && it[facet.key] === facet.both))) return false;
    if (fs.status !== "all" && it[k.status] !== fs.status) return false;
    if (!q) return true;
    const hay = Object.values(it).join(" ").toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  };
  const shown = items.filter(matches);
  const chip = (key, val, label, color) => '<button class="fc-chip ' + (fs[key] === val ? "on" : "") + '" data-act="filt" data-tab="' + esc(t.id) + '" data-key="' + key + '" data-k="' + esc(val) + '">' + (color ? '<i style="background:' + color + '"></i>' : "") + esc(label) + "</button>";
  const facetChips = facet ? chip("facet", "all", facet.all || "All") + (facet.values || []).map((v) => chip("facet", v.k, v.label || v.k, safeColor(v.color))).join("") : "";
  const statusChips = statuses.length ? chip("status", "all", "Any status") + statuses.map((s) => chip("status", s.k, s.label, safeColor(s.color))).join("") : "";
  const summary = statuses.length ? '<div class="fc-summary"><div class="fc-stat" style="--c:var(--accent)"><span class="fc-label">Shown of ' + items.length + "</span><b>" + pad(shown.length) + "</b></div>" +
    statuses.map((s) => '<div class="fc-stat" style="--c:' + (safeColor(s.color) || "var(--muted)") + '"><span class="fc-label">' + esc(s.label) + "</span><b>" + pad(shown.filter((it) => it[k.status] === s.k).length) + "</b></div>").join("") + "</div>" : "";
  const card = (it) => {
    const st = statusOf(it[k.status]);
    const fv = facet && it[facet.key] ? (facet.values || []).find((v) => v.k === it[facet.key]) : null;
    const keyRow = keys.filter((x) => it[x.key]).map((x) => "<span>" + esc(x.label) + " <kbd>" + esc(it[x.key]) + "</kbd></span>").join("");
    const name = it[k.title] || "";
    return '<article class="fc-card"><div class="ch"><h4>' + esc(name) + (k.alias && it[k.alias] ? "<small>" + esc(t.aliasLabel ? t.aliasLabel + ": " : "") + esc(it[k.alias]) + "</small>" : "") + "</h4>" +
      '<div class="fc-tags">' + (facet && it[facet.key] ? '<span class="fc-tag" style="color:' + ((fv && safeColor(fv.color)) || "var(--text)") + '">' + esc(it[facet.key]) + "</span>" : "") +
      (st ? '<span class="fc-tag st" style="color:' + (safeColor(st.color) || "var(--muted)") + '">' + esc(st.label) + "</span>" : "") + "</div></div>" +
      (keyRow ? '<div class="fc-keys">' + keyRow + "</div>" : "") +
      (fields.some((f) => it[f.key]) ? "<dl>" + fields.filter((f) => it[f.key]).map((f) => "<dt>" + esc(f.label) + "</dt><dd>" + esc(it[f.key]) + "</dd>").join("") + "</dl>" : "") +
      (k.note && it[k.note] ? '<div class="fc-note">' + esc(it[k.note]) + "</div>" : "") +
      '<div class="fc-foot"><button class="fc-linkbtn" data-act="suggest" data-target="' + esc((t.itemLabel || t.label) + ": " + name) + '">Suggest change</button></div></article>';
  };
  let jump = "", body = "";
  const grouped = groups.length ? groups : [{ k: "__all", label: "" }];
  grouped.forEach((g) => {
    const list = g.k === "__all" ? shown : shown.filter((it) => it[k.group] === g.k);
    if (!list.length) return;
    if (g.k !== "__all") jump += '<a href="#' + esc(t.id) + '" data-act="jump" data-k="' + esc(cls(g.k)) + '">' + esc(g.label) + " · " + list.length + "</a>";
    body += '<section class="fc-group" id="fc-g-' + esc(cls(g.k)) + '">' + (g.label ? '<h2 class="fc-sec">' + esc(g.label) + "</h2>" : "") + (g.hint ? '<p class="gi">' + esc(g.hint) + "</p>" : "") + '<div class="fc-cards">' + list.map(card).join("") + "</div></section>";
  });
  const keepFocus = document.activeElement && document.activeElement.id === "fc-q-" + t.id;
  main.innerHTML = (t.hint ? '<p class="fc-hint">' + esc(t.hint) + "</p>" : "") +
    '<div class="fc-tcontrols"><input type="search" id="fc-q-' + esc(t.id) + '" data-tab="' + esc(t.id) + '" placeholder="' + esc(t.search || "Search") + '" value="' + esc(S.query[t.id] || "") + '" aria-label="Search"><div class="fc-chips">' + facetChips + "</div></div>" +
    (statusChips ? '<div class="fc-chips mb">' + statusChips + "</div>" : "") + summary +
    (jump ? '<nav class="fc-jump" aria-label="Jump to group">' + jump + "</nav>" : "") + (body || '<p class="fc-empty">Nothing matches. Clear the search or pick another filter.</p>');
  if (keepFocus) { const el = $("q-" + t.id); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

/* ---------- glossary ---------- */
function renderGlossary(main, t) {
  const d = t.decisions, terms = Array.isArray(t.terms) ? t.terms : [], kinds = Array.isArray(t.kinds) ? t.kinds : [];
  const kindColor = (kind) => { const m = kinds.find((x) => String(kind || "").indexOf(x.match) === 0); return (m && safeColor(m.color)) || "var(--muted)"; };
  main.innerHTML = (t.hint ? '<p class="fc-hint">' + esc(t.hint) + "</p>" : "") +
    (d && Array.isArray(d.items) && d.items.length ? '<div class="fc-decisions"><h3>' + esc(d.title || "Decisions") + "</h3><ul>" + d.items.map((x) => "<li>" + bold(x) + "</li>").join("") + "</ul></div>" : "") +
    '<div class="fc-gl">' + terms.map((x) => '<div class="fc-term"><h4>' + esc(x.name) + '</h4><div class="use" style="color:' + kindColor(x.kind) + '">' + esc(x.kind) + "</div><p>" + esc(x.text) + "</p>" +
      '<div class="fc-foot"><button class="fc-linkbtn" data-act="suggest" data-target="Term: ' + esc(x.name) + '">Suggest change</button></div></div>').join("") + "</div>";
}

/* ---------- changes ---------- */
function renderChanges(main, banner) {
  const all = changes(), open = all.filter((i) => !isDone(i)), done = all.filter(isDone).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 20);
  main.innerHTML = banner + '<div class="fc-panel"><div class="fc-wh"><h3>Waiting for the agent</h3><span class="count">' + pad(open.length) + "</span></div>" +
    '<p class="fc-hint">' + (isLocalBoard() ? "Local board mode: write notes in memory/backlog.md. Link Linear to send change cards." : "Each suggested change is a Linear card labeled Change in this project. The agent picks them up at the start of the next session.") + '</p>' +
    (open.length ? open.map((i) => pillHtml(i, i.status)).join("") : '<div class="fc-empty">Nothing waiting. Use "Suggest change" on any flow, tool or term, or add a note below.</div>') +
    '<label class="f fc-label" for="fc-noteText">Add a note for the agent</label><textarea id="fc-noteText" placeholder="e.g. Rename Draft to Sketch everywhere."></textarea>' +
    '<div class="fc-row" style="margin-top:10px;justify-content:flex-end"><button class="fc-btn go" data-act="add-note">Send to Linear</button></div></div>' +
    '<div class="fc-panel"><div class="fc-wh"><h3>Done</h3><span class="count">' + pad(done.length) + "</span></div>" + (done.length ? done.map((i) => pillHtml(i, "Done " + ago(i.updatedAt))).join("") : '<div class="fc-empty">Nothing done yet.</div>') + "</div>";
}
/* ---------- security & artifacts (Console rooms, every project) ---------- */
function projectName() {
  const p = S.projects.find((x) => x.id === S.projectId);
  // "Project" is the starter file's placeholder title, not a name.
  const t = C().title && C().title !== "Project" ? C().title : "";
  return t || (p && p.name) || "this project";
}
const SEC_LABEL = { none: "No threat", high: "High threat", consider: "Consideration", safe: "Safe" };
const SEC_SUBS = [["library", "Threat library"], ["audits", "Audits"], ["runs", "Runs"], ["findings", "Findings"]];
async function loadSecurity() {
  const id = S.projectId;
  if (!id || S.secLoading === id) return;
  S.secLoading = id;
  let sec;
  try { sec = await api("/api/console/security?project=" + encodeURIComponent(id)); }
  catch (e) { sec = { library: { syncedAt: null, entries: [] }, ratings: {}, canRate: false, error: e.message }; }
  if (S.secLoading === id) S.secLoading = "";
  if (S.projectId !== id) return;
  S.sec = { ...sec, project: id };
  if (S.view === "security") render();
}
const secStatus = (id) => (S.sec && S.sec.ratings[id] && S.sec.ratings[id].status) || "none";
const secDot = (k) => '<i class="fc-sdot ' + esc(k) + '" role="img" aria-label="' + esc(SEC_LABEL[k] || k) + '" title="' + esc(SEC_LABEL[k] || k) + '"></i>';
function shortDate(t) {
  const d = new Date(t); if (!t || isNaN(d)) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
// Where a library entry comes from. The list opens on one group so it stays short;
// All shows everything.
const SEC_CATS = [["web", "Web apps"], ["ai", "AI apps"], ["kev", "Exploited now"], ["other", "Other"], ["all", "All"]];
function secCat(e) {
  const s = String(e.source || "");
  if (/LLM/i.test(s)) return "ai";
  if (/OWASP/i.test(s)) return "web";
  if (/CISA|KEV/i.test(s) || /^CVE-/i.test(e.name || "")) return "kev";
  return "other";
}
const SEC_PAGE = 30;
function secViewMode() {
  if (!S.secView) { try { S.secView = localStorage.getItem("forge-console-sec-view") || "list"; } catch (e) { S.secView = "list"; } }
  return S.secView === "cards" ? "cards" : "list";
}
// The small "Site sharing" button at the top of the Security tab. It opens a window
// with the setting, so it no longer sits at the bottom of the page.
function hrButton() {
  if (S.hosted) return "";
  if (!S.hr) { loadHostedRatings(); return ""; }
  if (S.hr.unavailable) return "";
  const H = S.hr, c = !H.enabled ? "off" : H.error ? "bad" : H.sentAt ? "ok" : "warn";
  const l = !H.enabled ? "Off" : H.error ? "Needs a look" : H.sentAt ? "On" : "On, not sent yet";
  return '<button class="fc-btn small ghost fc-hrbtn" data-act="hr-open" title="Show my security ratings on my hosted Console"><i class="fc-led ' + c + '"></i>Site sharing · ' + esc(l) + "</button>";
}
function renderSecurity(main, banner) {
  const X = S.sec && S.sec.project === S.projectId ? S.sec : null;
  if (!X) loadSecurity();
  const sub = S.secSub || "library";
  const subs = '<div class="fc-stop"><div class="fc-chips" role="tablist" aria-label="Security sections">' + SEC_SUBS.map(([k, l]) =>
    '<button class="fc-chip' + (sub === k ? " on" : "") + '" role="tab" aria-selected="' + (sub === k) + '" data-act="sec-sub" data-k="' + k + '">' + esc(l) + "</button>").join("") + "</div>" + hrButton() + "</div>";
  const err = X && X.error ? '<div class="fc-banner bad">' + esc(X.error) + "</div>" : "";
  if (!X) { main.innerHTML = banner + subs + '<p class="fc-empty fc-loading">Loading security…</p>'; return; }
  if (sub !== "library") {
    const soon = { audits: "No audits yet. Audits run once the security agents are set up for " + projectName() + ".",
      runs: "No runs yet. Each security agent run shows here, with a way to run it again.",
      findings: "No findings yet. Findings stay on the computer that runs Forge, in .forge/security/, never in git." }[sub];
    main.innerHTML = banner + subs + err + '<div class="fc-panel"><div class="fc-empty">' + esc(soon) + "</div></div>";
    return;
  }
  const entries = X.library.entries || [];
  const count = (k) => entries.filter((e) => secStatus(e.id) === k).length;
  const want = S.secStatus || "";
  // The totals double as filters: press High threat to see only those.
  const stat = (label, value, c, k) => k === undefined
    ? '<div class="fc-stat' + (c ? " " + c : "") + '"><span class="fc-label">' + esc(label) + "</span><b>" + esc(value) + "</b></div>"
    : '<button class="fc-stat fc-stat-btn' + (c ? " " + c : "") + (want === k ? " on" : "") + '" data-act="sec-status" data-k="' + k + '" aria-pressed="' + (want === k) + '" title="' + (k ? "Show only " + esc(label) : "Show every rating") + '"><span class="fc-label">' + esc(label) + "</span><b>" + esc(value) + "</b></button>";
  const stats = '<div class="fc-telemetry">' + stat("Tracked", pad(entries.length), "", "") + stat("High threat", pad(count("high")), "sec-high", "high") +
    stat("Consider", pad(count("consider")), "sec-consider", "consider") + stat("Safe", pad(count("safe")), "sec-safe", "safe") + stat("Library synced", X.library.syncedAt ? ago(X.library.syncedAt) : "Never") + "</div>";
  const foot = '<p class="fc-sec-foot">The library holds the OWASP Top 10, the OWASP Top 10 for LLM apps and recent CISA Known Exploited Vulnerabilities. It syncs when the Console starts and again every 7 days, or when you press Sync library. New entries arrive unrated for your review. A rating turns green only when a passing audit backs it.</p>';
  const synced = X.hosted && X.syncedAt ? '<p class="fc-hint">Ratings from your computer, synced ' + esc(ago(X.syncedAt)) + ". Read-only here; change them in the Console on your computer.</p>" : "";
  const syncing = S.secSyncing || X.syncing;
  const last = X.lastSync && X.lastSync.errors && X.lastSync.errors.length ? '<span class="fc-smsg">' + X.lastSync.errors.map(esc).join(" ") + "</span>" : "";
  const sync = X.canSync ? '<div class="fc-row fc-ssync"><button class="fc-btn" data-act="sec-sync"' + (syncing ? " disabled" : "") + ">" + (syncing ? "Syncing…" : "Sync library") + "</button>" +
    '<span class="fc-sseen">' + (X.library.syncedAt ? "Last synced " + esc(ago(X.library.syncedAt)) : "Not synced yet") + "</span>" + last + "</div>" : "";
  if (!entries.length) {
    main.innerHTML = banner + subs + err + synced + stats + sync + '<div class="fc-panel"><div class="fc-wh"><h3>Threat library</h3><span class="count">00</span></div>' +
      '<div class="fc-empty">' + (X.hosted
        ? "Your ratings stay on the computer that runs Forge. To see them here, turn on Site sharing at the top of the Security tab on that computer."
        : syncing ? "Syncing the threat library…" : "The threat library is empty on this computer. Press Sync library to fill it. Nothing is rated for " + esc(projectName()) + " yet.") + "</div></div>" + foot;
    return;
  }
  const inCat = (c) => entries.filter((e) => c === "all" || secCat(e) === c);
  const cats = SEC_CATS.filter(([k]) => k === "all" || inCat(k).length);
  if (!S.secCat || !cats.some(([k]) => k === S.secCat)) S.secCat = (cats[0] || ["all"])[0];
  const cat = S.secCat, q = (S.query.security || "").toLowerCase();
  // A search looks through everything, not just the group that's open.
  const shown = entries.filter((e) => (q || cat === "all" || secCat(e) === cat) && (!want || secStatus(e.id) === want) &&
    (!q || q.split(/\s+/).every((w) => [e.name, e.type, e.source, e.short, e.long].concat(e.vectors).join(" ").toLowerCase().includes(w))));
  const chips = cats.map(([k, l]) => '<button class="fc-chip' + (cat === k && !q ? " on" : "") + '" data-act="sec-cat" data-k="' + k + '">' + esc(l) + ' <span class="n">' + inCat(k).length + "</span></button>").join("");
  const mode = secViewMode();
  const toggle = '<div class="fc-seg" role="group" aria-label="Show as">' + [["list", "List"], ["cards", "Cards"]].map(([k, l]) =>
    '<button class="fc-segb' + (mode === k ? " on" : "") + '" data-act="sec-view" data-k="' + k + '" aria-pressed="' + (mode === k) + '">' + (k === "list" ? "&#9776; " : "&#9638; ") + l + "</button>").join("") + "</div>";
  const keepFocus = document.activeElement && document.activeElement.id === "fc-q-security";
  const controls = '<div class="fc-tcontrols"><input type="search" id="fc-q-security" data-tab="security" placeholder="Search threats, vectors, audits…" value="' + esc(S.query.security || "") + '" aria-label="Search threats, vectors and audits"><div class="fc-chips">' + chips + "</div>" + toggle + "</div>";
  if (!shown.some((e) => e.id === S.secSel)) S.secSel = (shown[0] || entries[0]).id;
  const more = !S.secMore && shown.length > SEC_PAGE;
  const page = more ? shown.slice(0, SEC_PAGE) : shown;
  const rows = mode === "cards"
    ? '<div class="fc-scards">' + page.map((e) => '<button class="fc-scard' + (e.id === S.secSel ? " on" : "") + '" data-act="sec-pick" data-id="' + esc(e.id) + '"' + (e.id === S.secSel ? ' aria-current="true"' : "") + ">" +
        '<span class="h">' + secDot(secStatus(e.id)) + '<span class="fc-tag ty">' + esc(e.type) + "</span>" + (secNew(e) ? '<span class="fc-tag new">New</span>' : "") + "</span>" +
        "<b>" + esc(e.name) + "</b>" + (e.short ? "<small>" + esc(e.short) + "</small>" : "") + '<span class="src">' + esc(e.source) + "</span></button>").join("") + "</div>"
    : page.map((e) => '<button class="fc-threat' + (e.id === S.secSel ? " on" : "") + '" data-act="sec-pick" data-id="' + esc(e.id) + '"' + (e.id === S.secSel ? ' aria-current="true"' : "") + ">" +
        '<span class="m"><span class="n">' + esc(e.name) + '<span class="fc-tag ty">' + esc(e.type) + "</span>" + (secNew(e) ? '<span class="fc-tag new">New</span>' : "") + "</span>" + (e.short ? "<small>" + esc(e.short) + "</small>" : "") + "</span>" +
        '<span class="src">' + esc(e.source) + "</span>" + secDot(secStatus(e.id)) + "</button>").join("");
  const moreBtn = more ? '<div class="fc-smore"><button class="fc-btn small" data-act="sec-more">Show all ' + shown.length + "</button></div>" : "";
  const d = entries.find((e) => e.id === S.secSel), r = (X.ratings[d.id]) || null, cur = secStatus(d.id);
  const done = new Set((r && r.roadmapDone) || []);
  const radios = ["none", "high", "consider", "safe"].map((k) => '<button class="fc-srate' + (cur === k ? " on" : "") + '" data-act="sec-rate" data-k="' + k + '"' +
    (cur === k ? ' aria-pressed="true"' : ' aria-pressed="false"') + (X.canRate ? "" : " disabled") + ">" + secDot(k) + esc(SEC_LABEL[k]) + "</button>").join("");
  const msg = S.secMsg && S.secMsg.id === d.id ? '<p class="fc-smsg" role="alert">' + esc(S.secMsg.text) + "</p>" : "";
  const note = r && r.note ? '<p class="fc-smsg">' + esc(r.note) + "</p>" : "";
  const seen = r && r.audit && cur === "safe" ? "Audit passed" + (r.audit.ranAt ? " · " + shortDate(r.audit.ranAt) : "") :
    r && r.reviewedAt ? "Reviewed by " + (r.reviewedBy || "someone") + " · " + shortDate(r.reviewedAt) : "Not reviewed yet";
  const detail = '<aside class="fc-panel fc-sdetail" aria-label="' + esc(d.name) + '">' +
    '<div class="fc-label acc">' + esc(d.type) + (d.source ? " · " + esc(d.source) : "") + "</div><h2>" + esc(d.name) + "</h2>" + (d.long || d.short ? "<p>" + esc(d.long || d.short) + "</p>" : "") +
    '<div class="fc-label">What this means for ' + esc(projectName()) + '</div><div class="fc-srates">' + radios + "</div>" + msg + note +
    (X.canRate ? "" : '<p class="fc-smsg dim">' + (X.hosted ? "Read-only on the website. " : "") + "Ratings can only be changed in the Console on the computer that runs Forge.</p>") +
    (d.vectors.length ? '<div class="fc-label">Threat vectors</div><ul class="fc-slist">' + d.vectors.map((v) => "<li>" + esc(v) + "</li>").join("") + "</ul>" : "") +
    (d.roadmap.length ? '<div class="fc-label">Success roadmap</div><ul class="fc-slist road">' + d.roadmap.map((it) => '<li><button class="fc-scheck' + (done.has(it.id) ? " on" : "") + '" role="checkbox" aria-checked="' + done.has(it.id) + '" data-act="sec-road" data-k="' + esc(it.id) + '"' + (X.canRate ? "" : " disabled") + ">" +
      '<span class="bx" aria-hidden="true">' + (done.has(it.id) ? "[x]" : "[ ]") + "</span>" + esc(it.text) + "</button></li>").join("") + "</ul>" : "") +
    '<div class="fc-row"><button class="fc-btn" disabled title="Audits run once the security agents are set up.">Run audit</button><span class="fc-sseen">' + esc(seen) + "</span></div></aside>";
  const empty = '<p class="fc-empty">Nothing matches. ' + (want ? '<button class="fc-linkbtn" data-act="sec-status" data-k="">Show every rating</button>' : "Clear the search or pick another group.") + "</p>";
  main.innerHTML = banner + subs + err + synced + stats + sync + controls +
    '<div class="fc-sgrid"><section class="fc-panel fc-slist-wrap' + (mode === "cards" ? " cards" : "") + '" aria-label="Threat library">' + (shown.length ? rows + moreBtn : empty) + "</section>" + detail + "</div>" + foot;
  if (keepFocus) { const el = $("q-security"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}
// Unrated and added in the last 14 days.
const secNew = (e) => secStatus(e.id) === "none" && e.addedAt && Date.now() - Date.parse(e.addedAt) < 14 * 86400000;
async function secSync() {
  if (S.secSyncing) return;
  S.secSyncing = true; render();
  try {
    const r = await api("/api/console/security/sync", {});
    toast("Library synced: " + r.total + " entries, " + r.added + " new" + (r.errors && r.errors.length ? ". " + r.errors[0] : ""));
  } catch (e) { toast("Sync failed: " + e.message); }
  S.secSyncing = false; S.sec = null; render();
}
async function secPost(path, body) {
  S.secMsg = null;
  try {
    const { rating } = await api(path, { project: S.projectId, id: S.secSel, ...body });
    S.sec.ratings[S.secSel] = rating;
  } catch (e) { S.secMsg = { id: S.secSel, text: e.message }; }
  render();
}
/* "Show my security ratings on my hosted Console": off unless the user turns it on. */
async function loadHostedRatings() {
  if (S.hosted || S.hrLoading) return;
  S.hrLoading = true;
  try { S.hr = await api("/api/console/hosted-ratings"); } catch { S.hr = { unavailable: true }; }
  S.hrLoading = false;
  if (S.view === "security") render();
}
// The Site sharing window. It says plainly whether sending works.
/* ---------- Project settings: each connection for this project, with a light and a fix ---------- */
const PROJ_ROWS = [["folder", "Folder on this computer"], ["github", "GitHub"], ["linear", "Linear board"], ["ai", "AI agents"], ["artifacts", "Artifacts"], ["flows", "Flows"], ["security", "Security sharing"]];
async function projOpen(fresh) {
  if (S.hosted || !S.projectId || isGuide()) { toast(S.hosted ? "Project settings live in the Console on your computer." : "Pick a project first."); return; }
  S.projSheet = S.projectId;
  if (!S.proj || S.proj.project !== S.projectId || fresh) projSheet(true);
  try {
    const r = await api("/api/console/project-status?project=" + encodeURIComponent(S.projectId) + (fresh ? "&fresh=1" : ""));
    S.proj = { ...r, project: S.projectId };
  } catch (e) { S.proj = { error: e.message, project: S.projectId }; }
  if (S.projSheet === S.projectId) projSheet(false);
}
function projRow(k, label) {
  const r = (S.proj && S.proj[k]) || { state: "off", text: "" };
  let acts = "";
  if (k === "github" && r.url) acts += '<a class="fc-btn small ghost" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open on GitHub</a>';
  if (k === "github" && r.state !== "ok") acts += '<button class="fc-btn small" data-fo="connections">Connections</button>';
  if (k === "linear") {
    if (r.needsKey) acts += '<button class="fc-btn small go" data-fo="connections">Add Linear key</button>';
    else {
      const opts = (r.choices || []).map((c) => '<option value="' + esc(c.url) + '" data-id="' + esc(c.id) + '"' + (c.url === r.url ? " selected" : "") + ">" + esc(c.name) + "</option>").join("");
      if (opts) acts += '<select id="fc-projlinear" aria-label="Linear project"><option value="">Pick a Linear project…</option>' + opts + '</select><button class="fc-btn small go" data-act="proj-link">Link</button>';
      if (r.state === "ok") acts += '<button class="fc-btn small ghost" data-act="proj-unlink">Turn off</button>';
      if (r.state === "off") acts += '<button class="fc-btn small" data-act="proj-auto">Turn on</button>';
      if (r.url) acts += '<a class="fc-btn small ghost" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open in Linear</a>';
    }
  }
  if (r.needsAi) acts += '<button class="fc-btn small go" data-act="ai-open">Connect your AI</button>';
  if ((k === "artifacts" || k === "flows") && r.canGet) acts += '<button class="fc-btn small go" data-act="art-get"' + (S.artSending ? " disabled" : "") + ">" + (S.artSending ? "Catching up…" : "Catch up with GitHub") + "</button>";
  if (k === "flows" && r.canSend) acts += '<button class="fc-btn small go" data-act="proj-send">Send to GitHub</button>';
  if (k === "artifacts" && r.canSend) acts += '<button class="fc-btn small go" data-act="proj-send"' + (S.artSending ? " disabled" : "") + ">" + (S.artSending ? "Sending…" : "Send to GitHub") + "</button>";
  if (k === "security") acts += '<button class="fc-btn small" data-act="proj-sec">' + (r.state === "off" ? "Set up" : "Open") + "</button>";
  return '<div class="fc-prow"><span class="fc-led ' + esc(r.state === "off" ? "off" : r.state) + '"></span><div class="fc-prow-t"><b>' + esc(label) + "</b><span>" + esc(r.text || "") + "</span>" +
    (k === "folder" && r.path ? '<code>' + esc(r.path) + "</code>" : "") + "</div>" + (acts ? '<div class="fc-prow-a">' + acts + "</div>" : "") + "</div>";
}
function projSheet(loading) {
  const P = S.proj && S.proj.project === S.projectId ? S.proj : null;
  const body = loading || !P ? '<p class="fc-empty fc-loading">Checking ' + esc(projectName()) + "…</p>"
    : P.error ? '<div class="fc-banner bad">' + esc(P.error) + "</div>"
    : '<div class="fc-prows">' + PROJ_ROWS.map(([k, l]) => projRow(k, l)).join("") + "</div>" +
      '<p class="fc-hint">Checked ' + esc(ago(P.checkedAt)) + ". Boards refresh by themselves every minute. Check again asks GitHub and Linear right now. <a href=\"#library\" data-act=\"lib-article\" data-v=\"how-artifacts-and-security-sync\">How syncing works</a></p>";
  openSheet("<h3>" + esc(projectName()) + " settings</h3>" + '<div class="sub">What this project is connected to, and whether each part is in step.</div>' + body +
    '<div class="actions"><span style="flex:1"></span><button class="fc-btn" data-act="close">Close</button><button class="fc-btn go" data-act="proj-check">Check again</button></div>');
  $("sheet").classList.add("wide");
}
/* ---------- Connect your AI: teach this project's agents, and prompts to paste ---------- */
async function aiOpen() {
  if (S.hosted || !S.projectId || isGuide()) { toast("Connect your AI from the Console on your computer."); return; }
  S.projSheet = "";
  openSheet('<h3>Connect your AI to ' + esc(projectName()) + '</h3><p class="fc-empty fc-loading">Loading…</p>');
  try { S.ai = await api("/api/console/agent-setup?project=" + encodeURIComponent(S.projectId)); } catch (e) { S.ai = { error: e.message }; }
  aiSheet();
}
function aiSheet() {
  const A = S.ai || {};
  if (A.error) { openSheet('<h3>Connect your AI</h3><div class="fc-banner bad">' + esc(A.error) + '</div><div class="actions"><button class="fc-btn" data-act="close">Close</button></div>'); return; }
  const st = A.state || {};
  const step1 = '<div class="fc-prow"><span class="fc-led ' + esc(st.state || "warn") + '"></span><div class="fc-prow-t"><b>1. Teach this project\'s agents</b><span>' + esc(st.text || "") +
    " Adds a short section to " + esc((st.files || ["AGENTS.md"]).join(" and ")) + ", which Claude Code, Cursor and Codex read every time. After that, mockups, docs and flows they make land here by themselves.</span></div>" +
    '<div class="fc-prow-a"><button class="fc-btn small go" data-act="ai-write">' + (st.state === "ok" ? "Update" : "Teach my agents") + "</button></div></div>";
  const prompts = (A.prompts || []).map((p, i) => '<div class="fc-prompt"><div class="fc-prompt-h"><b>' + (i + 2) + ". " + esc(p.title) + "</b><span>" + esc(p.where) + "</span></div>" +
    "<pre>" + esc(p.text) + '</pre><button class="fc-btn small" data-act="copy" data-msg="Copied. Paste it where it says." data-text="' + esc(p.text) + '">Copy</button></div>').join("");
  openSheet("<h3>Connect your AI to " + esc(projectName()) + "</h3>" +
    '<div class="sub">So new mockups, docs and flows show up in the Console without you telling anyone.</div>' +
    '<div class="fc-prows">' + step1 + "</div>" + prompts +
    '<p class="fc-hint">Work saved on this computer shows here right away and goes to GitHub by itself, so your website copy shows it too. <a href="#library" data-act="lib-article" data-v="how-artifacts-and-security-sync">How syncing works</a></p>' +
    '<div class="actions"><span style="flex:1"></span><button class="fc-btn" data-act="close">Close</button></div>');
  $("sheet").classList.add("wide");
}
async function projLink(body, msg) {
  try { await api("/api/console/project-link", { project: S.projectId, ...body }); toast(msg); }
  catch (e) { toast(e.message); return; }
  await loadBoard(true, true);
  await projOpen(false);
}
function hrSheet() {
  const H = S.hr || {};
  S.hrSheet = true;
  const ok = H.enabled && H.sentAt && !H.error;
  const state = !H.enabled ? '<p class="fc-hrstate">Off. Nothing leaves this computer.</p>'
    : H.error ? '<p class="fc-hrstate bad" role="alert"><b>Not working yet.</b> ' + esc(H.error) + "</p>"
    : ok ? '<p class="fc-hrstate ok"><b>Working.</b> Your site took the ratings ' + esc(ago(H.sentAt)) + ". Forge sends them again whenever a rating changes.</p>"
    : '<p class="fc-hrstate warn">On, but nothing has been sent yet. Press Send now.</p>';
  const site = H.url ? '<p class="fc-hint">Your site: ' + esc(H.url) + (ok ? ' · <a href="' + esc(H.url.replace(/\/+$/, "") + "/console#security") + '" target="_blank" rel="noopener">See them on your site</a> (log in first)' : "") + "</p>" : "";
  openSheet("<h3>Site sharing</h3>" +
    '<div class="sub">Show my security ratings on my hosted Console</div>' + state + site +
    '<p class="fc-hint">Off unless you turn it on. Ratings go only to your own site, over HTTPS, with a secret only your site knows, and show only after you log in there. <a href="#library" data-act="lib-article" data-v="hosted-security-ratings">What gets sent?</a></p>' +
    '<div class="actions">' + (H.enabled
      ? '<button class="fc-btn ghost" data-act="hr-delete">Delete from my site</button><button class="fc-btn" data-act="hr-off">Turn off</button><span style="flex:1"></span><button class="fc-btn" data-act="close">Close</button><button class="fc-btn go" data-act="hr-send">Send now</button>'
      : '<button class="fc-btn" data-act="close">Close</button><button class="fc-btn go" data-act="hr-setup">Set up</button>') + "</div>");
}
function hrSetupSheet() {
  S.hrSheet = false;
  openSheet("<h3>Show my security ratings on my hosted Console</h3>" +
    '<div class="desc">Forge will send each project\'s ratings and audit results to your own website over HTTPS, with a secret only your site knows. Your site keeps them in private storage and shows them only after you log in. Nothing goes to Forge or to any git repo. You can turn it off and delete the copy any time.</div>' +
    field("hrUrl", "Your site's address") + '<input type="url" id="fc-hrUrl" placeholder="https://example.com" value="' + esc((S.hr && S.hr.url) || "") + '">' +
    '<div class="actions"><button class="fc-btn" data-act="close">Cancel</button><button class="fc-btn go" data-act="hr-on">Turn on</button></div>');
}
function hrSecretSheet(secret) {
  S.hrSheet = false;
  openSheet("<h3>Give this secret to your site</h3>" +
    '<div class="sub">Shown once. Forge keeps its own copy on this computer.</div>' +
    '<div class="desc" style="font-family:var(--mono);user-select:all">' + esc(secret) + "</div>" +
    '<div class="desc">1. On your host (for Vercel: Project, Settings, Environment Variables), add FORGE_RATINGS_SECRET with this value, and connect a private Blob store.\n2. Redeploy the site.\n3. Come back and press Send now.</div>' +
    '<div class="actions"><button class="fc-btn" data-act="copy" data-msg="Copied. Paste it into your site settings." data-text="' + esc(secret) + '">Copy secret</button><button class="fc-btn go" data-act="close">Done</button></div>');
}
async function hrAction(action, extra) {
  let r = null;
  try { r = await api("/api/console/hosted-ratings", { action, ...extra }); S.hr = r; }
  catch (e) {
    toast(e.message);
    // Show the saved state, with the reason the send failed, rather than nothing.
    try { S.hr = await api("/api/console/hosted-ratings"); } catch (e2) { S.hr = null; }
  }
  if (S.view === "security") render();
  if (S.hrSheet && $("scrim").classList.contains("on")) hrSheet();
  return r;
}

async function loadArtifacts(force) {
  const id = S.projectId;
  if (!id || (S.artLoading === id && !force)) return;
  S.artLoading = id;
  let art;
  try { art = await api("/api/console/artifacts?project=" + encodeURIComponent(id)); }
  catch (e) { art = { items: [], errors: [e.message], categories: {} }; }
  if (S.artLoading === id) S.artLoading = "";
  if (S.projectId !== id) return;
  S.art = { ...art, project: id };
  if (S.view === "artifacts") render();
}

/* Artifacts: a grid of preview boxes, a large view, and a record page per item (#artifacts/<id>). */
const ART_FILTERS = [["all", "All"], ["mockup", "Mockups"], ["doc", "Docs"], ["whiteboard", "Whiteboards"], ["slides", "Slides"], ["report", "Reports"], ["page", "Pages"]];
const artExt = (p) => { const m = /\.([^./]+)$/.exec(String(p || "")); return m ? m[1].toLowerCase() : ""; };
const IMG_EXT = ["png", "jpg", "jpeg", "webp", "svg"], TEXT_EXT = ["md", "txt", "json"];
function artUrl(rel, download) {
  return "/api/console/artifacts/file?project=" + encodeURIComponent(S.projectId) + "&path=" + encodeURIComponent(rel) + (download ? "&download=1" : "");
}
function artDate(d) {
  const t = Date.parse(String(d || "") + "T12:00:00");
  return isNaN(t) ? String(d || "") : new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}
function artCat(e) { const c = (S.art && S.art.categories && S.art.categories[e.category]) || null; return ((c && c.label) || e.category).replace(/s$/, ""); }
// Text files are fetched once and kept, for excerpts and the record page.
function artText(e) {
  S.artText = S.artText || {};
  const key = S.projectId + "/" + e.file;
  if (key in S.artText) return S.artText[key];
  S.artText[key] = null;
  fetch(artUrl(e.file), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).catch(() => "").then((t) => {
    S.artText[key] = t || "";
    if (S.view === "artifacts") render();
  });
  return null;
}
function csvRows(text, n) {
  return String(text).split(/\r?\n/).filter(Boolean).slice(0, n).map((l) => l.split(",").slice(0, 6));
}
// What fills the top of a box (size "thumb"), the large view ("big") or the record page ("full").
function artView(e, size) {
  const x = artExt(e.file);
  if (!e.present && !e.preview) return '<div class="fc-art-ph"><b>' + esc(x.toUpperCase()) + "</b><span>" + (S.hosted ? (e.private ? "Private: only on your computer" : "Open it in the Console on your computer") : e.private ? "Private: not on this computer" : "File is missing") + "</span></div>";
  const big = size !== "thumb";
  if (IMG_EXT.includes(x) && e.present) return '<img src="' + esc(artUrl(e.file)) + '" alt="' + esc(e.title) + '" loading="lazy">';
  if (e.preview && !(big && e.present && ["pdf", "html", "md", "txt", "csv"].includes(x))) return '<img src="' + esc(artUrl(e.preview)) + '" alt="' + esc(e.title) + ' preview" loading="lazy">';
  if (x === "pdf") return '<iframe title="' + esc(e.title) + '" src="' + esc(artUrl(e.file)) + (big ? "" : "#page=1&toolbar=0&navpanes=0&view=FitH") + '" loading="lazy" tabindex="-1"></iframe>';
  if (x === "html") return '<iframe title="' + esc(e.title) + '" sandbox src="' + esc(artUrl(e.file)) + '" loading="lazy" tabindex="-1"></iframe>';
  if (TEXT_EXT.includes(x) || x === "csv") {
    const t = artText(e);
    if (t === null) return '<div class="fc-art-ph"><span>Loading…</span></div>';
    if (x === "csv") return '<table class="fc-art-sheet">' + csvRows(t, big ? 200 : 6).map((r, i) => "<tr>" + r.map((c) => (i ? "<td>" : "<th>") + esc(c) + (i ? "</td>" : "</th>")).join("") + "</tr>").join("") + "</table>";
    if (x === "md" && big) return '<div class="fc-article fc-art-doc">' + window.ForgeLibrary.md(t.replace(/^# /gm, "## ")) + "</div>";
    return '<div class="fc-art-text">' + esc(t.slice(0, big ? 20000 : 420)) + "</div>";
  }
  return '<div class="fc-art-ph"><b>' + esc(x.toUpperCase()) + "</b><span>No preview picture yet</span></div>";
}
// Every format the item lists: a download when that file is saved, Save as PDF where the
// browser can print it, otherwise a plain note that it hasn't been exported yet.
function artExports(e) {
  const files = [e.file, e.source_file].filter(Boolean);
  return (e.exports || []).map((f) => {
    const rel = files.find((p) => artExt(p) === f || (f === "jpg" && artExt(p) === "jpeg"));
    if (rel && e.present) return '<a class="fc-art-x" href="' + esc(artUrl(rel, true)) + '" download>' + esc(f.toUpperCase()) + "<small>Download</small></a>";
    if (f === "pdf" && e.present && (IMG_EXT.concat(TEXT_EXT, ["html", "csv"])).includes(artExt(e.file))) return '<button class="fc-art-x" data-act="art-print" data-id="' + esc(e.id) + '">PDF<small>Save as PDF</small></button>';
    return '<span class="fc-art-x off" title="Ask your agent to export it as ' + esc(f.toUpperCase()) + '">' + esc(f.toUpperCase()) + "<small>Not exported yet</small></span>";
  }).join("");
}
function artMenu(e) {
  return '<details class="fc-art-menu"><summary class="fc-btn small ghost">Export ▾</summary><div class="fc-art-pop">' + artExports(e) + "</div></details>";
}
function artManifest(e) {
  const keys = ["category", "default", "exports", "file", "source_file", "preview", "source", "project", "tags", "description", "private", "lfs", "added"];
  return '<dl class="fc-art-dl">' + keys.filter((k) => e[k] !== undefined).map((k) => "<dt>" + esc(k) + "</dt><dd>" + esc(Array.isArray(e[k]) ? "[" + e[k].join(", ") + "]" : String(e[k])) + "</dd>").join("") + "</dl>";
}
function artReaders() {
  const r = (S.art && S.art.readers) || [];
  return '<div class="fc-chips">' + (r.length ? r : ["Any agent that reads .forge/artifacts/"]).map((n) => '<span class="fc-tag ty">' + esc(n) + "</span>").join("") + "</div>";
}
/* Whether the library is on GitHub, which is all a website copy can read. */
function artGitBar() {
  const A = S.art || {};
  if (S.hosted || !A.canEdit) {
    if (!A.found) return "";
    return '<p class="fc-hint">This copy shows what is on GitHub. Newer files on your computer show here once the Console there sends them.</p>';
  }
  const g = A.github;
  if (!g || g.state === "none") return "";
  const cls = g.state === "sent" ? "ok" : g.state === "blocked" ? "bad" : "warn";
  // Once a library is on GitHub, keep it in step without a press: send new work, get what's only there.
  const key = S.projectId + "|" + g.state + "|" + (g.unsent || g.remoteOnly || 0);
  if (S.artAuto !== key && !S.artSending) {
    if (g.state === "behind") { S.artAuto = key; setTimeout(() => artGet(true), 0); }
    else if (g.state === "unsent" && g.onGitHub) { S.artAuto = key; setTimeout(() => artSend(true), 0); }
  }
  const btn = g.state === "unsent" ? '<button class="fc-btn go small" data-act="art-send"' + (S.artSending ? " disabled" : "") + ">" + (S.artSending ? "Sending…" : "Send to GitHub") + "</button>"
    : g.state === "behind" ? '<button class="fc-btn go small" data-act="art-get"' + (S.artSending ? " disabled" : "") + ">" + (S.artSending ? "Catching up…" : g.stuck ? "Try again" : "Catch up now") + "</button>" : "";
  return '<div class="fc-art-git ' + cls + '"><span class="fc-led ' + cls + '"></span><span>' + esc(S.artSending && g.state === "unsent" ? "Sending to GitHub…" : g.text) + "</span>" + btn + '<button class="fc-btn small ghost" data-act="ai-open">Connect your AI</button></div>';
}
function artDrop() {
  const A = S.art || {};
  if (S.hosted || !A.canEdit) return '<div class="fc-art-drop off"><div><b>Add files from the Console on your computer.</b><span>' + (A.found ? "This copy shows the library read-only." : "This copy reads the project's GitHub repo, and nothing from its .forge/artifacts/ is there yet. On your computer, open this project's Artifacts tab and press Send to GitHub.") + "</span></div></div>";
  const cats = Object.entries(A.categories || {});
  return '<div class="fc-art-drop" id="fc-artdrop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-5 5m5-5 5 5M4 16v4h16v-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' +
    '<div><b>' + (S.artBusy ? esc(S.artBusy) : "Drop files here") + "</b><span>PNG, PDF, Markdown, HTML, PPTX, XLSX and more. Saves to " + esc(projectName()) + "'s .forge/artifacts/.</span></div>" +
    '<label class="fc-art-cat">Save as <select id="fc-artcat"><option value="">Auto</option>' + cats.map(([k, c]) => '<option value="' + esc(k) + '">' + esc(c.label.replace(/s$/, "")) + "</option>").join("") + "</select></label>" +
    '<button class="fc-btn" data-act="art-choose">Choose files</button><input type="file" id="fc-artfile" multiple hidden></div>';
}
function artSide(e) {
  if (!e) return '<aside class="fc-panel fc-art-side"><div class="fc-art-k">Manifest entry</div><p class="fc-hint">Pick a box to see its manifest entry.</p></aside>';
  const edit = !S.hosted && S.art && S.art.canEdit;
  return '<aside class="fc-panel fc-art-side"><div class="fc-art-k">Manifest entry</div><h3 class="fc-art-h">' + esc(e.title) + "</h3>" + artManifest(e) +
    (e.warnings && e.warnings.length ? '<p class="fc-art-warn">' + e.warnings.map(esc).join("<br>") + "</p>" : "") +
    '<div class="fc-art-k">Read by</div>' + artReaders() +
    '<div class="fc-art-acts"><a class="fc-btn go" href="#artifacts/' + esc(e.id) + '">Open</a>' +
    (edit ? '<button class="fc-btn" data-act="art-private" data-id="' + esc(e.id) + '" data-v="' + (e.private ? "0" : "1") + '">' + (e.private ? "Make public" : "Mark private") + "</button>" : "") + "</div></aside>";
}
function artBox(e) {
  const also = (e.exports || []).filter((f) => f !== e.default);
  return '<article class="fc-art-box' + (S.artSel === e.id ? " on" : "") + '" data-act="art-pick" data-id="' + esc(e.id) + '" tabindex="0" aria-label="' + esc(e.title) + '">' +
    '<div class="fc-art-thumb">' + artView(e, "thumb") + "</div>" +
    '<div class="fc-art-meta"><div class="fc-art-t"><span>' + esc(e.title) + "</span>" + (e.private ? '<span class="fc-tag bad">Private</span>' : "") + "</div>" +
    '<small>' + esc(artCat(e)) + " · " + esc(e.source) + " · " + esc(artDate(e.added)) + "</small>" +
    '<div class="fc-art-foot"><span class="fc-art-fmt"><b>' + esc(String(e.default).toUpperCase()) + "</b>" + (also.length ? "also " + esc(also.join(", ").toUpperCase()) : "only format") + "</span>" + artMenu(e) + "</div></div></article>";
}
function artRecord(main, banner, e) {
  main.innerHTML = banner + '<div class="fc-art-record"><a class="fc-btn small ghost" href="#artifacts">← All artifacts</a>' +
    '<header><h2>' + esc(e.title) + (e.private ? ' <span class="fc-tag bad">Private</span>' : "") + '</h2><small>' + esc(artCat(e)) + " · " + esc(e.source) + " · added " + esc(artDate(e.added)) + "</small>" +
    (e.description ? "<p>" + esc(e.description) + "</p>" : "") + "</header>" +
    '<div class="fc-art-recgrid"><div class="fc-panel fc-art-full">' + artView(e, "full") + "</div>" +
    '<aside class="fc-panel fc-art-side"><div class="fc-art-k">Export</div><div class="fc-art-xs">' + artExports(e) + "</div>" +
    '<div class="fc-art-k">Read by</div>' + artReaders() + '<div class="fc-art-k">Manifest entry</div>' + artManifest(e) +
    (e.warnings && e.warnings.length ? '<p class="fc-art-warn">' + e.warnings.map(esc).join("<br>") + "</p>" : "") + "</aside></div></div>";
}
function artSheet(e) {
  openSheet('<div class="fc-art-big">' + artView(e, "big") + "</div><h3>" + esc(e.title) + '</h3><div class="sub">' + esc(artCat(e)) + " · " + esc(e.source) + " · " + esc(artDate(e.added)) + "</div>" +
    (e.description ? '<div class="desc">' + esc(e.description) + "</div>" : "") +
    '<div class="actions">' + artMenu(e) + '<span style="flex:1"></span><button class="fc-btn" data-act="close">Close</button><a class="fc-btn go" href="#artifacts/' + esc(e.id) + '" data-act="close">Open record</a></div>');
  $("sheet").classList.add("wide");
}
function renderArtifacts(main, banner) {
  const A = S.art && S.art.project === S.projectId ? S.art : null;
  if (!A) loadArtifacts();
  const items = (A && A.items) || [];
  if (A && S.artRecord) {
    const e = items.find((x) => x.id === S.artRecord);
    if (e) return artRecord(main, banner, e);
  }
  const errs = A && A.errors && A.errors.length ? '<div class="fc-banner bad">' + A.errors.map(esc).join("<br>") + "</div>" : "";
  const where = '<p class="fc-hint">Saved to ' + esc(projectName()) + "/.forge/artifacts/ · readable by " + esc(((A && A.readers) || []).join(", ") || "any agent in the project") + "</p>";
  if (!A) { main.innerHTML = banner + '<div class="fc-empty">Loading artifacts…</div>'; return; }
  if (!items.length) {
    main.innerHTML = banner + errs + '<div class="fc-panel fc-art-empty"><h3>No artifacts yet for ' + esc(projectName()) + "</h3><p>Mockups, docs, whiteboards, slides and reports live here, in the project's own repo, so every agent can read them. Drop a file below, or connect your AI so new work lands here by itself.</p>" +
      (S.hosted || !A.canEdit ? "" : '<div class="fc-row mb"><button class="fc-btn go" data-act="ai-open">Connect your AI</button></div>') +
      artGitBar() + artDrop() + (A.folder ? '<p class="fc-hint">Looked in ' + esc(A.folder) + (A.found ? "" : ", which has no manifest.json yet") + ".</p>" : "") + "</div>";
    return;
  }
  const cat = S.artCat || "all";
  const shown = items.filter((e) => cat === "all" || e.category === cat);
  const used = new Set(items.map((e) => e.category));
  const chips = ART_FILTERS.filter(([k]) => k === "all" || k !== "page" || used.has("page")).map(([k, l]) => {
    const n = k === "all" ? items.length : items.filter((e) => e.category === k).length;
    return '<button class="fc-chip' + (cat === k ? " on" : "") + '" data-act="art-cat" data-k="' + k + '">' + esc(l) + (k === "all" ? " " + pad(n) : n ? " " + n : "") + "</button>";
  }).join("");
  const sel = items.find((e) => e.id === S.artSel) || null;
  main.innerHTML = banner + errs + '<div class="fc-art-layout"><div class="fc-art-mainc">' + where + artGitBar() + artDrop() + '<div class="fc-chips mb">' + chips + "</div>" +
    (shown.length ? '<div class="fc-art-grid">' + shown.map(artBox).join("") + "</div>" : '<div class="fc-empty">Nothing in this group yet.</div>') +
    "</div>" + artSide(sel) + "</div>";
}
function fileB64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(new Error("Could not read " + file.name));
    r.readAsDataURL(file);
  });
}
async function artGet(quiet) {
  if (S.artSending || !S.projectId) return;
  S.artSending = true; if (S.view === "artifacts") render();
  try {
    const r = await api("/api/console/artifacts/get", { project: S.projectId });
    if (r.updated) toast("Caught up with GitHub");
    else if (!quiet) toast(r.upToDate ? "Already up to date with GitHub" : r.text || "Couldn't catch up");
  } catch (e) { toast(e.message); }
  S.artSending = false;
  await Promise.all([loadArtifacts(true), loadBoard(true, true)]);
}
async function artSend(quiet) {
  if (S.artSending || !S.projectId) return;
  S.artSending = true; if (S.view === "artifacts") render();
  try {
    const r = await api("/api/console/artifacts/send", { project: S.projectId });
    if (S.art) S.art.github = r.github;
    if (!quiet || (r.github && r.github.state !== "sent")) toast(r.github && r.github.state === "sent" ? "Sent to GitHub" : (r.github && r.github.text) || "Sent");
  } catch (e) { toast(e.message); }
  S.artSending = false;
  await loadArtifacts(true);
}
async function artUpload(files) {
  if (!files || !files.length) return;
  if (!S.projectId) { toast("Pick a project first. Files save to the open project."); return; }
  const category = ($("artcat") && $("artcat").value) || "";
  let saved = 0;
  for (const f of files) {
    if (f.size > 30 * 1024 * 1024) { toast(f.name + " is over 30 MB."); continue; }
    S.artBusy = "Saving " + f.name + "…"; render();
    try { await api("/api/console/artifacts/upload", { project: S.projectId, name: f.name, category, data: await fileB64(f) }); saved++; }
    catch (e) { toast(f.name + ": " + e.message); }
  }
  S.artBusy = "";
  // A library that was already on GitHub stays there: new drops go up by themselves.
  const wasSent = S.art && S.art.github && S.art.github.state === "sent";
  if (saved) toast("Saved " + saved + " file" + (saved > 1 ? "s" : "") + " to " + projectName() + (wasSent ? ". Sending to GitHub…" : ""));
  await loadArtifacts(true);
  if (saved && wasSent) artSend(true);
}
async function sendChange(target, summary) {
  if (isLocalBoard()) { toast("Local board is read-only. Link Linear to send changes."); return false; }
  try { const r = await api("/api/console/change", { project: S.projectId, target, summary }); toast("Sent as " + (r.id || "a Linear card")); loadBoard(true, true); return true; }
  catch (e) { toast("Not sent: " + e.message); return false; }
}

/* ---------- sheets ---------- */
function openSheet(html) { $("sheet").classList.remove("wide"); $("sheet").innerHTML = html; $("scrim").classList.add("on"); const f = $("sheet").querySelector("input,textarea,select"); if (f) f.focus(); }
function closeSheet() { const s = $("scrim"); if (s) s.classList.remove("on"); }
const opt = (value, label, cur) => '<option value="' + esc(value) + '"' + (value === cur ? " selected" : "") + ">" + esc(label) + "</option>";
const field = (id, label) => '<label class="f fc-label" for="fc-' + id + '">' + esc(label) + "</label>";

function issueSheet(i) {
  openSheet("<h3>" + esc(i.title) + '</h3><div class="sub">' + esc(i.id) + " · " + esc(i.milestone || "No milestone") + (i.labels.length ? " · " + esc(i.labels.join(", ")) : "") + "</div>" +
    field("sTitle", "Title") + '<input type="text" id="fc-sTitle" maxlength="250" value="' + esc(i.title) + '">' +
    '<div class="fc-row"><div style="flex:1;min-width:160px">' + field("sStatus", "Status") + '<select id="fc-sStatus">' + B().statuses.map((s) => opt(s.id, statusLabel(s.name), i.statusId)).join("") + "</select></div>" +
    '<div style="flex:1;min-width:160px">' + field("sMs", "Milestone") + '<select id="fc-sMs">' + opt("", "No milestone", i.milestoneId) + B().milestones.map((m) => opt(m.id, m.name, i.milestoneId)).join("") + "</select></div></div>" +
    (i.description ? '<div class="desc">' + esc(i.description) + "</div>" : "") +
    '<div class="actions">' + (safeUrl(i.url) ? '<a class="fc-btn" href="' + esc(i.url) + '" target="_blank" rel="noopener">Open in Linear</a>' : "") + '<span style="flex:1"></span>' +
    '<button class="fc-btn" data-act="close">Cancel</button><button class="fc-btn go" data-act="save-issue" data-id="' + esc(i.uuid) + '">Save</button></div>');
}
async function saveIssueSheet(uuid) {
  if (isLocalBoard()) { toast("Local board is read-only."); return closeSheet(); }
  const i = live().find((x) => x.uuid === uuid); if (!i) return closeSheet();
  const title = $("sTitle").value.trim(), stateId = $("sStatus").value, ms = $("sMs").value, input = { id: uuid };
  if (title && title !== i.title) input.title = title;
  if (stateId !== i.statusId) input.stateId = stateId;
  if (ms !== (i.milestoneId || "")) input.milestoneId = ms || null;
  closeSheet(); if (Object.keys(input).length === 1) return;
  try { await api("/api/console/issue", input); toast("Saved " + i.id); loadBoard(true, true); } catch (e) { toast("Not saved: " + e.message); }
}
function newSheet(stateId) {
  if (isLocalBoard()) { toast("Local board is read-only."); return; }
  const cur = S.phase !== "all" ? S.phase : currentPhase(), curMs = (B().milestones.find((m) => m.name === cur) || {}).id || "";
  const labels = B().labels.filter((l) => l.name !== "Change");
  const p = S.projects.find((x) => x.id === S.projectId);
  openSheet('<h3>New card</h3><div class="sub">Goes to the ' + esc(p ? p.name : "") + " project in Linear.</div>" +
    field("nTitle", "Title") + '<input type="text" id="fc-nTitle" maxlength="250" placeholder="What needs doing">' +
    '<div class="fc-row"><div style="flex:1;min-width:140px">' + field("nLabel", "Label") + '<select id="fc-nLabel">' + opt("", "None", "") + labels.map((l) => opt(l.id, l.name, (labels.find((x) => x.name === "Feature") || {}).id)).join("") + "</select></div>" +
    '<div style="flex:1;min-width:140px">' + field("nStatus", "Status") + '<select id="fc-nStatus">' + B().statuses.map((s) => opt(s.id, statusLabel(s.name), stateId)).join("") + "</select></div></div>" +
    field("nMs", "Milestone") + '<select id="fc-nMs">' + opt("", "No milestone", curMs) + B().milestones.map((m) => opt(m.id, m.name, curMs)).join("") + "</select>" +
    field("nDesc", "Details") + '<textarea id="fc-nDesc" placeholder="What should happen, and how you will know it is done."></textarea>' +
    '<div class="actions"><button class="fc-btn" data-act="close">Cancel</button><button class="fc-btn go" data-act="create">Create card</button></div>');
}
async function createCard() {
  const title = $("nTitle").value.trim(); if (!title) return $("nTitle").focus();
  const input = { project: S.projectId, title, stateId: $("nStatus").value };
  if ($("nLabel").value) input.labelIds = [$("nLabel").value];
  if ($("nMs").value) input.milestoneId = $("nMs").value;
  const d = $("nDesc").value.trim(); if (d) input.description = d;
  closeSheet();
  try { const r = await api("/api/console/issue", input); toast("Created " + (r.id || "card")); loadBoard(true, true); } catch (e) { toast("Not created: " + e.message); }
}
function suggestSheet(target) {
  openSheet('<h3>Suggest change</h3><div class="sub">' + esc(target) + "</div>" +
    field("cText", "What should change?") + '<textarea id="fc-cText" placeholder="e.g. Rename it, move it to another slice, reword the When line."></textarea>' +
    '<div class="actions"><button class="fc-btn" data-act="close">Cancel</button><button class="fc-btn go" data-act="save-suggest" data-target="' + esc(target) + '">Send to Linear</button></div>');
}

/* ---------- Projects / Welcome ---------- */
async function loadWelcome() {
  try { S.welcome = await api("/api/console/welcome"); } catch (e) { S.welcome = { error: e.message, folders: [] }; }
  if (mounted && S.view === "projects") render();
}
function claudeCmd(p) {
  return /\\/.test(p) ? 'cd "' + p + '"; claude' : "cd '" + p.replace(/'/g, "'\\''") + "' && claude";
}
function renderWelcome(main) {
  const own = S.projects.filter((p) => !p.guide);
  if (!S.welcome) { main.innerHTML = '<p class="fc-empty">Looking in your projects folder…</p>'; loadWelcome(); return; }
  const w = S.welcome;
  const mine = own.map((p) =>
    '<article class="fc-card"><div class="ch"><h4>' + esc(p.name) + '</h4><span class="fc-tag st" style="color:var(--accent)">In Forge</span></div>' +
    (p.path ? '<p class="fc-path">' + esc(p.path) + "</p>" : "") +
    '<div class="fc-foot" style="gap:8px;flex-wrap:wrap">' +
    '<button class="fc-btn small" data-act="pick" data-id="' + esc(p.id) + '">Open board</button>' +
    (w.local && p.path ? '<button class="fc-btn small" data-act="open-cursor" data-id="' + esc(p.id) + '">Open in Cursor</button>' +
      '<button class="fc-btn small" data-act="copy" data-text="' + esc(claudeCmd(p.path)) + '">Copy Claude Code command</button>' : "") +
    "</div></article>").join("");
  const add = (w.folders || []).map((f) =>
    '<article class="fc-card"><div class="ch"><h4>' + esc(f.name) + "</h4>" + (f.git ? '<span class="fc-tag">git</span>' : "") + "</div>" +
    '<p class="fc-path">' + esc(f.path) + "</p>" +
    '<div class="fc-foot"><button class="fc-btn small go" data-act="add-project" data-path="' + esc(f.path) + '"' + (S.adding ? " disabled" : "") + ">" +
    (S.adding === f.path ? "Adding…" : f.reconnect ? "Reconnect" : "Add to Forge") + "</button></div></article>").join("");
  main.innerHTML =
    '<div class="fc-panel fc-welcome"><h2>' + (own.length ? "Your projects" : "Welcome to Forge") + "</h2>" +
    "<p>" + (S.hosted
      ? "These are the projects in Forge. Adding folders and opening them in Cursor or Claude Code only work on the computer that runs Forge."
      : own.length
      ? "Open a project in Cursor or Claude Code, or add another folder from your projects folder."
      : "Pick a folder below and press <b>Add to Forge</b>. Forge sets up its team, memory and rules there. Then open it in Cursor or Claude Code and start working.") + "</p>" +
    (w.projectsPath ? '<p class="fc-path">Projects folder: ' + esc(w.projectsPath) + "</p>" : "") + "</div>" +
    (w.error ? '<div class="fc-banner bad">' + esc(w.error) + "</div>" : "") +
    (own.length ? '<h3 class="fc-sec">In Forge</h3><div class="fc-cards">' + mine + "</div>" : "") +
    '<h3 class="fc-sec">In your projects folder</h3>' +
    (!w.local ? '<p class="fc-empty">Adding projects only works on the computer that runs Forge.</p>'
      : !w.projectsPath ? '<p class="fc-empty">No projects folder set yet. Run <code>forge-first-run</code> to choose one.</p>'
      : add ? '<div class="fc-cards">' + add + "</div>" : '<p class="fc-empty">Every folder there is already in Forge. Make a new folder in ' + esc(w.projectsPath) + " and it shows up here.</p>");
}
async function addProject(dir) {
  S.adding = dir; render();
  try {
    const r = await api("/api/console/add", { path: dir });
    toast("Added to Forge");
    S.adding = ""; S.welcome = null;
    const { projects } = await api("/api/console/projects");
    S.projects = projects;
    $("project").innerHTML = projects.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>").join("");
    if (r.projectId) { location.hash = "#overview"; await selectProject(r.projectId); } else render();
  } catch (e) { S.adding = ""; toast(e.message); render(); }
}

/* ---------- Walkthrough, Add project, Connections (onboard.js) ---------- */
async function reloadProjects(selectId) {
  S.lib = null;
  const { projects } = await api("/api/console/projects");
  S.projects = projects;
  $("project").innerHTML = projects.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>").join("");
  if (selectId) { location.hash = "#overview"; await selectProject(selectId); } else render();
}
window.ForgeOnboardAPI = {
  state: () => api("/api/console/setup"),
  async addFolder(dir) { const r = await api("/api/console/add", { path: dir }); S.welcome = null; await reloadProjects(); return r; },
  async githubRepos() { return (await api("/api/console/github/repos")).repos; },
  async cloneRepo(repo) { const r = await api("/api/console/github/clone", { repo }); S.welcome = null; await reloadProjects(); return r; },
  githubLogin: () => api("/api/console/github/login", {}),
  setLinear: (on) => api("/api/console/linear", { enabled: !!on }),
  setTool: (name, on) => api("/api/console/tool", { name, on: !!on }),
  addKey: (name) => api("/api/console/key", { name }),
  snoozeKey: (name) => api("/api/console/key/snooze", { name }),
  updateStatus: (fresh) => api("/api/console/update" + (fresh ? "?fresh=1" : "")),
  applyUpdate: () => api("/api/console/update", {}),
  async openBoard(id) { location.hash = "#board"; if (id) await selectProject(id); },
  openInCursor: (id) => api("/api/console/open", { projectId: id }),
};

/* ---------- events (bound once, active only while mounted) ---------- */
window.addEventListener("hashchange", route);
document.addEventListener("click", async (e) => {
  if (!mounted) return;
  if (e.target === $("scrim")) return closeSheet();
  const t = e.target.closest && e.target.closest("[data-act]"); if (!t || !$("root").contains(t)) return;
  const a = t.dataset.act;
  if (a === "issue") { const i = live().find((x) => x.uuid === t.dataset.id); if (i) issueSheet(i); }
  else if (a === "save-issue") saveIssueSheet(t.dataset.id);
  else if (a === "new") newSheet(t.dataset.status);
  else if (a === "create") createCard();
  else if (a === "phase") { S.phase = t.dataset.k; render(); }
  else if (a === "filt") { const fs = S.filters[t.dataset.tab] || (S.filters[t.dataset.tab] = { facet: "all", status: "all" }); fs[t.dataset.key] = t.dataset.k; render(); }
  else if (a === "jump") { e.preventDefault(); const g = $("g-" + t.dataset.k); if (g) g.scrollIntoView({ behavior: "smooth", block: "start" }); }
  else if (a === "suggest") suggestSheet(t.dataset.target);
  else if (a === "save-suggest") { const v = $("cText").value.trim(); if (!v) return $("cText").focus(); t.disabled = true; if (await sendChange(t.dataset.target, v)) closeSheet(); else t.disabled = false; }
  else if (a === "add-note") { const v = $("noteText").value.trim(); if (!v) return $("noteText").focus(); t.disabled = true; if (await sendChange("", v)) $("noteText").value = ""; t.disabled = false; }
  else if (a === "close") { S.hrSheet = false; closeSheet(); }
  else if (a === "lib") { window.ForgeLibrary.state[t.dataset.k] = t.dataset.v; render(); }
  else if (a === "lib-try") { Object.assign(window.ForgeLibrary.state, { q: t.dataset.v, article: "" }); render(); }
  else if (a === "lib-article") { S.hrSheet = false; closeSheet(); window.ForgeLibrary.state.article = t.dataset.v; render(); }
  else if (a === "lib-view") { Object.assign(window.ForgeLibrary.state, { view: t.dataset.v, q: "", article: "" }); render(); }
  else if (a === "lib-gscope") { window.ForgeLibrary.state.gscope = t.dataset.v; render(); }
  else if (a === "lib-letter") { const g = document.getElementById("letter-" + t.dataset.v); if (g) g.scrollIntoView({ behavior: "smooth", block: "start" }); }
  else if (a === "lib-term") { Object.assign(window.ForgeLibrary.state, { view: "glossary", gscope: "all", q: "", article: "", term: t.dataset.v }); render(); }
  else if (a === "lib-back") { window.ForgeLibrary.state.article = ""; render(); }
  else if (a === "lib-open") { if (t.dataset.p !== S.projectId) await selectProject(t.dataset.p); location.hash = "#" + t.dataset.go; }
  else if (a === "add-project") { if (!S.adding) addProject(t.dataset.path); }
  else if (a === "pick") { location.hash = "#overview"; selectProject(t.dataset.id); }
  else if (a === "open-cursor") { try { await api("/api/console/open", { projectId: t.dataset.id }); toast("Opening in Cursor"); } catch (err) { toast(err.message); } }
  else if (a === "copy") { try { await navigator.clipboard.writeText(t.dataset.text); toast(t.dataset.msg || "Copied. Paste it in a terminal."); } catch (err) { toast(t.dataset.text); } }
  else if (a === "refresh") { toast(boardSource() === "local" ? "Refreshing local notes" : "Asking Linear"); loadBoard(false, true); }
  else if (a === "theme") setTheme(theme() === "dark" ? "light" : "dark");
  else if (a === "hr-setup") hrSetupSheet();
  else if (a === "hr-on") { const u = $("hrUrl").value.trim(); if (!u) return $("hrUrl").focus(); const r = await hrAction("on", { url: u }); if (r && r.secret) hrSecretSheet(r.secret); }
  else if (a === "hr-off") { await hrAction("off"); toast("Turned off. Nothing more will be sent."); }
  else if (a === "hr-send") { toast("Sending to your site"); const r = await hrAction("send"); if (r && !r.error) toast("Sent to your site"); }
  else if (a === "hr-delete") { if (confirm("Delete the ratings copy on your site and turn this off?")) { const r = await hrAction("delete"); if (r) toast("Deleted from your site and turned off"); } }
  else if (a === "art-cat") { S.artCat = t.dataset.k; render(); }
  else if (a === "art-pick") {
    if (e.target.closest("details, a, button")) return;
    S.artSel = t.dataset.id; render();
    const it = S.art && S.art.items.find((x) => x.id === t.dataset.id); if (it) artSheet(it);
  }
  else if (a === "art-send") artSend();
  else if (a === "art-choose") { const f = $("artfile"); if (f) f.click(); }
  else if (a === "art-print") { closeSheet(); location.hash = "#artifacts/" + encodeURIComponent(t.dataset.id); setTimeout(() => {
    document.documentElement.classList.add("fc-art-print");
    window.addEventListener("afterprint", () => document.documentElement.classList.remove("fc-art-print"), { once: true });
    window.print();
  }, 400); }
  else if (a === "art-private") {
    try { await api("/api/console/artifacts/private", { project: S.projectId, id: t.dataset.id, private: t.dataset.v === "1" }); toast(t.dataset.v === "1" ? "Marked private: kept out of git" : "Public again"); }
    catch (err) { toast(err.message); }
    loadArtifacts(true);
  }
  else if (a === "sec-sub") { S.secSub = t.dataset.k; render(); }
  else if (a === "sec-cat") { S.secCat = t.dataset.k; S.secMore = false; S.query.security = ""; render(); }
  else if (a === "sec-status") { S.secStatus = S.secStatus === t.dataset.k ? "" : t.dataset.k; S.secMore = false; render(); }
  else if (a === "sec-view") { S.secView = t.dataset.k; try { localStorage.setItem("forge-console-sec-view", S.secView); } catch (e) {} render(); }
  else if (a === "sec-more") { S.secMore = true; render(); }
  else if (a === "hr-open") { if (S.hr) hrSheet(); }
  else if (a === "proj-open") projOpen(false);
  else if (a === "ai-open") aiOpen();
  else if (a === "ai-write") { try { const r = await api("/api/console/agent-setup", { project: S.projectId }); S.ai = r; toast("Added to " + (r.written || []).join(" and ") + ". Sending it to GitHub so cloud agents see it too…"); aiSheet(); artSend(true); } catch (err) { toast(err.message); } }
  else if (a === "art-get") { await artGet(); if (S.projSheet) projOpen(false); }
  else if (a === "proj-check") projOpen(true);
  else if (a === "proj-link") { const sel = $("projlinear"); const o = sel && sel.selectedOptions[0]; if (!o || !o.value) { toast("Pick a Linear project first."); return; } projLink({ url: o.value, id: o.dataset.id, name: o.textContent }, "Linked to " + o.textContent + ". Loading its cards…"); }
  else if (a === "proj-unlink") projLink({ off: true }, "Linear turned off for this project.");
  else if (a === "proj-auto") projLink({}, "Linear turned on. Finding its project…");
  else if (a === "proj-send") { await artSend(); projOpen(false); }
  else if (a === "proj-sec") { S.projSheet = ""; closeSheet(); location.hash = "#security"; setTimeout(() => { if (S.hr) hrSheet(); }, 600); }
  else if (a === "sec-pick") { S.secSel = t.dataset.id; S.secMsg = null; render(); }
  else if (a === "sec-sync") secSync();
  else if (a === "sec-rate") { if (S.sec && S.sec.canRate) secPost("/api/console/security/rate", { status: t.dataset.k }); }
  else if (a === "sec-road") { if (S.sec && S.sec.canRate) secPost("/api/console/security/roadmap", { item: t.dataset.k, done: t.getAttribute("aria-checked") !== "true" }); }
});
document.addEventListener("keydown", (e) => {
  if (!mounted) return;
  if (e.key === "Escape") closeSheet();
  if (e.key === "Enter" && e.target && e.target.dataset && e.target.dataset.act === "art-pick") e.target.click();
  if (e.key === "Enter" && e.target && e.target.dataset && e.target.dataset.act === "lib-article") { e.target.click(); }
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    e.preventDefault(); window.ForgeLibrary.state.article = "";
    if (S.view !== "library") location.hash = "#library"; else render();
    setTimeout(() => { const q = $("libq"); if (q) q.focus(); }, 30);
  }
});
document.addEventListener("input", (e) => {
  const el = e.target;
  if (mounted && el && el.id === "fc-libq") { Object.assign(window.ForgeLibrary.state, { q: el.value, article: "" }); render(); return; }
  if (mounted && el && el.dataset && el.dataset.tab && el.type === "search") { S.query[el.dataset.tab] = el.value.trim(); render(); }
});
document.addEventListener("change", (e) => {
  if (!mounted || !e.target) return;
  if (e.target.id === "fc-project") selectProject(e.target.value);
  if (e.target.id === "fc-artfile") { artUpload([...e.target.files]); e.target.value = ""; }
});
// Drag files onto the Artifacts drop zone.
for (const type of ["dragover", "dragleave", "drop"]) {
  document.addEventListener(type, (e) => {
    if (!mounted || S.view !== "artifacts") return;
    const zone = e.target && e.target.closest && e.target.closest("#fc-artdrop");
    if (type === "dragover" && e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files")) e.preventDefault();
    if (zone) zone.classList.toggle("over", type === "dragover");
    if (type === "drop") { e.preventDefault(); if (zone && e.dataTransfer) artUpload([...e.dataTransfer.files]); }
  });
}

function mount() {
  if (mounted || !$("main")) return;
  mounted = true;
  S.board = null; S.loadedAt = 0; S.error = ""; S.flowsFor = "";
  paintThemeButton(); tick();
  clockTimer = setInterval(tick, 1000);
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible" && !S.dragging && !$("scrim").classList.contains("on")) loadBoard(true);
  }, 60000);
  route();
  loadProjects().catch((e) => { S.error = e.message; render(); });
}
function unmount() {
  mounted = false;
  clearInterval(clockTimer); clearInterval(pollTimer);
  destroySortables();
  const f = $("foot"); if (f) f.remove();
}
window.ForgeConsole = { mount, unmount };
})();
