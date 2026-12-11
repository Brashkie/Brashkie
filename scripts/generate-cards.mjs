// Genera las tarjetas SVG del perfil (proyectos + estadísticas) sin servicios externos.
// Uso:
//   GITHUB_TOKEN=xxx node scripts/generate-cards.mjs          -> datos en vivo desde la API de GitHub
//   node scripts/generate-cards.mjs --seed scripts/seed.json  -> datos locales (sin red)
// Cero dependencias. Requiere Node 18+.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const USER = "Brashkie";
const OUT_CARDS = "assets/cards";
const OUT_STATS = "assets";

// Repos que se muestran como tarjeta (deben coincidir con el README).
const REPOS = [
  "WinsiBot", "HepeinBaileys", "HepeinBot-PRO", "waproto", "module-data", "module-media",
  "signalis", "signalis-core", "signalis-noise", "signalis-codec", "signalis-storage",
  "kryx-core", "kryx-dsp", "kryx-codecs", "kryx-codecs-opus", "kryx-flac", "kryx-wav", "kryx-ogg",
  "ansimax", "strenor", "vekziun", "ws", "ultra-parquet-converter",
  "Cosxamix", "DataHarvest", "Sythrall", "ApexVision-Core", "Intellivium", "EntheviaX", "Avenix-Multi",
  "kebitx", "kebitx-craft", "Fabianus", "Bforthen",
];

const LANG_COLORS = {
  Rust: "#dea584", TypeScript: "#3178c6", JavaScript: "#f1e05a", Python: "#3572A5",
  Zig: "#ec915c", Go: "#00ADD8", C: "#555555", Ada: "#02f88c", Assembly: "#6E4C13", Fortran: "#4d41b1", "C++": "#f34b7d", HTML: "#e34c26",
  CSS: "#563d7c", PHP: "#4F5D95", Shell: "#89e051", Julia: "#a270ba", "C#": "#178600",
};

// Paleta oscura: título azul, descripción blanca.
const T = {
  bg: "#161b2e", border: "#2a3354", title: "#58a6ff", text: "#ffffff", meta: "#9aa6bd", icon: "#9aa6bd",
  font: "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif",
};

const ICON_REPO = "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z";
const ICON_STAR = "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Zm0 2.445L6.615 5.5a.75.75 0 0 1-.564.41l-3.097.45 2.24 2.184a.75.75 0 0 1 .216.664l-.528 3.084 2.769-1.456a.75.75 0 0 1 .698 0l2.77 1.456-.53-3.084a.75.75 0 0 1 .216-.664l2.24-2.183-3.096-.45a.75.75 0 0 1-.564-.41L8 2.694Z";
const ICON_FORK = "M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const stripEmoji = (s) => String(s || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n));

function wrap(text, max = 50, lines = 2) {
  const words = text.split(" ");
  const out = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      out.push(cur.trim());
      cur = w;
      if (out.length === lines) break;
    } else cur += " " + w;
  }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(" ").length > out.join(" ").length) {
    out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, "") + "…";
  }
  return out;
}

function repoCard(r) {
  const W = 400, H = 120;
  const desc = wrap(stripEmoji(r.description) || "Sin descripción");
  let x = 25;
  let footer = "";
  if (r.language) {
    footer += `<circle cx="${x + 6}" cy="96" r="6" fill="${LANG_COLORS[r.language] || "#8b949e"}"/>
    <text x="${x + 18}" y="100" class="meta">${esc(r.language)}</text>`;
    x += 18 + r.language.length * 7 + 16;
  }
  footer += `<svg x="${x}" y="88" width="16" height="16" viewBox="0 0 16 16"><path fill="${T.icon}" d="${ICON_STAR}"/></svg>
    <text x="${x + 21}" y="100" class="meta">${fmt(r.stars)}</text>`;
  x += 21 + fmt(r.stars).length * 7 + 18;
  footer += `<svg x="${x}" y="88" width="16" height="16" viewBox="0 0 16 16"><path fill="${T.icon}" d="${ICON_FORK}"/></svg>
    <text x="${x + 21}" y="100" class="meta">${fmt(r.forks)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(r.name)}">
  <title>${esc(r.name)}</title>
  <style>
    .title { font: 600 18px ${T.font}; fill: ${T.title}; }
    .desc { font: 400 13px ${T.font}; fill: ${T.text}; }
    .meta { font: 400 12px ${T.font}; fill: ${T.meta}; }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="${T.bg}" stroke="${T.border}"/>
  <svg x="25" y="22" width="16" height="16" viewBox="0 0 16 16"><path fill="${T.icon}" d="${ICON_REPO}"/></svg>
  <text x="50" y="36" class="title">${esc(r.name)}</text>
  ${desc.map((l, i) => `<text x="25" y="${62 + i * 17}" class="desc">${esc(l)}</text>`).join("\n  ")}
  ${footer}
</svg>
`;
}

function statsCard(s) {
  const W = 400, H = 190;
  const rows = [
    ["Repositorios públicos", s.repos],
    ["Estrellas totales", s.stars],
    ["Forks totales", s.forks],
    ["Seguidores", s.followers],
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Estadísticas de GitHub">
  <title>Estadísticas de GitHub</title>
  <style>
    .h { font: 600 18px ${T.font}; fill: ${T.title}; }
    .k { font: 400 14px ${T.font}; fill: ${T.meta}; }
    .v { font: 600 14px ${T.font}; fill: ${T.text}; }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="${T.bg}" stroke="${T.border}"/>
  <text x="25" y="38" class="h">Estadísticas de GitHub</text>
  ${rows.map(([k, v], i) => `<text x="25" y="${80 + i * 30}" class="k">${k}</text><text x="${W - 25}" y="${80 + i * 30}" text-anchor="end" class="v">${fmt(v)}</text>`).join("\n  ")}
</svg>
`;
}

function langsCard(langs) {
  const W = 400, H = 190;
  const top = langs.slice(0, 7);
  const total = top.reduce((a, [, n]) => a + n, 0) || 1;
  let bx = 25;
  const barW = W - 50;
  const bar = top.map(([l, n]) => {
    const w = (n / total) * barW;
    const seg = `<rect x="${bx}" y="54" width="${w}" height="8" fill="${LANG_COLORS[l] || "#8b949e"}"/>`;
    bx += w;
    return seg;
  }).join("");
  const items = top.map(([l, n], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 25 + col * 180, y = 90 + row * 27;
    return `<circle cx="${x + 5}" cy="${y - 4}" r="5" fill="${LANG_COLORS[l] || "#8b949e"}"/><text x="${x + 16}" y="${y}" class="k">${esc(l)} <tspan class="p">${((n / total) * 100).toFixed(1)}%</tspan></text>`;
  }).join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lenguajes más usados">
  <title>Lenguajes más usados</title>
  <style>
    .h { font: 600 18px ${T.font}; fill: ${T.title}; }
    .k { font: 400 13px ${T.font}; fill: ${T.text}; }
    .p { fill: ${T.meta}; }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="${T.bg}" stroke="${T.border}"/>
  <text x="25" y="38" class="h">Lenguajes más usados</text>
  <clipPath id="c"><rect x="25" y="54" width="${barW}" height="8" rx="4"/></clipPath>
  <g clip-path="url(#c)">${bar}</g>
  ${items}
</svg>
`;
}

async function gh(path) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "profile-cards" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return res.json();
}

async function loadLive() {
  const user = await gh(`/users/${USER}`);
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/users/${USER}/repos?per_page=100&page=${page}&type=owner`);
    all.push(...batch);
    if (batch.length < 100) break;
  }
  for (const r of all) {
    if (r.fork) continue;
    try { r.langs = await gh(`/repos/${USER}/${r.name}/languages`); } catch { r.langs = null; }
  }
  return {
    followers: user.followers,
    repos: all.map((r) => ({
      name: r.name, description: r.description, language: r.language,
      stars: r.stargazers_count, forks: r.forks_count, fork: r.fork, size: r.size, langs: r.langs,
    })),
  };
}

async function main() {
  const seedIdx = process.argv.indexOf("--seed");
  const data = seedIdx > -1
    ? JSON.parse(await readFile(process.argv[seedIdx + 1], "utf8"))
    : await loadLive();

  await mkdir(OUT_CARDS, { recursive: true });
  const byName = new Map(data.repos.map((r) => [r.name.toLowerCase(), r]));

  for (const name of REPOS) {
    const r = byName.get(name.toLowerCase()) || { name, description: "", language: null, stars: 0, forks: 0 };
    await writeFile(join(OUT_CARDS, `${name}.svg`), repoCard(r));
  }

  const own = data.repos.filter((r) => !r.fork);
  const stats = {
    repos: own.length,
    stars: own.reduce((a, r) => a + (r.stars || 0), 0),
    forks: own.reduce((a, r) => a + (r.forks || 0), 0),
    followers: data.followers || 0,
  };
  await writeFile(join(OUT_STATS, "stats.svg"), statsCard(stats));

  const count = {};
  for (const r of own) {
    // En vivo: bytes de código por lenguaje (API /languages). Sin red: lista de lenguajes del seed.
    if (r.langs && Object.keys(r.langs).length) {
      const tot = Object.values(r.langs).reduce((a, b) => a + b, 0);
      for (const [l, b] of Object.entries(r.langs)) count[l] = (count[l] || 0) + b / tot;
    } else if (Array.isArray(r.languages)) {
      for (const l of r.languages) count[l] = (count[l] || 0) + 1 / r.languages.length;
    } else if (r.language) count[r.language] = (count[r.language] || 0) + 1;
  }
  const langs = Object.entries(count).sort((a, b) => b[1] - a[1]);
  await writeFile(join(OUT_STATS, "langs.svg"), langsCard(langs));

  console.log(`OK: ${REPOS.length} tarjetas, stats y lenguajes generados.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
