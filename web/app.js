import { mountStage } from "./stage.js";
import { score, label } from "./vader.js";

const $ = (s) => document.querySelector(s);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const row = (cells, tag = "td") => {
  const tr = el("tr");
  cells.forEach((c) => tr.append(c instanceof Node ? c : el(tag, c)));
  return tr;
};
const fmt = (v) => (v > 0 ? "+" : "") + v.toFixed(2);
const tone = (v) => (v >= 0.05 ? "s-pos" : v <= -0.05 ? "s-neg" : "");

let data;
try {
  const r = await fetch("data.json");
  if (!r.ok) throw new Error(r.status);
  data = await r.json();
} catch (e) {
  $("#figures").replaceChildren(el("div", "The results file could not be loaded. Serve this folder over HTTP and reload.", "err"));
  throw e;
}

const pct = (a, b) => Math.round((100 * a) / b) + "%";
$("#figures").replaceChildren(
  ...[
    ["Unique songs", data.songs],
    ["Lean positive", pct(data.labels.positive || 0, data.songs)],
    ["Lean negative", pct(data.labels.negative || 0, data.songs)],
    ["Labels that differ from the original method", pct(data.changed_by_stopword_removal, data.songs)],
  ].map(([k, v]) => {
    const d = el("div");
    d.append(el("dt", k), el("dd", String(v)));
    return d;
  })
);

$("#wrong").textContent = `${data.wrong_matches} matched "lyrics" were not songs at all (book chapters and scripts over 8,000 characters). They are excluded here.`;

// ---------- decade chart and table
function chart() {
  const d = data.decades, W = 560, H = 300, L = 44, B = 30, T = 12;
  const lo = Math.min(-0.05, ...d.map((x) => x.low)) - 0.02, hi = Math.max(...d.map((x) => x.high)) + 0.02;
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const x = (i) => L + ((i + 0.5) * (W - L)) / d.length;
  let s = "";
  const step = hi - lo > 0.6 ? 0.2 : 0.1;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step)
    s += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(1)}</text>`;
  s += `<line x1="${L}" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor"/>`;
  d.forEach((p, i) => {
    s += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(p.low)}" y2="${y(p.high)}" stroke="var(--line-strong)" stroke-width="6"/><circle cx="${x(i)}" cy="${y(p.mean)}" r="5" fill="${p.mean >= 0 ? "var(--pos)" : "var(--neg)"}"><title>${p.decade}s: ${fmt(p.mean)} from ${p.songs} songs</title></circle><text x="${x(i)}" y="${H - 10}" text-anchor="middle">${p.decade}s</text>`;
  });
  const svg = $("#decadeChart");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.style.minWidth = "420px";
  svg.innerHTML = s;
  $("#decadeTable").replaceChildren(
    row(["Decade", "Songs", "Mean", "Positive", "Negative"], "th"),
    ...d.map((p) => row([p.decade + "s", p.songs, fmt(p.mean), pct(p.positive, p.songs), pct(p.negative, p.songs)]))
  );
  const solid = d.filter((p) => p.songs >= 25);
  const top = solid.reduce((a, b) => (b.mean > a.mean ? b : a));
  const bottom = solid.reduce((a, b) => (b.mean < a.mean ? b : a));
  const overlap = top.low <= bottom.high;
  $("#finding").textContent = `Among decades with at least 25 songs, the ${top.decade}s score highest (${fmt(top.mean)}) and the ${bottom.decade}s lowest (${fmt(bottom.mean)}). Their intervals ${overlap ? "overlap, so this sample does not show a clear difference." : "do not overlap, so the gap is larger than sampling noise within this playlist sample."}`;
}
chart();

$("#models").replaceChildren(
  row(["Features", "Agreement", "Macro F1"], "th"),
  ...data.models.map((m) => row([m.name, (100 * m.accuracy).toFixed(1) + "%", m.macro_f1.toFixed(2)])),
  row(["Always guess the majority", (100 * data.baseline).toFixed(1) + "%", ""])
);

// ---------- song table
let shown = 25;
function filtered() {
  const q = $("#q").value.trim().toLowerCase();
  const by = { hi: (a, b) => b[3] - a[3], lo: (a, b) => a[3] - b[3], new: (a, b) => b[2] - a[2], old: (a, b) => a[2] - b[2], az: (a, b) => a[0].localeCompare(b[0]) }[$("#sort").value];
  return data.tracks.filter((t) => !q || (t[0] + " " + t[1]).toLowerCase().includes(q)).sort(by);
}
function table() {
  const list = filtered();
  $("#rows").replaceChildren(...list.slice(0, shown).map((t) => row([t[0], t[1], el("td", t[2], "num"), el("td", fmt(t[3]), "num " + tone(t[3]))])));
  if (!list.length) $("#rows").replaceChildren(row(["No song matches that search.", "", "", ""]));
  $("#count").textContent = `${list.length} of ${data.tracks.length} songs`;
  $("#more").hidden = shown >= list.length;
}
$("#q").addEventListener("input", () => ((shown = 25), table()));
$("#sort").addEventListener("change", () => ((shown = 25), table()));
$("#more").addEventListener("click", () => ((shown += 50), table()));
$("#csv").addEventListener("click", () => {
  const esc = (v) => `"${String(v).replace(/"/g, '""').replace(/^([=+@])/, "'$1")}"`;
  const csv = ["title,artist,year,score", ...filtered().map((t) => [esc(t[0]), esc(t[1]), t[2], t[3]].join(","))].join("\n");
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "lyric-sentiment.csv";
  a.click();
  URL.revokeObjectURL(a.href);
});
table();

// ---------- live scorer
let lexicon;
async function live() {
  lexicon ||= await (await fetch("lexicon.json")).json();
  const text = $("#line").value;
  if (!text.trim()) {
    $("#lineScore").textContent = "–";
    $("#lineLabel").textContent = "Type a line to score it.";
    $("#lineHits").replaceChildren();
    return;
  }
  const r = score(text, lexicon);
  $("#lineScore").textContent = fmt(r.compound);
  $("#lineLabel").textContent = "Reads as " + label(r.compound);
  $("#lineHits").replaceChildren(
    ...(r.hits.length ? [row(["Word", "Weight after context"], "th"), ...r.hits.map((h) => row([h.word, fmt(h.value)]))] : [row(["No word from the lexicon in this line."])])
  );
}
$("#line").addEventListener("input", live);
live();

// ---------- record
let focus = null, repaint = () => {};
const decades = data.decades.map((d) => d.decade);
["All", ...decades].forEach((d) => {
  const b = el("button", d === "All" ? "All" : d + "s");
  b.setAttribute("aria-pressed", String(d === "All"));
  b.addEventListener("click", () => {
    focus = d === "All" ? null : d;
    $("#decadeBtns").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    repaint();
    $("#stage").dispatchEvent(new Event("stage:refresh"));
  });
  $("#decadeBtns").append(b);
});

mountStage(
  $("#stage"),
  (THREE, scene) => {
    const R0 = 1.6, R1 = 6.4, band = (R1 - R0) / decades.length;
    const vinyl = new THREE.MeshStandardMaterial({ color: 0x1b1815, roughness: 0.38, metalness: 0.35 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R1 + 0.3, R1 + 0.3, 0.22, 128), vinyl);
    disc.position.y = -0.11;
    scene.add(disc);
    const groove = new THREE.MeshBasicMaterial({ color: 0x3a342d });
    for (let r = R0; r <= R1 + 0.01; r += band / 5) {
      const edge = Math.abs((r - R0) / band - Math.round((r - R0) / band)) < 0.01;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, edge ? 0.02 : 0.006, 6, 160), edge ? new THREE.MeshBasicMaterial({ color: 0x776d5f }) : groove);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.005;
      scene.add(ring);
    }
    const centre = new THREE.Mesh(new THREE.CylinderGeometry(R0 - 0.2, R0 - 0.2, 0.05, 64), new THREE.MeshStandardMaterial({ color: 0xb8321c, roughness: 0.7 }));
    centre.position.y = 0.02;
    scene.add(centre);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 24), new THREE.MeshStandardMaterial({ color: 0xd8d2c6, metalness: 0.8, roughness: 0.3 }));
    spindle.position.y = 0.2;
    scene.add(spindle);

    const n = data.tracks.length;
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.6 }), n);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.45 }), n);
    scene.add(stems, heads);
    const seen = {};
    const spots = data.tracks.map((t) => {
      const dec = Math.floor(t[2] / 10) * 10, i = decades.indexOf(dec);
      const k = (seen[dec] = (seen[dec] || 0) + 1);
      const spread = (k * 0.618034) % 1;
      const radius = R0 + band * i + band * (0.1 + 0.8 * ((k * 0.754877) % 1));
      const a = spread * Math.PI * 2;
      return { x: Math.cos(a) * radius, z: Math.sin(a) * radius, h: 0.12 + Math.abs(t[3]) * 2.6, dec, t };
    });
    const colors = { p: new THREE.Color(0x3fa579), n: new THREE.Color(0xe0533a), u: new THREE.Color(0xb6ae9f), dim: new THREE.Color(0x4a443c) };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    repaint = () => {
      spots.forEach((p, i) => {
        const on = focus === null || p.dec === focus;
        const h = on ? p.h : 0.05;
        const c = !on ? colors.dim : p.t[3] >= 0.05 ? colors.p : p.t[3] <= -0.05 ? colors.n : colors.u;
        stems.setMatrixAt(i, m.compose(v.set(p.x, h / 2, p.z), q, s.set(1, h, 1)));
        heads.setMatrixAt(i, m.compose(v.set(p.x, h, p.z), q, s.set(1, 1, 1)));
        stems.setColorAt(i, c);
        heads.setColorAt(i, c);
      });
      for (const mesh of [stems, heads]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    };
    repaint();
    return {
      pickables: () => [heads],
      describe: (hit) => {
        const t = spots[hit.instanceId].t;
        return `${t[0]}\n${t[1]}, ${t[2]}\nscore ${fmt(t[3])}`;
      },
    };
  },
  { dist: 21, pitch: 0.7, yaw: 0.5, spin: 0.08, fit: 1.5, target: [0, -0.3, 0.9], label: "Vinyl record with one pin per song" }
);
