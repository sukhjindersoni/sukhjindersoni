// Builds stats.svg from your GitHub data, private repos included.
// Only totals and language shares are written: no repo names, no commit messages.
// Needs GH_TOKEN with read access to your private repos.
import { writeFileSync } from "node:fs";

const token = process.env.GH_TOKEN;
if (!token) throw new Error("GH_TOKEN is not set");

const query = `{
  viewer {
    contributionsCollection {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
      totalCount
      nodes { pushedAt languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } } }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${token}`, "User-Agent": "profile-stats" },
  body: JSON.stringify({ query }),
});
const { data, errors } = await res.json();
if (errors) throw new Error(JSON.stringify(errors));

const v = data.viewer;
const cal = v.contributionsCollection.contributionCalendar;
const days = cal.weeks.flatMap(w => w.contributionDays);
const active = days.filter(d => d.contributionCount > 0);
const last = active.at(-1)?.date ?? "—";

// Longest streak of consecutive active days
let streak = 0, best = 0;
for (const d of days) { streak = d.contributionCount > 0 ? streak + 1 : 0; best = Math.max(best, streak); }

const langs = {};
for (const r of v.repositories.nodes)
  for (const e of r.languages.edges) {
    const k = e.node.name;
    langs[k] ??= { size: 0, color: e.node.color || "#888" };
    langs[k].size += e.size;
  }
const total = Object.values(langs).reduce((a, l) => a + l.size, 0) || 1;
const top = Object.entries(langs).sort((a, b) => b[1].size - a[1].size).slice(0, 6);

const fmt = iso => iso === "—" ? iso : new Date(iso + "T00:00:00Z")
  .toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const W = 820, H = 220, barX = 32, barW = W - 64;
let x = barX;
const bar = top.map(([, l]) => {
  const w = (l.size / total) * barW;
  const r = `<rect x="${x.toFixed(1)}" y="128" width="${Math.max(w - 2, 1).toFixed(1)}" height="10" rx="3" fill="${l.color}"/>`;
  x += w; return r;
}).join("");

const legend = top.map(([name, l], i) => {
  const lx = barX + (i % 3) * 260, ly = 166 + Math.floor(i / 3) * 24;
  const pct = ((l.size / total) * 100).toFixed(1);
  return `<circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${l.color}"/>
  <text x="${lx + 18}" y="${ly}" class="t">${esc(name)} <tspan class="m">${pct}%</tspan></text>`;
}).join("");

const stat = (sx, value, label) =>
  `<text x="${sx}" y="72" class="v">${esc(value)}</text><text x="${sx}" y="94" class="m">${label}</text>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub activity: ${cal.totalContributions} contributions in the last year">
<style>
  .t{font:500 14px 'Segoe UI',Inter,system-ui,sans-serif;fill:#ecebe6}
  .m{font:400 13px 'Segoe UI',Inter,system-ui,sans-serif;fill:#9a9ca3}
  .v{font:600 30px 'Segoe UI',Inter,system-ui,sans-serif;fill:#ecebe6}
  .h{font:600 12px ui-monospace,Consolas,monospace;fill:#ffc312;letter-spacing:.08em}
</style>
<rect width="${W}" height="${H}" rx="14" fill="#0e0f12" stroke="#262931"/>
<text x="32" y="36" class="h">ACTIVITY · LAST 12 MONTHS</text>
${stat(32, cal.totalContributions, "contributions")}
${stat(232, active.length, "active days")}
${stat(432, best + (best === 1 ? " day" : " days"), "longest streak")}
${stat(632, fmt(last).replace(/ \d{4}$/, ""), "last active")}
<text x="32" y="118" class="h">LANGUAGES · ${v.repositories.totalCount} REPOS</text>
${bar}
${legend}
</svg>`;

writeFileSync(process.argv[2] ?? "stats.svg", svg);
console.log(`stats.svg: ${cal.totalContributions} contributions, ${active.length} active days, last ${last}`);
