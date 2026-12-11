const base = process.argv[2] || "http://127.0.0.1:8771";

const htmlRes = await fetch(base + "/");
const html = await htmlRes.text();
const snap = await (await fetch(base + "/api/snapshot")).json();
const js = await fetch(base + "/console.js");
const css = await fetch(base + "/console.css");
const move = await fetch(base + "/api/linear-status", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ uuid: "69d75b37-115f-4e69-ac58-753deed78032", state: "Todo" }),
});
const moveBody = await move.json();
const trav = await fetch(base + "/../package.json");

const project = snap.projects[0];
const checks = [
  ["html", htmlRes.status === 200 && html.includes('data-room="board"') && html.includes('type="module"')],
  ["rooms", ["Flow", "Library", "Board", "Reports"].every((room) => html.includes(room))],
  ["snapshot", project.name === "Forge" && project.issues.length === 10 && project.library.length > 0],
  ["assets", js.status === 200 && css.status === 200],
  ["move-blocked", move.status === 503 && String(moveBody.error).includes("LINEAR_API_KEY")],
  ["traversal", trav.status === 403 || trav.status === 404],
];

let failed = false;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}
console.log(`library=${project.library.length} move=${move.status} trav=${trav.status}`);
if (failed) process.exit(1);
