/* Forge Console: first-time walkthrough, Add project, How it works, Connections.
   Shared by the real Console and the mockup. The page provides window.ForgeOnboardAPI
   (see console.js); everything here is plain DOM and the Console's own fc-* styles. */
(() => {
  const API = () => window.ForgeOnboardAPI;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TOUR_KEY = "forgeConsole.toured";
  const UI = { kind: "", step: 0, choice: "", busy: "", done: {}, repos: null, linear: null, filter: "", confirm: "", st: null, msg: "", upd: null, rotate: "" };

  const TABS = [
    ["Overview", true, "Where the project stands: milestones, what's in progress, and changes waiting."],
    ["Board", true, "Cards by status. Drag a card to move it. Uses your local board, or Linear if you turn it on."],
    ["Flows", true, "Diagrams of how the app works, drawn by your agent as it builds."],
    ["Library", true, "Articles, the Glossary of terms, and search across everything in plain words."],
    ["Features", false, "Every piece of the app and whether it works yet."],
    ["Changes", true, "Changes you've asked for that are waiting for the agent."],
  ];

  function el() {
    let s = document.getElementById("fo-scrim");
    if (!s) {
      const root = document.getElementById("fc-root") || document.body;
      s = document.createElement("div");
      s.className = "fc-scrim"; s.id = "fo-scrim";
      s.innerHTML = '<div class="fc-sheet fo-sheet" id="fo-sheet" role="dialog" aria-modal="true" aria-labelledby="fo-title"></div>';
      root.appendChild(s);
      s.addEventListener("click", (e) => { if (e.target === s) close(); });
    }
    return s;
  }
  function toast(m) {
    const t = document.getElementById("fc-toast"); if (!t) return;
    t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 3500);
  }
  function close() {
    el().classList.remove("on");
    if (UI.kind === "tour") { try { localStorage.setItem(TOUR_KEY, "1"); } catch (e) {} }
    UI.kind = "";
  }
  async function refresh() { try { UI.st = await API().state(); } catch (e) { UI.st = { error: e.message }; } }

  async function open(kind, arg) {
    if ((kind === "how" || kind === "update") && !UI.upd) checkUpdate(false).then(paint);
    Object.assign(UI, { kind, step: 0, choice: "", busy: "", confirm: "", filter: "", msg: "", rotate: "" });
    if (kind === "add" && arg) UI.choice = arg;
    el().classList.add("on");
    paint();
    await refresh();
    paint();
    const f = document.querySelector("#fo-sheet button.go, #fo-sheet input");
    if (f) f.focus();
  }

  /* ---------- pieces ---------- */
  const head = (title, sub) => '<h3 id="fo-title">' + esc(title) + "</h3>" + (sub ? '<p class="fo-lede">' + sub + "</p>" : "");
  const actions = (inner) => '<div class="actions">' + inner + "</div>";
  const btn = (label, act, extra, cls) => '<button type="button" class="fc-btn ' + (cls || "") + '" data-fo-act="' + act + '"' + (extra || "") + ">" + label + "</button>";

  function choiceCards() {
    const st = UI.st || {};
    const gh = st.github || {}, li = st.linear || {};
    const card = (id, title, text, note, off) =>
      '<button type="button" class="fo-choice' + (off ? " off" : "") + '" data-fo-act="choose" data-v="' + id + '">' +
      "<strong>" + title + "</strong><span>" + text + "</span>" + (note ? '<em>' + note + "</em>" : "") + "</button>";
    return '<div class="fo-choices">' +
      card("local", "On this computer", "Add Forge to a project folder you already have.", st.projectsPath ? "Looks in " + esc(st.projectsPath) : "") +
      card("github", "From GitHub", "Pick one of your repos. Forge copies it here and adds itself.", gh.signedIn ? "Signed in" + (gh.user ? " as " + esc(gh.user) : "") : "Sign in first (one click)") +
      card("linear", "From Linear", "Start from a Linear project that names its repo.", li.enabled ? "Linear is on" : "Turn on Linear in Connections", !li.enabled) +
      "</div>";
  }

  /* ---------- walkthrough ---------- */
  function tour() {
    const steps = [
      () => head("Welcome to Forge",
        "Forge gives your coding agent a team, a memory and safety rules in every project. This Console is where you see all of it. It runs only on this computer.") +
        '<ol class="fo-steps"><li><b>Add a project.</b> Forge sets up its rules, agent roles and memory there.</li>' +
        "<li><b>Work like you always do</b> in Cursor or Claude Code. Forge is already in the project.</li>" +
        "<li><b>Come back here</b> to see where every project stands.</li></ol>" +
        '<p class="fo-note">New to AI coding? The <b>Forge Guide</b> project has short articles on setup, how Forge works, and AI basics. Open its <b>Library</b> any time.</p>',
      () => {
        const st = UI.st || {}, gh = st.github || {}, li = st.linear || {};
        if (!UI.st) return head("Connect your accounts") + '<p class="fc-empty">Checking…</p>';
        const row2 = (name, on, text, right) => '<div class="fo-row"><div><b>' + name + '</b> <span class="fo-pill ' + (on ? "on" : "") + '">' + (on ? "Connected" : "Not yet") + "</span><small>" + text + '</small></div><div class="fo-btns">' + right + "</div></div>";
        return head("Connect your accounts", "Forge works best with GitHub. Linear is optional. Skip anything; it's all in <b>Connections</b> later.") +
          (UI.msg ? '<div class="fc-banner">' + esc(UI.msg) + "</div>" : "") +
          '<div class="fo-list flat">' +
          row2("GitHub", gh.signedIn, gh.signedIn ? "Signed in" + (gh.user ? " as " + esc(gh.user) : "") + "." : "Recommended and free. Agents open pull requests, and you can add projects from your repos.",
            gh.signedIn ? "" : (gh.installed && st.local ? btn("Sign in", "gh-login", "", "small go") + btn("I signed in", "recheck", "", "small") : "") + '<a class="fc-btn small" href="https://github.com/signup" target="_blank" rel="noopener noreferrer">Sign up</a>') +
          row2("Linear", li.enabled, li.enabled ? "On. Your agent signs in the first time it uses Linear." : "Optional. Only if you already plan your work in Linear.",
            li.enabled || !st.local ? "" : btn("Turn on", "linear", ' data-v="1"', "small") + '<a class="fc-btn small" href="https://linear.app" target="_blank" rel="noopener noreferrer">Sign up</a>') +
          '<div class="fo-row"><div><b>AI coding tool</b><small>Where you work with the agent. Forge is set up for both.</small></div><div class="fo-btns">' +
          '<a class="fc-btn small" href="https://cursor.com" target="_blank" rel="noopener noreferrer">Get Cursor</a><a class="fc-btn small" href="https://claude.com/claude-code" target="_blank" rel="noopener noreferrer">Get Claude Code</a></div></div>' +
          "</div>";
      },
      () => head("Add your first project", "Pick where it comes from. You can always add more with <b>+ Add project</b>.") + choiceCards(),
      () => {
        const p = ((UI.st || {}).projects || [])[0];
        return head("Start working",
          "Open a project in your editor. The agent reads the project's memory and follows the Charter from the first message.") +
          (p ? '<div class="fo-row"><div><b>' + esc(p.name) + "</b><small>" + esc(p.path || "") + "</small></div><div class=\"fo-btns\">" +
            btn("Open in Cursor", "cursor", ' data-id="' + esc(p.id) + '"', "small") +
            (p.path ? btn("Copy Claude Code command", "copy", ' data-text="' + esc(claudeCmd(p.path)) + '"', "small") : "") + "</div></div>"
            : '<p class="fc-empty">Add a project first (step 2), then come back here.</p>') +
          '<div class="fo-say"><span class="fc-label">Try saying</span>"What\'s the first rule of your Charter?"<small>If Forge is on, the agent quotes it.</small></div>';
      },
      () => head("Your Console", "Each project gets these rooms. Click one any time.") +
        '<div class="fo-tabs">' + TABS.filter((t) => t[1]).map((t) => "<div><b>" + t[0] + "</b><span>" + t[2] + "</span></div>").join("") + "</div>" +
        '<p class="fo-note">The Library holds the articles and the Glossary. Features shows up when a project has it. <a href="#" data-fo-act="go" data-v="how">How it works</a> has the full list, and <a href="#" data-fo-act="go" data-v="connections">Connections</a> links GitHub, Linear and agent tools.</p>',
    ];
    const n = steps.length, i = Math.min(UI.step, n - 1);
    const dots = '<div class="fo-dots" aria-label="Step ' + (i + 1) + " of " + n + '">' + steps.map((_, k) => '<i class="' + (k === i ? "on" : k < i ? "past" : "") + '"></i>').join("") + "</div>";
    return dots + steps[i]() + actions(
      btn("Skip", "close", "", "ghost") + '<span style="flex:1"></span>' +
      (i > 0 ? btn("Back", "step", ' data-v="-1"') : "") +
      (i < n - 1 ? btn("Next", "step", ' data-v="1"', "go") : btn("Done", "close", "", "go")));
  }

  /* ---------- add project ---------- */
  function add() {
    const st = UI.st;
    if (!st) return head("Add a project") + '<p class="fc-empty">Loading…</p>';
    if (st.error) return head("Add a project") + '<div class="fc-banner">' + esc(st.error) + "</div>" + actions(btn("Close", "close"));
    if (!st.local) return head("Add a project") + '<p class="fo-lede">Adding projects only works on the computer that runs Forge. Open the Console there.</p>' + actions(btn("Close", "close"));
    const back = btn("Back", "choose", ' data-v=""');
    if (!UI.choice) return head("Add a project", "Where is it coming from?") + choiceCards() +
      '<p class="fo-note">Somewhere else on your computer? Open that folder in Claude Code or Cursor and say <b>"add this to Forge"</b>.</p>' + actions(btn("Close", "close"));

    if (UI.choice === "local") {
      const folders = (st.folders || []);
      const list = folders.length ? folders.map((f) => row(f.name, f.reconnect ? "Has Forge's files from before. Reconnect to show it here." : f.path, f.git ? "git" : "",
        UI.done[f.path] ? doneBtns(UI.done[f.path]) : btn(UI.busy === f.path ? (f.reconnect ? "Reconnecting…" : "Adding…") : (f.reconnect ? "Reconnect" : "Add to Forge"), "add-folder", ' data-v="' + esc(f.path) + '"' + (UI.busy ? " disabled" : ""), "small go"))).join("")
        : '<p class="fc-empty">Every folder in ' + esc(st.projectsPath || "your projects folder") + " is already in Forge.</p>";
      return head("On this computer", "Folders in <b>" + esc(st.projectsPath || "your projects folder") + "</b> that aren't in Forge yet.") +
        '<div class="fo-list">' + list + "</div>" +
        '<p class="fo-note">Project somewhere else? Open that folder in Claude Code or Cursor and say <b>"add this to Forge"</b>. The agent does the rest.</p>' + actions(back);
    }

    if (UI.choice === "github") {
      const gh = st.github || {};
      if (!gh.installed) return head("From GitHub", "This needs the GitHub command line tool (gh). The Forge installer adds it; you can also get it at cli.github.com.") + actions(back);
      if (!gh.signedIn) return head("From GitHub", "Sign in to GitHub once. A terminal window opens and walks you through it in your browser. Nothing to copy or paste.") +
        (UI.msg ? '<div class="fc-banner">' + esc(UI.msg) + "</div>" : "") +
        actions(back + btn("I signed in", "recheck") + btn("Sign in to GitHub", "gh-login", "", "go"));
      if (UI.repos === null) { loadRepos(); return head("From GitHub") + '<p class="fc-empty">Getting your repos…</p>' + actions(back); }
      if (UI.repos.error) return head("From GitHub") + '<div class="fc-banner">' + esc(UI.repos.error) + "</div>" + actions(back);
      const q = UI.filter.toLowerCase();
      const shown = UI.repos.filter((r) => !q || r.nameWithOwner.toLowerCase().includes(q)).slice(0, 60);
      return head("From GitHub", "Forge copies the repo into <b>" + esc(st.projectsPath || "your projects folder") + "</b> and adds itself.") +
        '<input type="search" id="fo-filter" placeholder="Filter your repos" value="' + esc(UI.filter) + '" aria-label="Filter repos">' +
        '<div class="fo-list">' + (shown.map((r) => row(r.nameWithOwner, r.updated ? "Updated " + r.updated : "", r.private ? "private" : "",
          r.inForge ? '<span class="fc-tag">In Forge</span>' : UI.done[r.nameWithOwner] ? doneBtns(UI.done[r.nameWithOwner])
          : r.exists ? '<span class="fc-tag" title="A folder with this name is already in your projects folder. Add it from On this computer.">Already here</span>'
          : btn(UI.busy === r.nameWithOwner ? "Copying…" : "Copy and add", "clone", ' data-v="' + esc(r.nameWithOwner) + '"' + (UI.busy ? " disabled" : ""), "small go"))).join("")
          || '<p class="fc-empty">No repos match.</p>') + "</div>" + actions(back);
    }

    if (UI.choice === "linear") {
      if (!(st.linear || {}).enabled) return head("From Linear", "Linear is off. Turn it on in Connections, then come back.") + actions(back + btn("Open Connections", "go", ' data-v="connections"', "go"));
      return head("From Linear", "Linear projects live in your Linear account, so your agent handles this one. It already has Linear connected.") +
        '<div class="fo-say"><span class="fc-label">In Claude Code or Cursor, say</span>"Start a Forge project from my Linear project <i>name</i>."<small>The agent finds the repo named in the project (a line like <code>Repo: owner/name</code>), copies it, adds Forge and links the two.</small></div>' +
        actions(back + btn("Done", "close", "", "go"));
    }
    return "";
  }
  function row(title, sub, tag, right) {
    return '<div class="fo-row"><div><b>' + esc(title) + "</b>" + (tag ? ' <span class="fc-tag">' + esc(tag) + "</span>" : "") +
      (sub ? "<small>" + esc(sub) + "</small>" : "") + '</div><div class="fo-btns">' + right + "</div></div>";
  }
  function doneBtns(d) {
    return '<span class="fo-ok">Added</span>' + btn("Open board", "open", ' data-id="' + esc(d.projectId) + '"', "small") +
      btn("Open in Cursor", "cursor", ' data-id="' + esc(d.projectId) + '"', "small");
  }
  async function loadRepos() {
    try { UI.repos = await API().githubRepos(); } catch (e) { UI.repos = { error: e.message }; }
    paint();
  }

  /* ---------- how it works ---------- */
  function how() {
    return head("How Forge works") +
      '<ol class="fo-steps"><li><b>You add a project.</b> Forge writes its Charter, agent roles, skills and memory into it. Your own files stay as they are.</li>' +
      "<li><b>You work in your editor.</b> Cursor, Claude Code, or any agent that reads AGENTS.md. Every session starts from the project's memory and follows the same rules.</li>" +
      "<li><b>The Console shows it.</b> It reads each project's memory and board, so you can see every project from one place.</li></ol>" +
      '<h4 class="fo-h">Rooms in each project</h4><div class="fo-tabs wide">' +
      TABS.map((t) => "<div><b>" + t[0] + '</b><span class="fc-tag' + (t[1] ? " st" : "") + '">' + (t[1] ? "always" : "when the project has it") + "</span><span>" + t[2] + "</span></div>").join("") + "</div>" +
      '<h4 class="fo-h">The Charter</h4><p class="fo-note">Ten safety rules every agent follows, the same for everyone. Your own rules go in <code>001-my-charter.mdc</code>, which Forge never overwrites.</p>' +
      '<h4 class="fo-h">Updates</h4><p class="fo-note">You have Forge <b>' + esc((UI.upd && UI.upd.current) || "") + "</b>. Forge only updates to numbered releases, and only when you say so.</p>" +
      '<div class="actions" style="justify-content:flex-start;margin-top:8px">' + btn(UI.busy === "check" ? "Checking…" : "Check for updates", "check-update", UI.busy ? " disabled" : "", "small") + "</div>" +
      actions(btn("Show the walkthrough", "go", ' data-v="tour"') + btn("Close", "close", "", "go"));
  }

  /* ---------- connections ---------- */
  function connections() {
    const st = UI.st;
    if (!st) return head("Connections") + '<p class="fc-empty">Loading…</p>';
    if (st.error) return head("Connections") + '<div class="fc-banner">' + esc(st.error) + "</div>" + actions(btn("Close", "close"));
    const gh = st.github || {}, li = st.linear || {};
    const local = st.local;
    const acct = (name, on, text, right) => '<div class="fo-row"><div><b>' + name + '</b> <span class="fo-pill ' + (on ? "on" : "") + '">' + (on ? "On" : "Off") + "</span><small>" + text + '</small></div><div class="fo-btns">' + right + "</div></div>";
    let html = head("Connections", "What Forge and your agents can reach. Changes apply the next time you start Cursor or Claude Code.") +
      (UI.msg ? '<div class="fc-banner">' + esc(UI.msg) + "</div>" : "") +
      '<h4 class="fo-h">Accounts</h4><div class="fo-list flat">' +
      acct("GitHub", gh.signedIn, gh.signedIn ? "Signed in" + (gh.user ? " as " + esc(gh.user) : "") + ". Agents can open branches and pull requests." : "Lets agents open pull requests, and lets you add projects from your repos.",
        !local ? "" : gh.signedIn ? "" : gh.installed ? btn("Sign in", "gh-login", "", "small go") : '<small>Needs gh</small>') +
      acct("Linear", li.enabled, li.enabled ? "Your board lives in Linear. Your agent signs in to Linear the first time it uses it." : "Off: each project uses a local board (memory/backlog.md). Turn on to use Linear instead.",
        !local ? "" : btn(li.enabled ? "Turn off" : "Turn on", "linear", ' data-v="' + (li.enabled ? "0" : "1") + '"', "small" + (li.enabled ? "" : " go"))) +
      "</div>" +
      '<h4 class="fo-h">Agent tools</h4><div class="fo-list flat">' +
      (st.tools || []).map((t) => {
        const ask = UI.confirm === t.name;
        const sw = t.locked ? '<span class="fo-pill on">Always on</span>'
          : !local ? '<span class="fo-pill ' + (t.on ? "on" : "") + '">' + (t.on ? "On" : "Off") + "</span>"
          : '<button type="button" class="fo-switch' + (t.on ? " on" : "") + '" role="switch" aria-checked="' + t.on + '" aria-label="' + esc(t.label) + '" data-fo-act="tool" data-v="' + esc(t.name) + '"' + (UI.busy ? " disabled" : "") + "><i></i></button>";
        return '<div class="fo-row' + (ask ? " ask" : "") + '"><div><b>' + esc(t.label) + "</b>" + (t.power ? ' <span class="fc-tag st fo-power">powerful</span>' : "") +
          "<small>" + esc(t.about) + "</small>" +
          (t.on && (st.keys || []).some((k) => k.needed && k.neededFor.indexOf(t.label) === 0) ? '<small class="fo-warn">On, but its key isn\'t set yet. See Keys below.</small>' : "") +
          (ask ? '<div class="fo-confirm">Turn this on for every project? ' + btn("Turn on", "tool-yes", ' data-v="' + esc(t.name) + '"', "small go") + btn("Cancel", "tool-no", "", "small") + "</div>" : "") +
          '</div><div class="fo-btns">' + sw + "</div></div>";
      }).join("") + "</div>" +
      keysSection(st) +
      actions(btn("Close", "close", "", "go"));
    return html;
  }

  function keysSection(st) {
    const keys = st.keys || [];
    if (!keys.length) return "";
    const anyNeeded = keys.some((k) => k.needed);
    return '<h4 class="fo-h">Keys</h4>' +
      '<p class="fo-note" style="margin-top:0">' + (anyNeeded ? "A tool you turned on needs a key." : "Most people need none. Each key only turns on the extra it's listed with.") +
      " Keys are typed into a small window that opens, never into this page, and they stay on this computer.</p>" +
      '<div class="fo-list flat">' + keys.map((k) =>
        '<div class="fo-row' + (k.needed ? " ask" : "") + '"><div><b>' + esc(k.label) + '</b> <span class="fo-pill ' + (k.set ? "on" : "") + '">' + (k.set ? "Set" : "Not set") + "</span>" +
        (k.needed ? ' <span class="fc-tag st fo-power">needed</span>' : "") +
        (k.rotateDue ? ' <span class="fc-tag st fo-power">time to rotate</span>' : "") +
        "<small>For: " + esc(k.neededFor) + "." + (k.note ? " " + esc(k.note) : "") + "</small>" +
        (k.set ? "<small>" + (k.ageDays === null ? "Added before Forge kept dates." : "Added " + ago(k.ageDays) + ".") + "</small>" : "") +
        (UI.rotate === k.name ? rotateSteps(k) : "") + "</div>" +
        '<div class="fo-btns">' +
        '<a class="fc-btn small" href="' + esc(k.getUrl) + '" target="_blank" rel="noopener noreferrer">Get a key</a>' +
        (!st.local ? "" : k.rotateDue && UI.rotate !== k.name ? btn("Rotate", "rotate", ' data-v="' + esc(k.name) + '"', "small go")
          : UI.rotate === k.name ? "" : btn(k.set ? "Change" : "Add key", "key", ' data-v="' + esc(k.name) + '"', "small" + (k.set ? "" : " go"))) +
        "</div></div>").join("") + "</div>" +
      (st.local ? '<div class="actions" style="margin-top:8px;justify-content:flex-start">' + btn("Refresh", "recheck", "", "small ghost") + "</div>" : "");
  }

  function ago(d) { return d < 1 ? "today" : d === 1 ? "yesterday" : d < 60 ? d + " days ago" : Math.round(d / 30) + " months ago"; }

  function rotateSteps(k) {
    return '<ol class="fo-steps fo-rotate">' +
      '<li><b>Make a new key</b> on ' + esc(k.label) + '\'s page. <a href="' + esc(k.getUrl) + '" target="_blank" rel="noopener noreferrer">Open it</a></li>' +
      "<li><b>Save the new key here.</b> " + btn("Paste new key", "key", ' data-v="' + esc(k.name) + '"', "small go") + "</li>" +
      "<li><b>Delete the old key</b> on the same page, so it stops working. " + '<a href="' + esc(k.getUrl) + '" target="_blank" rel="noopener noreferrer">Open it</a></li></ol>' +
      '<div class="fo-confirm">' + btn("Remind me in 30 days", "snooze", ' data-v="' + esc(k.name) + '"', "small") + btn("Close", "rotate", ' data-v=""', "small ghost") + "</div>";
  }

  /* ---------- update ---------- */
  function update() {
    const u = UI.upd;
    if (!u) return head("Updates") + '<p class="fc-empty">Checking…</p>';
    if (UI.busy === "updating") return head("Updating Forge") + '<p class="fo-lede">' + esc(UI.msg || "Updating…") + "</p>";
    if (!u.available) return head("You're up to date", "You have Forge <b>" + esc(u.current) + "</b>, the newest release.") + actions(btn("Close", "close", "", "go"));
    const notes = (u.notes || []).map((r) => '<h4 class="fo-h">' + esc(r.version) + (r.date ? " · " + esc(r.date) : "") + "</h4>" +
      (r.notes.length ? '<ul class="fo-steps">' + r.notes.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul>" : '<p class="fo-note">Small fixes.</p>')).join("");
    return head("Forge " + u.latest + " is ready", "You have " + esc(u.current) + ". Here's what's new:") + notes +
      (UI.msg ? '<div class="fc-banner" style="margin-top:14px">' + esc(UI.msg) + "</div>" : "") +
      '<p class="fo-note">Updating takes a few seconds. The Console restarts by itself, and your projects pick up the new version right away.</p>' +
      actions(btn("Later", "close") + btn("Update now", "do-update", "", "go"));
  }

  async function checkUpdate(fresh) {
    try { UI.upd = await API().updateStatus(fresh); } catch (e) { UI.upd = null; }
    const vEl = document.getElementById("fo-version");
    if (vEl && UI.upd && UI.upd.current) vEl.textContent = UI.upd.current;
    const b = document.getElementById("fo-update");
    if (b) { b.hidden = !(UI.upd && UI.upd.available); if (UI.upd && UI.upd.available) b.textContent = "Update to " + UI.upd.latest; }
    return UI.upd;
  }

  async function refreshBadges() {
    try { UI.st = await API().state(); } catch (e) { return; }
    const n = (UI.st.keys || []).filter((k) => k.needed || k.rotateDue).length;
    const c = document.querySelector('[data-fo="connections"]');
    if (c) c.innerHTML = "Connections" + (n ? ' <span class="fc-badge" title="' + n + ' key(s) need attention">' + n + "</span>" : "");
  }

  function claudeCmd(p) {
    return /\\/.test(p) ? 'cd "' + p + '"; claude' : "cd '" + String(p).replace(/'/g, "'\\''") + "' && claude";
  }

  function paint() {
    const sheet = document.getElementById("fo-sheet"); if (!sheet) return;
    sheet.innerHTML = UI.kind === "tour" ? tour() : UI.kind === "add" ? add() : UI.kind === "how" ? how() : UI.kind === "connections" ? connections() : UI.kind === "update" ? update() : "";
    const f = document.getElementById("fo-filter");
    if (f && UI.focusFilter) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
  }

  async function act(a, t) {
    const v = t.dataset.v;
    if (a === "close") return close();
    if (a === "step") { UI.step = Math.max(0, UI.step + Number(v)); return paint(); }
    if (a === "go") { if (UI.kind === "tour") { try { localStorage.setItem(TOUR_KEY, "1"); } catch (e) {} } return open(v); }
    if (a === "choose") {
      if (v === "linear" && !((UI.st || {}).linear || {}).enabled && UI.kind !== "add") return open("add", "linear");
      if (UI.kind === "tour") { try { localStorage.setItem(TOUR_KEY, "1"); } catch (e) {} return open("add", v); }
      UI.choice = v; UI.msg = ""; if (v === "github") UI.repos = null; return paint();
    }
    if (a === "copy") { try { await navigator.clipboard.writeText(t.dataset.text); toast("Copied. Paste it in a terminal."); } catch (e) { toast(t.dataset.text); } return; }
    if (a === "recheck") { UI.msg = ""; await refresh(); UI.repos = null; return paint(); }
    if (a === "open") { close(); return API().openBoard(t.dataset.id); }
    if (a === "cursor") { try { await API().openInCursor(t.dataset.id); toast("Opening in Cursor"); } catch (e) { toast(e.message); } return; }
    if (a === "gh-login") {
      try { const r = await API().githubLogin(); UI.msg = r.message || "Finish signing in, then press I signed in."; } catch (e) { UI.msg = e.message; }
      return paint();
    }
    if (a === "rotate") { UI.rotate = v; return paint(); }
    if (a === "snooze") {
      try { await API().snoozeKey(v); UI.rotate = ""; await refresh(); refreshBadges(); toast("I'll remind you in 30 days"); } catch (e) { toast(e.message); }
      return paint();
    }
    if (a === "check-update") {
      UI.busy = "check"; paint();
      await checkUpdate(true); UI.busy = "";
      if (UI.upd && UI.upd.available) return open("update");
      toast(UI.upd ? "You're up to date (" + UI.upd.current + ")" : "Couldn't check right now"); return paint();
    }
    if (a === "do-update") {
      UI.busy = "updating"; UI.msg = "Updating to " + UI.upd.latest + "…"; paint();
      try {
        const r = await API().applyUpdate();
        if (r.unchanged) { UI.busy = ""; UI.msg = ""; await checkUpdate(true); return paint(); }
        UI.msg = "Updated to " + r.to + ". Restarting the Console…"; paint();
        const want = r.to;
        for (let i = 0; i < 40; i++) {
          await new Promise((res) => setTimeout(res, 1500));
          try { const s2 = await API().updateStatus(false); if (s2 && s2.current === want) { location.reload(); return; } } catch (e) { /* restarting */ }
        }
        UI.msg = "Updated. Close this tab and open the Console again (forge-console)."; paint();
      } catch (e) { UI.busy = ""; UI.msg = e.message; paint(); }
      return;
    }
    if (a === "key") {
      try { const r = await API().addKey(v); UI.msg = r.message || ""; } catch (e) { UI.msg = e.message; }
      return paint();
    }
    if (a === "linear") {
      try { await API().setLinear(v === "1"); await refresh(); toast(v === "1" ? "Linear on" : "Linear off"); } catch (e) { UI.msg = e.message; }
      return paint();
    }
    if (a === "tool") {
      const tool = ((UI.st || {}).tools || []).find((x) => x.name === v);
      if (tool && !tool.on && tool.power) { UI.confirm = v; return paint(); }
      return setTool(v, !(tool && tool.on));
    }
    if (a === "tool-yes") { UI.confirm = ""; return setTool(v, true); }
    if (a === "tool-no") { UI.confirm = ""; return paint(); }
    if (a === "add-folder" || a === "clone") {
      UI.busy = v; paint();
      try {
        const r = a === "clone" ? await API().cloneRepo(v) : await API().addFolder(v);
        UI.done[v] = { projectId: r.projectId };
        toast("Added to Forge");
        await refresh();
        if (a === "clone" && Array.isArray(UI.repos)) { const x = UI.repos.find((y) => y.nameWithOwner === v); if (x) x.added = true; }
      } catch (e) { toast(e.message); }
      UI.busy = ""; return paint();
    }
  }
  async function setTool(name, on) {
    UI.busy = name; paint();
    const t = ((UI.st || {}).tools || []).find((x) => x.name === name);
    try { await API().setTool(name, on); await refresh(); toast((on ? "Turned on: " : "Turned off: ") + (t ? t.label : name)); } catch (e) { toast(e.message); }
    UI.busy = ""; paint();
  }

  document.addEventListener("click", (e) => {
    const opener = e.target.closest("[data-fo]");
    if (opener) { e.preventDefault(); open(opener.dataset.fo); return; }
    const t = e.target.closest("[data-fo-act]");
    if (!t || !t.closest("#fo-sheet")) return;
    e.preventDefault();
    if (t.disabled) return;
    act(t.dataset.foAct, t);
  });
  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "fo-filter") { UI.filter = e.target.value; UI.focusFilter = true; paint(); UI.focusFilter = false; }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && UI.kind) close(); });

  window.ForgeOnboard = {
    open,
    /** Run once when the Console loads: walkthrough, update check, key badges. */
    init() {
      this.maybeTour();
      checkUpdate(false);
      refreshBadges();
      // A new release shows within about 15 minutes, and right away when you come back
      // to the tab after a while.
      let last = Date.now();
      const recheck = () => { last = Date.now(); checkUpdate(false); };
      setInterval(recheck, 15 * 60000);
      setInterval(refreshBadges, 6 * 3600000);
      document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - last > 5 * 60000) recheck(); });
    },
    /** Show the walkthrough once, the first time the Console opens. */
    maybeTour() {
      let seen = false; try { seen = localStorage.getItem(TOUR_KEY) === "1"; } catch (e) {}
      if (!seen) setTimeout(() => open("tour"), 400);
    },
  };
})();
