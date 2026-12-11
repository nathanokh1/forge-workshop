/* Forge Console Library: browse and search everything your projects know, plus the
   Forge Guide's articles. Runs in the browser: ranked keyword search with word stems,
   typo tolerance, synonyms (each glossary's "aka" plus a built-in list), field boosts,
   question words ignored, and highlighted snippets. */
window.ForgeLibrary = (() => {
  const STOP = new Set("a an the to of in on for and or is are was be do does did how what where why when which who can i my me we our it its this that with from by at as".split(" "));
  const BUILTIN = [
    ["login", "sign in", "signin", "auth", "authentication", "password"],
    ["bug", "error", "broken", "fail", "crash"],
    ["deploy", "ship", "release", "launch", "host", "hosting"],
    ["database", "db", "data", "storage"],
    ["page", "screen", "view"],
    ["slow", "speed", "performance", "fast"],
    ["key", "api key", "token", "secret"],
    ["ai", "model", "llm", "language model"],
    ["agent", "assistant", "bot"],
    ["update", "upgrade", "new version"],
    ["remove", "uninstall", "delete"],
    ["setup", "set up", "install", "installation"],
    ["memory", "remember", "recall"],
  ];
  const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ");
  const stem = (w) => (w.length > 4 ? w.replace(/(ings|ing|edly|ed|es|s|ly)$/, "") : w);
  const words = (s) => norm(s).split(/\s+/).filter(Boolean);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function edit(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        best = Math.min(best, cur[j]);
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  const plain = (md) => String(md || "").replace(/```[\s\S]*?```/g, " ").replace(/[#>*_`|[\]()-]/g, " ").replace(/\s+/g, " ").trim();

  /* ---------- index ---------- */
  let index = [], synonyms = new Map(), builtFor = null;
  function addSyn(group) {
    const g = group.map((x) => norm(x).trim()).filter(Boolean);
    for (const t of g) synonyms.set(t, new Set([...(synonyms.get(t) || []), ...g.filter((x) => x !== t)]));
  }
  function build(data) {
    if (builtFor === data) return;
    builtFor = data; index = []; synonyms = new Map();
    BUILTIN.forEach(addSyn);
    const add = (project, type, title, body, kind, go, extra) => index.push(Object.assign({ project, type, title, body, kind: kind || "", go,
      tw: words(title).map(stem), kw: words(kind).map(stem), bw: words(body).map(stem),
      raw: words(title + " " + kind + " " + body), text: " " + norm(title + " " + kind + " " + body).replace(/\s+/g, " ") + " " }, extra || {}));
    const guide = (data.projects || []).find((p) => p.id === "forge-guide") || { id: "forge-guide", name: "Forge Guide" };
    for (const a of data.articles || []) add(guide, "Article", a.title, a.summary + " " + plain(a.body), a.section, "library", { article: a.id });
    for (const p of data.projects || []) {
      const c = p.content || {};
      for (const t of c.tabs || []) {
        if (t.kind === "catalog") for (const it of t.items || []) {
          const body = (t.fields || []).map((f) => it[f.key]).concat(it[t.noteKey]).filter(Boolean).map((x) => String(x).replace(/\.\s*$/, "")).join(". ") + ".";
          add(p, t.itemLabel || "Feature", it[t.titleKey || "name"], body, ((t.statuses || []).find((s) => s.k === it[t.statusKey || "status"]) || {}).label, t.id);
        }
        if (t.kind === "glossary") for (const term of t.terms || []) {
          add(p, "Term", term.name, term.text + (term.aka ? " Also called: " + term.aka.join(", ") + "." : ""), term.kind, t.id);
          if (term.aka) addSyn([term.name, ...term.aka]);
        }
      }
      for (const f of (c.flows && c.flows.items) || []) add(p, "Flow", f.title, f.text, "", "flows");
      for (const i of p.issues || []) add(p, "Card", i.title, i.description, i.status, "board");
    }
  }

  /* ---------- search ---------- */
  function expand(q) {
    const raw = norm(q).trim(); if (!raw) return [];
    const toks = words(raw).filter((w) => !STOP.has(w));
    const terms = toks.map((w) => ({ w, s: stem(w), syn: [] }));
    for (const [phrase, alts] of synonyms) {
      if (phrase.includes(" ") ? (" " + raw + " ").includes(" " + phrase + " ") : toks.includes(phrase)) {
        const target = terms.find((t) => phrase.split(" ").includes(t.w)) || terms[0];
        if (target) target.syn.push(...alts);
      }
    }
    return terms;
  }
  function matchWord(t, list) {
    let best = 0;
    for (const w of list) {
      if (w === t.s) return 1;
      if (t.s.length >= 3 && w.startsWith(t.s)) best = Math.max(best, 0.8);
    }
    return best;
  }
  function search(q, data, opts) {
    build(data);
    const terms = expand(q); if (!terms.length) return [];
    const out = [];
    for (const e of index) {
      if (opts.project && e.project.id !== opts.project) continue;
      if (opts.type && opts.type !== "all" && e.type !== opts.type) continue;
      let score = 0, hit = 0; const why = new Set(), marks = new Set();
      for (const t of terms) {
        let s = Math.max(matchWord(t, e.tw) * 3, matchWord(t, e.kw) * 1.5, matchWord(t, e.bw));
        if (s < 2) for (const ph of t.syn) {
          const hitPh = ph.includes(" ") ? e.text.includes(" " + ph + " ") : (e.tw.includes(stem(ph)) || e.bw.includes(stem(ph)));
          const v = hitPh ? (e.tw.includes(stem(ph.split(" ")[0])) ? 2 : 0.5) : 0;
          if (v > s) { s = v; why.add(t.w + " → " + ph); words(ph).forEach((x) => marks.add(stem(x))); break; }
        }
        if (!s && t.w.length >= 5) {
          const max = t.w.length >= 8 ? 2 : 1;
          const near = e.raw.find((w) => w.length >= 4 && edit(t.w, w, max) <= max);
          if (near) { s = 0.6 * (e.tw.includes(stem(near)) ? 3 : 1); why.add(t.w + " ≈ " + near); marks.add(stem(near)); }
        }
        if (s > 0) { hit++; score += s; marks.add(t.s); }
      }
      if (hit < Math.ceil(terms.length / 2)) continue;
      if (norm(e.title).includes(norm(q).trim())) score += 3;
      if (e.type === "Article") score *= 1.15;
      if (e.type === "Card") score *= 0.9;
      out.push({ e, score: score * (hit / terms.length), why: [...why], marks: [...marks] });
    }
    out.sort((a, b) => b.score - a.score);
    const top = out.length ? out[0].score : 0;
    return out.filter((r) => r.score >= top * 0.25).slice(0, 30);
  }

  /* ---------- small, safe markdown for articles ---------- */
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/\*([^*]+)\*/g, "<i>$1</i>")
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }
  function md(text) {
    const lines = String(text).split("\n"); let html = "", list = "", code = null, para = [];
    const flush = () => { if (para.length) { html += "<p>" + inline(para.join(" ")) + "</p>"; para = []; } };
    const close = () => { if (list) { html += "</" + list + ">"; list = ""; } };
    let table = null;
    const endTable = () => {
      if (!table) return;
      const rows = table.filter((r) => !/^\|?\s*:?-{2,}/.test(r)).map((r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      html += '<table class="fc-mdtable"><thead><tr>' + rows[0].map((c) => "<th>" + inline(c) + "</th>").join("") + "</tr></thead><tbody>" +
        rows.slice(1).map((r) => "<tr>" + r.map((c) => "<td>" + inline(c) + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
      table = null;
    };
    for (const line of lines) {
      if (code === null && /^\s*\|/.test(line)) { flush(); close(); (table = table || []).push(line.trim()); continue; }
      endTable();
      if (code !== null) { if (/^```/.test(line)) { html += "<pre><code>" + esc(code.join("\n")) + "</code></pre>"; code = null; } else code.push(line); continue; }
      if (/^```/.test(line)) { flush(); close(); code = []; continue; }
      let m;
      if ((m = line.match(/^(#{2,3})\s+(.*)/))) { flush(); close(); html += "<h" + (m[1].length + 1) + ">" + inline(m[2]) + "</h" + (m[1].length + 1) + ">"; continue; }
      if ((m = line.match(/^\s*[-*]\s+(.*)/))) { flush(); if (list !== "ul") { close(); html += "<ul>"; list = "ul"; } html += "<li>" + inline(m[1]) + "</li>"; continue; }
      if ((m = line.match(/^\s*\d+\.\s+(.*)/))) { flush(); if (list !== "ol") { close(); html += "<ol>"; list = "ol"; } html += "<li>" + inline(m[1]) + "</li>"; continue; }
      if ((m = line.match(/^>\s?(.*)/))) { flush(); close(); html += '<div class="fc-banner">' + inline(m[1]) + "</div>"; continue; }
      if (!line.trim()) { flush(); close(); continue; }
      close(); para.push(line.trim());
    }
    endTable(); flush(); close();
    return html;
  }

  /* ---------- render ---------- */
  function highlight(text, marks) {
    return esc(text).replace(/[\p{L}\p{N}]+/gu, (w) => {
      const s = stem(w.toLowerCase());
      return marks.some((m) => s === m || (m.length >= 3 && s.startsWith(m))) ? "<mark>" + w + "</mark>" : w;
    });
  }
  const TYPES = ["all", "Article", "Feature", "Term", "Flow", "Card"];
  const TYPE_LABEL = { all: "Everything", Article: "Articles", Feature: "Features", Term: "Terms", Flow: "Flows", Card: "Cards" };
  const TRY = ["how do I add a project", "what is MCP", "api keys", "how does memory work", "update forge", "what is a context window"];
  const SECTIONS = ["Getting set up", "How Forge works", "Learn AI"];
  const st = { q: "", scope: "all", type: "all", article: "", view: "articles", gscope: "all", term: "" };
  const slug = (s) => "term-" + norm(s).trim().replace(/\s+/g, "-");

  /* ---------- glossary (all projects' terms, A to Z) ---------- */
  function glossaryView(data, projectId) {
    const terms = [], seen = new Set();
    let decisions = null;
    for (const p of data.projects || []) {
      if (st.gscope === "this" && p.id !== projectId) continue;
      for (const t of ((p.content || {}).tabs || []).filter((x) => x.kind === "glossary")) {
        if (!decisions && t.decisions && Array.isArray(t.decisions.items) && (st.gscope === "this" || p.id === "forge-guide")) decisions = t.decisions;
        const color = (kind) => { const m = (t.kinds || []).find((k) => String(kind || "").indexOf(k.match) === 0); return m && /^#[0-9a-f]{3,8}$/i.test(m.color) ? m.color : "var(--muted)"; };
        for (const term of t.terms || []) {
          const key = norm(term.name) + "|" + p.id;
          if (!term.name || seen.has(key)) continue;
          seen.add(key);
          terms.push({ term, project: p, color: color(term.kind) });
        }
      }
    }
    terms.sort((a, b) => a.term.name.localeCompare(b.term.name, undefined, { sensitivity: "base" }));
    const letterOf = (n) => { const c = n.trim().charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : "#"; };
    const groups = new Map();
    for (const x of terms) { const L = letterOf(x.term.name); if (!groups.has(L)) groups.set(L, []); groups.get(L).push(x); }
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("");
    const chip = (v, label) => '<button class="fc-chip ' + (st.gscope === v ? "on" : "") + '" data-act="lib-gscope" data-v="' + v + '">' + label + "</button>";
    const bold = (x) => esc(x).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    return '<div class="fc-tcontrols"><div class="fc-chips">' + chip("all", "All projects") + chip("this", "This project") + "</div>" +
      '<div class="fc-letters">' + letters.map((L) => groups.has(L) ? '<button class="fc-letter" data-act="lib-letter" data-v="' + L + '">' + L + "</button>" : '<span class="fc-letter off">' + L + "</span>").join("") + "</div></div>" +
      (decisions ? '<div class="fc-decisions"><h3>' + esc(decisions.title || "Good to know") + "</h3><ul>" + decisions.items.map((x) => "<li>" + bold(x) + "</li>").join("") + "</ul></div>" : "") +
      (terms.length ? [...groups.keys()].sort((a, b) => letters.indexOf(a) - letters.indexOf(b)).map((L) =>
        '<h3 class="fc-sec fc-gletter" id="letter-' + L + '">' + L + '</h3><div class="fc-gl">' + groups.get(L).map((x) =>
          '<div class="fc-term" id="' + slug(x.term.name) + '"><h4>' + esc(x.term.name) + '</h4><div class="use"><span style="color:' + x.color + '">' + esc(x.term.kind || "") + "</span>" +
          (st.gscope === "all" ? ' <span class="fc-tag">' + esc(x.project.name) + "</span>" : "") + "</div><p>" + esc(x.term.text || "") + "</p>" +
          (x.term.aka && x.term.aka.length ? '<p class="fc-aka">Also called: ' + esc(x.term.aka.join(", ")) + "</p>" : "") + "</div>").join("") + "</div>").join("")
        : '<p class="fc-empty">' + (st.gscope === "this" ? "This project has no glossary yet. Your agent adds terms as the project grows." : "No terms yet.") + "</p>");
  }

  function articleView(data) {
    const a = (data.articles || []).find((x) => x.id === st.article);
    if (!a) { st.article = ""; return ""; }
    const same = (data.articles || []).filter((x) => x.section === a.section);
    const i = same.indexOf(a), next = same[i + 1];
    return '<div class="fc-libread"><button class="fc-linkbtn" data-act="lib-back">← Library</button>' +
      '<p class="fc-label" style="margin-top:14px">' + esc(a.section) + " · " + a.minutes + " min read</p>" +
      "<h2>" + esc(a.title) + '</h2><div class="fc-article">' + md(a.body) + "</div>" +
      (next ? '<div class="fc-foot" style="margin-top:24px"><button class="fc-btn" data-act="lib-article" data-v="' + esc(next.id) + '">Next: ' + esc(next.title) + " →</button></div>" : "") + "</div>";
  }

  function browse(data) {
    const arts = data.articles || [];
    const secs = SECTIONS.concat([...new Set(arts.map((a) => a.section))].filter((s) => !SECTIONS.includes(s)));
    return secs.map((s) => {
      const list = arts.filter((a) => a.section === s); if (!list.length) return "";
      return '<h3 class="fc-sec">' + esc(s) + '</h3><div class="fc-cards">' + list.map((a) =>
        '<article class="fc-card fc-res" data-act="lib-article" data-v="' + esc(a.id) + '" role="button" tabindex="0"><div class="ch"><h4>' + esc(a.title) + "</h4>" +
        '<span class="fc-tag">' + a.minutes + ' min</span></div><p class="fc-snip">' + esc(a.summary) + "</p></article>").join("") + "</div>";
    }).join("");
  }

  function render(main, ctx) {
    const data = ctx.data;
    if (!data) { main.innerHTML = '<p class="fc-empty">Loading the Library…</p>'; return; }
    if (st.article) { const v = articleView(data); if (v) { main.innerHTML = v; window.scrollTo(0, 0); return; } }
    const res = st.q ? search(st.q, data, { project: st.scope === "this" ? ctx.projectId : "", type: st.type }) : [];
    const chip = (k, v, label) => '<button class="fc-chip ' + (st[k] === v ? "on" : "") + '" data-act="lib" data-k="' + k + '" data-v="' + esc(v) + '">' + esc(label) + "</button>";
    const card = (r) => {
      const e = r.e;
      const open = e.article
        ? '<button class="fc-linkbtn" data-act="lib-article" data-v="' + esc(e.article) + '">Read →</button>'
        : e.type === "Term"
        ? '<button class="fc-linkbtn" data-act="lib-term" data-v="' + esc(slug(e.title)) + '">In the Glossary →</button>'
        : '<button class="fc-linkbtn" data-act="lib-open" data-p="' + esc(e.project.id) + '" data-go="' + esc(e.go) + '">Open in ' + esc(e.project.name) + " →</button>";
      return '<article class="fc-card fc-res"><div class="ch"><h4>' + highlight(e.title, r.marks) + "</h4>" +
        '<div class="fc-tags"><span class="fc-tag">' + esc(e.project.name) + '</span><span class="fc-tag st" style="color:var(--accent)">' + esc(e.type) + "</span>" +
        (e.kind ? '<span class="fc-tag">' + esc(e.kind) + "</span>" : "") + "</div></div>" +
        (e.body ? '<p class="fc-snip">' + highlight(e.body.length > 260 ? e.body.slice(0, 260) + "…" : e.body, r.marks) + "</p>" : "") +
        '<div class="fc-foot" style="justify-content:space-between;gap:8px"><span class="fc-why">' + (r.why.length ? "matched " + esc(r.why.slice(0, 2).join(", ")) : "") + "</span>" + open + "</div></article>";
    };
    const keep = document.activeElement && document.activeElement.id === "fc-libq";
    main.innerHTML =
      '<div class="fc-libhead"><div class="fc-libbox"><span class="fc-label">Search everything: the Forge Guide and all your projects</span>' +
      '<input type="search" id="fc-libq" placeholder="Ask in plain words, e.g. how do I add a project" value="' + esc(st.q) + '" aria-label="Search the library" autocomplete="off">' +
      '<div class="fc-libmode"><span><i class="fc-led ok"></i>Keywords, typos and other words for the same thing</span><span><kbd>/</kbd> to search</span></div></div></div>' +
      (st.q
        ? '<div class="fc-tcontrols"><div class="fc-chips">' + chip("scope", "all", "All projects") + chip("scope", "this", "This project") + "</div>" +
          '<div class="fc-chips">' + TYPES.map((t) => chip("type", t, TYPE_LABEL[t])).join("") + "</div></div>" +
          '<p class="fc-hint">' + res.length + " result" + (res.length === 1 ? "" : "s") + ' for "' + esc(st.q) + '"</p>' +
          (res.length ? '<div class="fc-cards">' + res.map(card).join("") + "</div>" : '<p class="fc-empty">Nothing found. Try fewer words, or another way of saying it.</p>')
        : '<div class="fc-libtabs"><button class="' + (st.view !== "glossary" ? "on" : "") + '" data-act="lib-view" data-v="articles">Articles</button>' +
          '<button class="' + (st.view === "glossary" ? "on" : "") + '" data-act="lib-view" data-v="glossary">Glossary</button></div>' +
          (st.view === "glossary" ? glossaryView(data, ctx.projectId)
            : '<div class="fc-chips" style="margin-bottom:8px"><span class="fc-label" style="margin-right:6px">Try</span>' +
              TRY.map((t) => '<button class="fc-chip" data-act="lib-try" data-v="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>" + browse(data)));
    if (keep) { const el = document.getElementById("fc-libq"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    if (st.term) {
      const el = document.getElementById(st.term); st.term = "";
      if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("fc-flash"); setTimeout(() => el.classList.remove("fc-flash"), 1600); }
    }
  }
  return { render, state: st, search, md, slug };
})();
