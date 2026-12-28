import { h, icon, store, toast, stat, card, pageHead, empty, segmented, field, lineChart, barList, columns, dataTable, loadJson, download, toCsv, createApp, reveal, formats } from "./kit.js";
import { recordStage, erasStage, arcStage, fmt } from "./scenes.js";
import { score, label } from "./vader.js";

const data = await loadJson("data.json");
const songs = data.tracks.map((t, id) => ({ id, title: t[0], artist: t[1], year: t[2], score: t[3], arc: t[4].map((v) => v / 100), playlist: t[5], decade: Math.floor(t[2] / 10) * 10 }));
const tone = (v) => (v >= 0.05 ? "pos" : v <= -0.05 ? "neg" : "");
const decades = data.decades.map((d) => d.decade);
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const artists = [...songs.reduce((m, s) => m.set(s.artist, [...(m.get(s.artist) || []), s]), new Map())].map(([name, list]) => ({ name, list, score: mean(list.map((s) => s.score)) }));

const saved = () => new Set(store.get("liner.saved", []));
function star(s) {
  const b = h("button", { type: "button", "aria-pressed": String(saved().has(s.title + "|" + s.artist)), "aria-label": "Save " + s.title }, icon("star"));
  b.onclick = () => {
    const set = saved(), key = s.title + "|" + s.artist;
    set.has(key) ? set.delete(key) : set.add(key);
    store.set("liner.saved", [...set]);
    b.setAttribute("aria-pressed", String(set.has(key)));
    toast(set.has(key) ? `Saved “${s.title}” on this device` : `Removed “${s.title}”`);
  };
  return b;
}
const songCols = [
  { label: "Title", get: (s) => s.title, render: (s) => h("a", { href: "#/song/" + s.id }, s.title) },
  { label: "Artist", get: (s) => s.artist },
  { label: "Year", get: (s) => s.year, num: true },
  { label: "Score", get: (s) => s.score, num: true, cls: (s) => tone(s.score), render: (s) => fmt(s.score) },
  { label: "Saved", get: (s) => (saved().has(s.title + "|" + s.artist) ? "yes" : ""), render: star },
];
const songTable = (rows, extra = {}) => dataTable({ cols: songCols, rows, csvName: "songs.csv", searchLabel: "Search title or artist", onRow: (s) => (location.hash = "#/song/" + s.id), ...extra });
const songList = (list) => h("ul", { class: "list" }, list.map((s) => h("li", null, h("a", { href: "#/song/" + s.id }, `${s.title}, ${s.artist}`), h("span", { class: tone(s.score) }, fmt(s.score)))));
const stage = () => h("div", null);

let live = [];
const keep = (ctl) => (live.push(ctl), ctl);
const done = () => () => {
  live.forEach((c) => c.dispose());
  live = [];
};

function overview(root) {
  const el = stage();
  const by = [...songs].sort((a, b) => b.score - a.score);
  root.append(
    pageHead("Overview", "How the lyrics in this collection lean, at a glance.", h("a", { class: "btn primary", href: "#/analyzer" }, "Analyse lyrics")),
    h("div", { class: "stats" }, stat("Songs", songs.length), stat("Artists", artists.length), stat("Lean positive", (100 * data.labels.positive) / songs.length, "pct"), stat("Average score", mean(songs.map((s) => s.score)), "signed")),
    h("div", { class: "g-side" },
      card("The record", h("p", { class: "muted" }, "Click a pin to open its song."), el),
      card("Saved on this device", savedSummary())),
    h("div", { class: "g2" }, card("Brightest lyrics", songList(by.slice(0, 7))), card("Darkest lyrics", songList(by.slice(-7).reverse()))),
    card("Average score by decade", lineChart({ labels: decades.map((d) => d + "s"), series: [{ name: "Mean score", color: "var(--accent)", values: data.decades.map((d) => d.mean) }], band: { low: data.decades.map((d) => d.low), high: data.decades.map((d) => d.high) }, format: fmt, zero: true }),
      h("p", { class: "muted" }, "The shaded area is a 95% interval. It widens where a decade has few songs."))
  );
  keep(recordStage(el, data, { onPick: (i) => (location.hash = "#/song/" + i), spin: 0.05 }));
  return done();
}
function savedSummary() {
  const set = saved(), list = songs.filter((s) => set.has(s.title + "|" + s.artist));
  const runs = store.get("liner.analyses", []);
  if (!list.length && !runs.length) return empty("Nothing saved yet", "Star a song in the library or save an analysis and it shows up here.", h("a", { class: "btn", href: "#/library" }, "Browse the library"));
  return h("div", { class: "stack" }, list.length ? songList(list.slice(0, 6)) : null, h("p", { class: "muted" }, `Songs: ${list.length}. Analyses: ${runs.length}.`), h("a", { class: "btn", href: "#/saved" }, "Open saved"));
}

function library(root) {
  const decade = h("select", { "aria-label": "Decade" }, h("option", { value: "" }, "All decades"), decades.map((d) => h("option", { value: d }, d + "s")));
  const mood = h("select", { "aria-label": "Mood" }, h("option", { value: "" }, "Any mood"), ["positive", "neutral", "negative"].map((m) => h("option", { value: m }, m)));
  const table = songTable(songs, { filters: [{ control: decade, test: (s) => !decade.value || s.decade === +decade.value }, { control: mood, test: (s) => !mood.value || label(s.score) === mood.value }] });
  decade.onchange = mood.onchange = () => table.redraw();
  root.append(pageHead("Library", `${songs.length} songs. Scores run from −1 (negative) to +1 (positive).`), card(null, table));
}

function song(root, [id]) {
  const s = songs[+id];
  if (!s) return void root.append(empty("Song not found", "That link does not match a song in this collection.", h("a", { class: "btn primary", href: "#/library" }, "Go to the library")));
  const peers = songs.filter((x) => x.decade === s.decade);
  const below = peers.filter((x) => x.score < s.score).length / peers.length;
  const near = songs.filter((x) => x !== s).sort((a, b) => Math.abs(a.score - s.score) - Math.abs(b.score - s.score)).slice(0, 6);
  const share = (t) => (100 * s.arc.filter((v) => label(v) === t).length) / s.arc.length;
  const el = stage();
  root.append(
    pageHead(s.title, h("span", null, h("a", { href: "#/artist/" + encodeURIComponent(s.artist) }, s.artist), `, ${s.year}. From the playlist “${s.playlist}”.`), h("span", { class: "row" }, star(s), h("a", { class: "btn", href: "#/library" }, "Back to library"))),
    h("div", { class: "stats" }, stat("Score", s.score, "signed", label(s.score)), stat(`Brighter than, in the ${s.decade}s`, 100 * below, "pct"), stat("Positive lines", share("positive"), "pct"), stat("Negative lines", share("negative"), "pct")),
    card("Emotional arc", h("p", { class: "muted" }, "One column per lyric line, in order. Up is positive, down is negative."), el),
    h("div", { class: "g2" }, card("Running average", lineChart({ labels: s.arc.map((_, i) => i + 1), series: [{ name: "Average so far", color: "var(--accent)", values: s.arc.map((_, i) => mean(s.arc.slice(0, i + 1))) }], format: fmt, zero: true, height: 260 })), card("Songs with a similar score", songList(near)))
  );
  keep(arcStage(el, s.arc));
  return done();
}

function artistsView(root) {
  root.append(pageHead("Artists", "Average lyric score per artist."), card(null, dataTable({
    cols: [{ label: "Artist", get: (a) => a.name, render: (a) => h("a", { href: "#/artist/" + encodeURIComponent(a.name) }, a.name) }, { label: "Songs", get: (a) => a.list.length, num: true }, { label: "Average", get: (a) => a.score, num: true, cls: (a) => tone(a.score), render: (a) => fmt(a.score) }],
    rows: artists, sort: { i: 1, dir: -1 }, csvName: "artists.csv", searchLabel: "Search artists", onRow: (a) => (location.hash = "#/artist/" + encodeURIComponent(a.name)),
  })));
}
function artist(root, [name]) {
  const a = artists.find((x) => x.name === name);
  if (!a) return void root.append(empty("Artist not found", "No songs by that name.", h("a", { class: "btn primary", href: "#/artists" }, "All artists")));
  root.append(pageHead(a.name, `${a.list.length} song${a.list.length > 1 ? "s" : ""} in the collection.`, h("a", { class: "btn", href: "#/artists" }, "All artists")),
    h("div", { class: "stats" }, stat("Average score", a.score, "signed"), stat("Earliest year", Math.min(...a.list.map((s) => s.year)), "int"), stat("Songs", a.list.length)),
    card("Scores", barList(a.list.slice(0, 30).map((s) => ({ name: s.title, value: Math.abs(s.score), raw: s.score, id: s.id, color: s.score < 0 ? "var(--neg)" : "var(--pos)" })), { max: 1, format: () => "", onClick: (r) => (location.hash = "#/song/" + r.id) }), h("p", { class: "muted" }, "Bar length is strength, colour is direction.")),
    card("Songs", songTable(a.list)));
  root.querySelectorAll(".bar-value").forEach((n, i) => (n.textContent = fmt(a.list[i].score)));
}

function eras(root) {
  const el = stage();
  let a = 1980, b = 2020;
  const out = h("div", null);
  const pick = (value, set, name) => {
    const s = h("select", null, data.decades.map((d) => h("option", { value: d.decade }, d.decade + "s")));
    s.value = value;
    s.onchange = () => (set(+s.value), draw());
    return field(name, s);
  };
  function draw() {
    const [x, y] = [a, b].map((v) => data.decades.find((d) => d.decade === v));
    const gap = x.mean - y.mean, apart = x.low > y.high || y.low > x.high;
    const bins = (d) => {
      const list = songs.filter((s) => s.decade === d), edges = [-1, -0.2, -0.1, -0.05, 0.05, 0.1, 0.2, 1.01];
      const names = ["≤−.20", "−.15", "−.07", "neutral", ".07", ".15", "≥.20"];
      return names.map((n, i) => ({ name: n, value: (100 * list.filter((s) => s.score >= edges[i] && s.score < edges[i + 1]).length) / list.length, color: i < 3 ? "var(--neg)" : i > 3 ? "var(--pos)" : "var(--neu)" }));
    };
    out.replaceChildren(
      h("p", null, a === b ? "Pick two different decades to compare." : `The ${a}s average ${fmt(x.mean)} and the ${b}s ${fmt(y.mean)}, a gap of ${Math.abs(gap).toFixed(2)}. ${apart ? "Their 95% intervals do not overlap, so the gap is larger than sampling noise in this collection." : "Their 95% intervals overlap, so this collection cannot tell the two apart."}`),
      h("div", { class: "g2" }, [[a, x], [b, y]].map(([d, info]) => h("div", null, h("h3", null, `${d}s, ${info.songs} songs`), columns(bins(d), { format: formats.pct })))));
  }
  root.append(pageHead("Eras", "Compare decades and see the whole distribution."),
    card("Every decade at once", h("p", { class: "muted" }, "Each row is a decade, each column a score range, height the share of that decade's songs."), el),
    card("Head to head", h("div", { class: "fields" }, pick(a, (v) => (a = v), "First decade"), pick(b, (v) => (b = v), "Second decade")), h("div", { style: "height:14px" }), out));
  draw();
  keep(erasStage(el, data));
  return done();
}

let lexicon;
async function analyzer(root, [savedId]) {
  lexicon ||= await loadJson("lexicon.json");
  const runs = () => store.get("liner.analyses", []);
  const stored = runs().find((r) => r.id === savedId);
  const sample = "Morning light on the window\nI never felt so alive\nBut the road was long and lonely\nand nothing good survived\nStill we sing, we are not afraid\nthe best is yet to come!";
  const text = h("textarea", { rows: 10, "aria-label": "Lyrics, one line per row", placeholder: "Paste lyrics here, one line per row" });
  text.value = stored?.text || "";
  const title = h("input", { type: "text", placeholder: "Name this analysis", "aria-label": "Name", value: stored?.name || "" });
  const summary = h("div", { class: "stats" }), words = h("div", null), results = h("div", null), el = stage();
  let ctl, lines = [], timer;
  function run() {
    const raw = text.value.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 300);
    lines = raw.map((l) => ({ text: l, ...score(l, lexicon) }));
    results.hidden = !lines.length;
    if (!lines.length) return;
    const avg = mean(lines.map((l) => l.compound));
    summary.replaceChildren(stat("Song score", avg, "signed", label(avg)), stat("Lines", lines.length), stat("Positive lines", (100 * lines.filter((l) => l.compound >= 0.05).length) / lines.length, "pct"), stat("Negative lines", (100 * lines.filter((l) => l.compound <= -0.05).length) / lines.length, "pct"));
    const closer = songs.filter((s) => true).sort((x, y) => Math.abs(x.score - avg) - Math.abs(y.score - avg)).slice(0, 5);
    words.replaceChildren(h("div", { class: "g2" },
      card("Line by line", h("div", { class: "scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "Line"), h("th", null, "Words that counted"), h("th", { class: "num" }, "Score"))),
        h("tbody", null, lines.map((l, i) => h("tr", { style: `--i:${Math.min(i, 20)}` }, h("td", null, l.text), h("td", { class: "muted" }, l.hits.map((x) => `${x.word} ${fmt(x.value)}`).join(", ") || "none"), h("td", { class: "num " + tone(l.compound) }, fmt(l.compound)))))))),
      card("Songs that score like this", songList(closer))));
    reveal(results);
    if (ctl) ctl.set(lines.map((l) => l.compound));
    else ctl = keep(arcStage(el, lines.map((l) => l.compound)));
  }
  text.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(run, 350);
  };
  const file = h("input", { type: "file", accept: ".txt,.lrc,text/plain", "aria-label": "Open a text file", onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 100000) return toast("That file is too large. Keep it under 100 KB.");
    text.value = (await f.text()).replace(/\[[^\]]*\]/g, "");
    title.value ||= f.name.replace(/\.\w+$/, "");
    run();
  } });
  results.append(summary, card("Shape of the song", el), words);
  root.append(
    pageHead("Analyser", "Your text is scored in this browser and is never uploaded."),
    card(null, h("div", { class: "stack" }, text, h("div", { class: "row" }, title,
      h("button", { type: "button", class: "primary", onclick: () => {
        if (!lines.length) return toast("Add some lines first.");
        const list = runs(), name = title.value.trim() || lines[0].text.slice(0, 40);
        const entry = { id: stored?.id || Date.now().toString(36), name, text: text.value.slice(0, 20000), score: mean(lines.map((l) => l.compound)), lines: lines.length };
        store.set("liner.analyses", [entry, ...list.filter((r) => r.id !== entry.id)].slice(0, 50)) && toast("Saved on this device");
      } }, "Save analysis"),
      h("button", { type: "button", onclick: () => lines.length ? download("analysis.csv", toCsv([["line", "score"], ...lines.map((l) => [l.text, l.compound.toFixed(4)])])) : toast("Add some lines first.") }, icon("down"), "Export CSV"),
      h("button", { type: "button", onclick: () => ((text.value = sample), run()) }, "Add example text"), file))),
    results);
  run();
  return done();
}

function savedView(root) {
  const set = saved(), list = songs.filter((s) => set.has(s.title + "|" + s.artist)), runs = store.get("liner.analyses", []);
  root.append(pageHead("Saved", "Saved on this device."),
    card("Songs", list.length ? songTable(list) : empty("No saved songs", "Use the star on any song to keep it here.", h("a", { class: "btn", href: "#/library" }, "Browse the library"))),
    card("Analyses", runs.length ? h("ul", { class: "list" }, runs.map((r) => h("li", null, h("a", { href: "#/analyzer/" + r.id }, r.name), h("span", { class: "row" }, h("span", { class: tone(r.score) }, fmt(r.score)), h("button", { type: "button", "aria-label": "Delete " + r.name, onclick: (e) => {
      store.set("liner.analyses", store.get("liner.analyses", []).filter((x) => x.id !== r.id));
      e.target.closest("li").remove();
      toast("Analysis deleted");
    } }, "Delete"))))) : empty("No saved analyses", "Analyse some lyrics and press Save.", h("a", { class: "btn", href: "#/analyzer" }, "Open the analyser"))));
}

function method(root) {
  root.append(pageHead("Method", "How the scores are made and what they can and cannot say."),
    h("div", { class: "g2" },
      card("Pipeline", h("p", null, "Songs were collected from Spotify playlists and their lyrics from Genius. Duplicate title and artist pairs are removed. Each lyric line is scored with the VADER lexicon, and a song's score is the average of its lines."),
        h("p", null, `${data.wrong_matches} matched “lyrics” turned out to be book chapters or scripts longer than 8,000 characters. They are excluded.`)),
      card("Limits", h("p", null, "This is a playlist sample, not a chart history, and it leans heavily to recent songs. VADER was built for social media text, so irony, metaphor and slang are often missed. There are no human labels, so no accuracy against real feeling can be claimed."))),
    card("Can a model learn the labels?", h("p", { class: "muted" }, "Logistic regression trained to reproduce the lexicon label, 5-fold cross-validation. This measures agreement with VADER only."),
      h("div", { class: "scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "Features"), h("th", { class: "num" }, "Agreement"), h("th", { class: "num" }, "Macro F1"))),
        h("tbody", null, [...data.models.map((m) => [m.name, (100 * m.accuracy).toFixed(1) + "%", m.macro_f1.toFixed(2)]), ["Always guess the majority", (100 * data.baseline).toFixed(1) + "%", "–"]].map((r) => h("tr", null, h("td", null, r[0]), h("td", { class: "num" }, r[1]), h("td", { class: "num" }, r[2])))))),
      h("p", { class: "muted" }, "Bag of words and bigrams do no better than guessing the majority. TF-IDF is slightly ahead.")),
    card("Corrections made to the study", h("ul", null, [
      "Stop-word removal had deleted “not”, “no” and “don't” before scoring, which flips negated phrases.",
      "Each song was scored as one block of text, which pushes long lyrics to the extremes.",
      "A “word level” step did nothing, so it was really a per-song analysis.",
      "A confusion matrix titled bag of words showed the bigram network.",
      "The same song was counted once per playlist it appeared on.",
      "No comparison across eras was ever computed.",
    ].map((t) => h("li", null, t)))));
}

createApp({
  name: "Liner Notes",
  prefix: "liner",
  mark: () => h("svg", { viewBox: "0 0 32 32" }, h("circle", { cx: 16, cy: 16, r: 15, fill: "#181412", stroke: "#8a7f70" }), h("circle", { cx: 16, cy: 16, r: 5, fill: "#b4341d" })),
  nav: [
    { path: "overview", label: "Overview", icon: "home" },
    { group: "Collection" },
    { path: "library", label: "Library", icon: "list" },
    { path: "artists", label: "Artists", icon: "user" },
    { path: "eras", label: "Eras", icon: "chart" },
    { group: "Your work" },
    { path: "analyzer", label: "Analyser", icon: "edit" },
    { path: "saved", label: "Saved", icon: "star" },
    { group: "About" },
    { path: "method", label: "Method", icon: "info" },
  ],
  routes: { overview, library, song, artists: artistsView, artist, eras, analyzer, saved: savedView, method },
  search: () => [...songs.map((s) => ({ label: `${s.title}, ${s.artist}`, hint: "Song", run: () => (location.hash = "#/song/" + s.id) })), ...artists.map((a) => ({ label: a.name, hint: "Artist", run: () => (location.hash = "#/artist/" + encodeURIComponent(a.name)) }))],
  notes: [
    { title: "Recent songs dominate", text: "Nearly half of the songs are from the 2020s. Older decades have wide uncertainty.", path: "eras" },
    { title: `${data.wrong_matches} non-songs removed`, text: "Some lyric matches were book chapters and scripts. They no longer count.", path: "method" },
    { title: "Lexicon scores", text: "A score reflects the words used, not how the music sounds or what the writer meant.", path: "method" },
  ],
});
