import { h, icon, store, toast, stat, card, pageHead, empty, segmented, field, lineChart, barList, columns, dataTable, loadJson, download, toCsv, createApp, reveal } from "./kit.js";
import { recordStage, crateStage, arcStage, fmt, TONE } from "./scenes.js";
import { score, label } from "./vader.js";
import { mean, interval, permutation, arrange, parseLyrics, bySection, robustness, wordUse } from "./stats.js";

await document.fonts?.load('800 40px "Archivo"').catch(() => {}); // sleeve and label art is drawn with it
const data = await loadJson("data.json");
const songs = data.tracks.map((t, id) => ({ id, title: t[0], artist: t[1], year: t[2], score: t[3], arc: t[4].map((v) => v / 100), playlist: t[5], sections: t[6] || [], words: t[7] || [], once: t[8]?.[0] ?? t[3], noLike: t[8]?.[1] ?? t[3], decade: Math.floor(t[2] / 10) * 10 }));
const tone = (v) => (v >= 0.05 ? "pos" : v <= -0.05 ? "neg" : "");
const decades = data.decades.map((d) => d.decade);
const playlists = [...new Set(songs.map((s) => s.playlist))].sort();
const keyOf = (s) => s.title + "|" + s.artist;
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
      card("The record", h("p", { class: "muted" }, "Click a pin to open its song. Switch “Show the songs” off and the arm moves onto the record."), el),
      card("Saved on this device", savedSummary())),
    h("div", { class: "g2" }, card("Brightest lyrics", songList(by.slice(0, 7))), card("Darkest lyrics", songList(by.slice(-7).reverse()))),
    card("Average score by decade", lineChart({ labels: decades.map((d) => d + "s"), series: [{ name: "Mean score", color: "var(--accent)", values: data.decades.map((d) => d.mean) }], band: { low: data.decades.map((d) => d.low), high: data.decades.map((d) => d.high) }, format: fmt, zero: true }),
      h("p", { class: "muted" }, "The shaded area is a 95% interval. It widens where a decade has few songs."))
  );
  keep(recordStage(el, data, { onPick: (i) => (location.hash = "#/song/" + i), dist: 31 }));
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
  const playlist = h("select", { "aria-label": "Playlist" }, h("option", { value: "" }, "All playlists"), playlists.map((n) => h("option", { value: n }, n)));
  const table = songTable(songs, { filters: [{ control: playlist, test: (s) => !playlist.value || s.playlist === playlist.value }, { control: decade, test: (s) => !decade.value || s.decade === +decade.value }, { control: mood, test: (s) => !mood.value || label(s.score) === mood.value }] });
  playlist.onchange = decade.onchange = mood.onchange = () => table.redraw();
  root.append(pageHead("Library", `${songs.length} songs. Scores run from −1 (negative) to +1 (positive).`,
    h("button", { type: "button", onclick: () => (location.hash = "#/song/" + Math.floor(Math.random() * songs.length)) }, "Surprise me")), card(null, table));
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
    pageHead(s.title, h("span", null, h("a", { href: "#/artist/" + encodeURIComponent(s.artist) }, s.artist), `, ${s.year}. From the playlist “${s.playlist}”.`), h("span", { class: "row" }, star(s), h("a", { class: "btn", href: "#/compare/" + s.id }, "Compare"), h("button", { type: "button", onclick: () => addToSet(s) }, icon("plus"), "Add to setlist"), h("a", { class: "btn", href: "#/library" }, "Library"))),
    h("div", { class: "stats" }, stat("Score", s.score, "signed", label(s.score)), stat(`Brighter than, in the ${s.decade}s`, 100 * below, "pct"), stat("Positive lines", share("positive"), "pct"), stat("Negative lines", share("negative"), "pct")),
    card("Emotional arc", h("p", { class: "muted" }, "One bar per lyric line, in order. Up is positive, down is negative."), el),
    sectionCard(s.arc, s.sections),
    wordsCard(s),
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

const signed = (v) => h("span", { class: tone(v) }, fmt(v));
const scoresOf = (list) => list.map((s) => s.score);

function sectionCard(scores, sections) {
  const parts = bySection(scores, sections);
  if (parts.length < 2) return null;
  return card("Verse against chorus", h("p", { class: "muted" }, "Average line score of each marked part of the song."),
    h("div", { class: "parts" }, parts.map((p) => h("div", { class: "part" },
      h("span", null, p.name[0].toUpperCase() + p.name.slice(1)), h("strong", { class: tone(p.score) }, fmt(p.score)), h("small", { class: "muted" }, `${p.lines} lines`)))));
}

// One dot per song along the score axis, with the mean and its 95% interval.
function dotStrips(groups) {
  const W = 760, ROW = 74, L = 92, R = 14, lo = -0.5, hi = 0.6, H = groups.length * ROW + 30;
  const x = (v) => L + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - L - R);
  const svg = h("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart strips", role: "img", "aria-label": "Every song's score, by group" });
  for (const v of [-0.4, -0.2, 0, 0.2, 0.4]) svg.append(h("line", { class: "gridline", x1: x(v), x2: x(v), y1: 0, y2: H - 22 }), h("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, fmt(v)));
  groups.forEach((g, i) => {
    const mid = i * ROW + ROW / 2, columns = new Map();
    for (const s of [...g.list].sort((a, b) => a.score - b.score)) {
      const cx = Math.round(x(s.score) / 6) * 6, k = columns.get(cx) || 0;
      columns.set(cx, k + 1);
      const cy = mid + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.min(5.4, (ROW - 8) / Math.max(1, g.list.length / 9));
      const dot = h("circle", { cx, cy, r: 2.7, fill: s.score >= 0.05 ? "var(--pos)" : s.score <= -0.05 ? "var(--neg)" : "var(--neu)", class: "song-dot" }, h("title", null, `${s.title}, ${s.artist}: ${fmt(s.score)}`));
      dot.addEventListener("click", () => (location.hash = "#/song/" + s.id));
      svg.append(dot);
    }
    svg.append(h("text", { x: 0, y: mid - 3, class: "strong" }, g.name), h("text", { x: 0, y: mid + 13 }, `${g.list.length} songs`));
    if (g.list.length) {
      const [a, b] = g.ci;
      svg.append(h("line", { class: "ci", x1: x(a), x2: x(b), y1: mid + 29, y2: mid + 29 }), h("line", { class: "ci-mean", x1: x(mean(scoresOf(g.list))), x2: x(mean(scoresOf(g.list))), y1: mid + 22, y2: mid + 36 }));
    }
  });
  return h("div", { class: "scroll" }, svg);
}

function eras(root, [preset]) {
  let a = 1980, b = 2020, within = "", picked = decades.includes(+preset) ? +preset : 1980;
  const el = stage(), detail = h("div", null), out = h("div", { "aria-live": "polite" });
  const pool = () => (within ? songs.filter((s) => s.playlist === within) : songs);
  const info = (d) => {
    const list = songs.filter((s) => s.decade === d), row = data.decades.find((x) => x.decade === d);
    const by = [...list].sort((x, y) => y.score - x.score);
    const from = [...list.reduce((m, s) => m.set(s.playlist, (m.get(s.playlist) || 0) + 1), new Map())].sort((x, y) => y[1] - x[1]);
    detail.replaceChildren(
      h("div", { class: "stats" }, stat(`${d}s songs`, list.length), stat("Mean score", row.mean, "signed", `95% interval ${fmt(row.low)} to ${fmt(row.high)}`), stat("Lean positive", (100 * row.positive) / list.length, "pct"), stat("Lean negative", (100 * row.negative) / list.length, "pct")),
      h("p", { class: "note" }, `Where they come from: ${from.map(([n, c]) => `${n} (${c})`).join(", ")}.${from[0][1] / list.length > 0.85 ? ` Almost all from one playlist, so this decade's figure describes that playlist's choice of songs.` : ""}`),
      h("div", { class: "g2" }, card("Brightest", songList(by.slice(0, 5))), card("Darkest", songList(by.slice(-5).reverse()))));
    reveal(detail);
  };
  const pick = (options, value, set, name) => {
    const s = h("select", null, options.map(([v, text]) => h("option", { value: v }, text)));
    s.value = value;
    s.onchange = () => (set(s.value), draw());
    return field(name, s);
  };
  const decadeOptions = decades.map((d) => [d, d + "s"]);
  const usable = playlists.filter((n) => new Set(songs.filter((s) => s.playlist === n).map((s) => s.decade)).size > 1);
  function draw() {
    const groups = [a, b].map((d) => {
      const list = pool().filter((s) => s.decade === d);
      return { name: d + "s", decade: d, list, ci: interval(scoresOf(list)) };
    });
    const [x, y] = groups;
    let verdict;
    if (a === b) verdict = "Pick two different decades to compare.";
    else if (x.list.length < 5 || y.list.length < 5) verdict = `There are ${x.list.length} and ${y.list.length} songs here. That is too few to compare.`;
    else {
      const p = permutation(scoresOf(x.list), scoresOf(y.list));
      verdict = `${x.name} average ${fmt(mean(scoresOf(x.list)))}, ${y.name} ${fmt(mean(scoresOf(y.list)))}: a gap of ${Math.abs(mean(scoresOf(x.list)) - mean(scoresOf(y.list))).toFixed(2)}. Permutation test p ${p < 0.001 ? "below 0.001" : "= " + p.toFixed(3)}. ${p < 0.05 ? "A gap this size would be unusual if the decade labels made no difference." : "A gap this size turns up often by chance, so this collection does not show a difference."}`;
    }
    out.replaceChildren(h("p", { class: "verdict" }, verdict), dotStrips(groups),
      h("p", { class: "muted" }, "The bar under each row is the 95% bootstrap interval of the mean. Comparing many pairs raises the chance of one passing by luck."));
  }
  root.append(pageHead("Decades", "Flip through the sleeves, then test whether two decades really differ."),
    card("Choose a sleeve", h("p", { class: "muted" }, "Every dot on a sleeve is one song. Click a sleeve to pull the record out."), el),
    detail,
    card("Head to head", h("div", { class: "fields" },
      pick(decadeOptions, a, (v) => (a = +v), "First decade"),
      pick(decadeOptions, b, (v) => (b = +v), "Second decade"),
      pick([["", "Whole collection"], ...usable.map((n) => [n, "Only " + n])], within, (v) => (within = v), "Like for like")),
      h("p", { class: "muted" }, "Decade and playlist are tangled in this data. Restricting both sides to one playlist removes that difference."), out),
    robustCard());
  info(picked);
  draw();
  keep(crateStage(el, data, { selected: picked, onPick: (d) => ((picked = d), crate.select(d), info(d)) }));
  const crate = live.at(-1);
  return done();
}

function playlistsView(root) {
  const rows = playlists.map((name) => {
    const list = songs.filter((s) => s.playlist === name);
    return { name, list, score: mean(scoresOf(list)), ci: interval(scoresOf(list)), neg: (100 * list.filter((s) => s.score <= -0.05).length) / list.length };
  });
  const max = Math.max(...rows.flatMap((r) => decades.map((d) => r.list.filter((s) => s.decade === d).length)));
  root.append(pageHead("Playlists", "Where the songs came from, and why that matters for any claim about decades."),
    card("Which decades each playlist supplies", h("p", { class: "muted" }, "Number of scored songs. A decade fed by a single playlist cannot be told apart from that playlist."),
      h("div", { class: "scroll" }, h("table", { class: "matrix" }, h("thead", null, h("tr", null, h("th", null, "Playlist"), decades.map((d) => h("th", { class: "num" }, d + "s")))),
        h("tbody", null, rows.map((r) => h("tr", null, h("td", null, r.name), decades.map((d) => {
          const n = r.list.filter((s) => s.decade === d).length;
          return h("td", { class: "num", style: n ? `background:rgba(166,138,0,${(0.14 + 0.66 * Math.sqrt(n / max)).toFixed(2)})` : null }, n ? String(n) : "·");
        }))))))),
    card("Score by playlist", dataTable({
      cols: [{ label: "Playlist", get: (r) => r.name }, { label: "Songs", get: (r) => r.list.length, num: true }, { label: "Mean score", get: (r) => r.score, num: true, render: (r) => signed(r.score) },
        { label: "95% interval", get: (r) => `${fmt(r.ci[0])} to ${fmt(r.ci[1])}` }, { label: "Lean negative", get: (r) => r.neg, num: true, render: (r) => Math.round(r.neg) + "%" }],
      rows, sort: { i: 2, dir: -1 }, csvName: "playlists.csv", searchLabel: "Search playlists",
    })));
}

// Does the ranking of decades survive a different scoring choice?
function robustCard() {
  const rows = robustness(songs, decades);
  const wins = rows.filter((r) => r.top === rows[0].top).length;
  return card("Does the result survive another method?",
    h("p", { class: "verdict" }, `The ${rows[0].top}s come out highest under ${wins} of ${rows.length} scoring choices.`),
    h("div", { class: "scroll" }, h("table", { class: "matrix" }, h("thead", null, h("tr", null, h("th", null, "How a song is scored"), decades.map((d) => h("th", { class: "num" }, d + "s")))),
      h("tbody", null, rows.map((r) => h("tr", null, h("td", null, r.name), r.values.map((v, i) => h("td", { class: "num" + (decades[i] === r.top ? " best" : "") }, fmt(v)))))))),
    h("p", { class: "muted" }, "Each cell is the average over that decade's songs; the highest in each row is marked. This checks the method, not the playlist mix."));
}

function wordsCard(s) {
  if (!s.words.length) return null;
  return card("Words that moved this song", h("p", { class: "muted" }, "The sentiment words that weigh most, with how often each is sung. Negation such as “not good” is not shown here."),
    h("div", { class: "row" }, s.words.map(([w, n, v]) => h("a", { class: "tag " + tone(v), href: "#/words/" + w }, `${w} ×${n} (${fmt(v)})`))));
}

function wordsView(root, [word]) {
  const all = wordUse(songs);
  const share = (w, list) => (100 * w.songs.filter((s) => list.includes(s)).length) / list.length;
  const byDecade = decades.map((d) => songs.filter((s) => s.decade === d));
  const chosen = all.find((w) => w.word === word);
  if (word && !chosen) root.append(empty("Word not found", "That word is not among the listed sentiment words.", h("a", { class: "btn primary", href: "#/words" }, "All words")));
  if (chosen) {
    return void root.append(pageHead(`“${chosen.word}”`, `Scores ${fmt(chosen.value)} in the VADER lexicon. Among the heaviest words in ${chosen.songs.length} of ${songs.length} songs.`, h("a", { class: "btn", href: "#/words" }, "All words")),
      card("Share of each decade's songs", barList(decades.map((d, i) => ({ name: d + "s", value: share(chosen, byDecade[i]), color: chosen.value < 0 ? "var(--neg)" : "var(--pos)" })), { max: 100, format: (v) => Math.round(v) + "%" })),
      card("Songs", songTable(chosen.songs)));
  }
  if (word) return;
  root.append(pageHead("Words", "Which sentiment words the scores are built from."),
    card("Read this first", h("p", null, "VADER scores a word wherever it appears. “Like” counts as positive even when it means “similar to”, and it is the most frequent scoring word here. The decades page shows what happens without it.")),
    card("Most used, by decade", h("p", { class: "muted" }, "Share of a decade's songs where the word is among the twelve heaviest. Swear words and slurs are counted in scores but not listed."),
      dataTable({
        cols: [{ label: "Word", get: (w) => w.word, render: (w) => h("a", { href: "#/words/" + w.word }, w.word) }, { label: "Value", get: (w) => w.value, num: true, render: (w) => signed(w.value) },
          { label: "Songs", get: (w) => w.songs.length, num: true },
          ...decades.map((d, i) => ({ label: d + "s", get: (w) => Math.round(share(w, byDecade[i])), num: true, render: (w) => Math.round(share(w, byDecade[i])) + "%" }))],
        rows: all.filter((w) => w.songs.length > 2), sort: { i: 2, dir: -1 }, csvName: "words.csv", searchLabel: "Search words", onRow: (w) => (location.hash = "#/words/" + w.word),
      })));
}

const songName = (s) => `${s.title}, ${s.artist} (${s.year})`;
function songPicker(label, value, onPick) {
  const id = "songs-" + label.replace(/\W/g, "");
  const input = h("input", { type: "text", list: id, value: value ? songName(value) : "", placeholder: "Type a title or artist" });
  input.onchange = () => {
    const q = input.value.trim().toLowerCase();
    const found = songs.find((s) => songName(s).toLowerCase() === q) || (q && songs.find((s) => songName(s).toLowerCase().includes(q)));
    if (found) onPick(found), (input.value = songName(found));
    else if (q) toast("No song matches that.");
  };
  return h("div", null, field(label, input), h("datalist", { id }, songs.map((s) => h("option", { value: songName(s) }))));
}

function compare(root, [first, second]) {
  const byScore = [...songs].sort((x, y) => y.score - x.score);
  let a = songs[first] || byScore[0], b = songs[second] || byScore.at(-1);
  const out = h("div", null);
  const at = (arc, k) => arc[Math.min(arc.length - 1, Math.floor((k / 20) * arc.length))];
  // Running average sampled at 21 points, so songs of different lengths line up.
  const curve = (s) => Array.from({ length: 21 }, (_, k) => mean(s.arc.slice(0, Math.max(1, Math.round((k / 20) * s.arc.length)))));
  function draw() {
    const rows = [["Year", a.year, b.year], ["Score", signed(a.score), signed(b.score)], ["Lyric lines", a.arc.length, b.arc.length],
      ...[["Positive lines", (v) => v >= 0.05], ["Negative lines", (v) => v <= -0.05]].map(([n, t]) => [n, ...[a, b].map((s) => Math.round((100 * s.arc.filter(t).length) / s.arc.length) + "%")]),
      ["Strongest positive line", signed(Math.max(...a.arc)), signed(Math.max(...b.arc))], ["Strongest negative line", signed(Math.min(...a.arc)), signed(Math.min(...b.arc))],
      ["Ends", signed(at(a.arc, 20)), signed(at(b.arc, 20))]];
    out.replaceChildren(
      card("Side by side", h("div", { class: "scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", null, ""), [a, b].map((s) => h("th", null, h("a", { href: "#/song/" + s.id }, s.title))))),
        h("tbody", null, rows.map((r) => h("tr", null, h("td", { class: "muted" }, r[0]), h("td", null, r[1]), h("td", null, r[2]))))))),
      card("How the mood builds", h("p", { class: "muted" }, "Running average from the first line to the last. Solid is the first song, dashed the second."),
        lineChart({ labels: Array.from({ length: 21 }, (_, k) => k * 5 + "%"), series: [{ name: a.title, color: "var(--pos)", values: curve(a) }, { name: b.title, color: "var(--neg)", values: curve(b), dash: true }], format: fmt, zero: true })));
    reveal(out);
  }
  root.append(pageHead("Compare songs", "Put two lyric arcs next to each other."),
    card(null, h("div", { class: "g2 flat" }, songPicker("First song", a, (s) => ((a = s), draw())), songPicker("Second song", b, (s) => ((b = s), draw())))), out);
  draw();
}

const sets = () => store.get("liner.sets", []);
const draft = () => store.get("liner.draft", []);
const songsFor = (keys) => keys.map((k) => songs.find((s) => keyOf(s) === k)).filter(Boolean);
function addToSet(s) {
  const keys = draft();
  if (keys.includes(keyOf(s))) return toast("Already in the setlist.");
  if (keys.length >= 40) return toast("A setlist holds 40 songs.");
  store.set("liner.draft", [...keys, keyOf(s)]) && toast(`Added “${s.title}” to the setlist`);
}

function setlist(root, [shared]) {
  if (shared) {
    const list = shared.split(".").map((i) => songs[+i]).filter(Boolean).slice(0, 40);
    if (list.length && (!draft().length || confirm("Replace the setlist you are editing with the shared one?"))) store.set("liner.draft", list.map(keyOf));
    history.replaceState(null, "", "#/setlist");
  }
  const body = h("div", null), name = h("input", { type: "text", placeholder: "Name this setlist", "aria-label": "Setlist name", maxlength: 60 });
  const put = (list) => (store.set("liner.draft", list.map(keyOf)), draw());
  function draw() {
    const list = songsFor(draft());
    if (!list.length) return body.replaceChildren(empty("The setlist is empty", "Add songs with the box above, or from any song page.", h("button", { type: "button", onclick: () => put([...songs].sort(() => Math.random() - 0.5).slice(0, 10)) }, "Start with ten random songs")));
    const move = (i, by) => {
      const next = [...list];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      put(next);
    };
    body.replaceChildren(
      h("div", { class: "stats" }, stat("Songs", list.length), stat("Mean score", mean(scoresOf(list)), "signed"), stat("Years", Math.max(...list.map((s) => s.year)) - Math.min(...list.map((s) => s.year)), "int", `${Math.min(...list.map((s) => s.year))} to ${Math.max(...list.map((s) => s.year))}`), stat("Biggest jump", Math.max(0, ...list.slice(1).map((s, i) => Math.abs(s.score - list[i].score))), "dec2", "between neighbours")),
      card("Mood across the set", lineChart({ labels: list.map((_, i) => i + 1), series: [{ name: "Score", color: "var(--accent-ink)", values: scoresOf(list) }], format: fmt, zero: true, height: 250 })),
      card("Running order",
        h("div", { class: "row tools" }, h("span", { class: "muted" }, "Arrange:"), [["rise", "Build up"], ["fall", "Wind down"], ["peak", "Peak in the middle"]].map(([k, t]) => h("button", { type: "button", onclick: () => put(arrange(list, k)) }, t))),
        h("ol", { class: "order" }, list.map((s, i) => h("li", null, h("a", { href: "#/song/" + s.id }, `${s.title}, ${s.artist}`), signed(s.score),
          h("span", { class: "row" },
            h("button", { type: "button", "aria-label": `Move ${s.title} up`, disabled: i === 0, onclick: () => move(i, -1) }, "\u2191"),
            h("button", { type: "button", "aria-label": `Move ${s.title} down`, disabled: i === list.length - 1, onclick: () => move(i, 1) }, "\u2193"),
            h("button", { type: "button", "aria-label": `Remove ${s.title}`, onclick: () => put(list.filter((x) => x !== s)) }, "\u00d7"))))),
        h("div", { class: "row tools" }, name,
          h("button", { type: "button", class: "primary", onclick: () => {
            const n = name.value.trim();
            if (!n) return toast("Give the setlist a name first.");
            store.set("liner.sets", [{ name: n, keys: list.map(keyOf) }, ...sets().filter((x) => x.name !== n)].slice(0, 30)) && (toast("Saved on this device"), draw());
          } }, "Save"),
          h("button", { type: "button", onclick: async () => {
            const url = location.href.split("#")[0] + "#/setlist/" + list.map((s) => s.id).join(".");
            try {
              await navigator.clipboard.writeText(url);
              toast("Link copied");
            } catch {
              prompt("Copy this link", url);
            }
          } }, "Copy share link"),
          h("button", { type: "button", onclick: () => download("setlist.csv", toCsv([["position", "title", "artist", "year", "score"], ...list.map((s, i) => [i + 1, s.title, s.artist, s.year, s.score])])) }, icon("down"), "CSV"),
          h("button", { type: "button", onclick: () => put([]) }, "Empty"))),
      sets().length ? card("Saved setlists", h("ul", { class: "list" }, sets().map((x) => h("li", null, h("span", null, `${x.name} (${x.keys.length})`), h("span", { class: "row" },
        h("button", { type: "button", onclick: () => ((name.value = x.name), put(songsFor(x.keys))) }, "Open"),
        h("button", { type: "button", "aria-label": "Delete " + x.name, onclick: () => (store.set("liner.sets", sets().filter((y) => y.name !== x.name)), draw()) }, "Delete")))))) : null);
    reveal(body);
  }
  const picker = songPicker("Add a song", null, (s) => {
    addToSet(s);
    picker.querySelector("input").value = "";
    setTimeout(() => ((picker.querySelector("input").value = ""), draw()));
  });
  root.append(pageHead("Setlists", "Order songs by the mood of their words."), card(null, picker), body);
  draw();
}

function dataCheck(root) {
  const rows = data.excluded.map((e) => ({ title: e[0], artist: e[1], year: e[2], playlist: e[3], reason: e[4], found: e[5] }));
  const count = (r) => rows.filter((x) => x.reason === r).length;
  root.append(pageHead("Data check", "Songs left out of every figure, and why."),
    h("div", { class: "stats" }, stat("Scored", data.songs), stat("Left out", rows.length), ...[...new Set(rows.map((r) => r.reason))].map((r) => stat(r, count(r)))),
    card(null, dataTable({
      cols: [{ label: "Song", get: (r) => r.title }, { label: "Artist", get: (r) => r.artist }, { label: "Playlist", get: (r) => r.playlist }, { label: "Reason", get: (r) => r.reason }, { label: "Title on the fetched page", get: (r) => r.found }],
      rows, csvName: "excluded-songs.csv", searchLabel: "Search excluded songs",
    })),
    card("Also worth knowing", h("ul", null,
      h("li", null, "Every lyrics file carried the page's own “You might also like” line. It was being scored as a positive lyric, and is now removed."),
      h("li", null, "“Peaceful Piano” is an instrumental playlist, yet its tracks had been given text from other songs and books. None of them is scored now."),
      h("li", null, "Release years come from Spotify, so a reissue can carry the reissue year."),
      h("li", null, "VADER reads English. Lines in other languages mostly score as neutral."))));
}

let lexicon;
async function analyzer(root, [savedId]) {
  lexicon ||= await loadJson("lexicon.json");
  const runs = () => store.get("liner.analyses", []);
  const stored = runs().find((r) => r.id === savedId);
  const sample = "[Verse]\nMorning light on the window\nI never felt so alive\nBut the road was long and lonely\nand nothing good survived\n[Chorus]\nStill we sing, we are not afraid\nthe best is yet to come!";
  const text = h("textarea", { rows: 10, "aria-label": "Lyrics, one line per row", placeholder: "Paste lyrics here, one line per row" });
  text.value = stored?.text || "";
  const title = h("input", { type: "text", placeholder: "Name this analysis", "aria-label": "Name", value: stored?.name || "" });
  const summary = h("div", { class: "stats" }), words = h("div", null), results = h("div", null), el = stage();
  let ctl, lines = [], timer;
  function run() {
    const raw = text.value.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 300);
    if (text.value.split("\n").filter((l) => l.trim()).length > 300) toast("Only the first 300 lines are scored.");
    lines = parseLyrics(raw.join("\n")).lines.map((l) => ({ text: l, ...score(l, lexicon) }));
    results.hidden = !lines.length;
    if (!lines.length) return;
    const avg = mean(lines.map((l) => l.compound));
    summary.replaceChildren(stat("Song score", avg, "signed", label(avg)), stat("Lines", lines.length), stat("Positive lines", (100 * lines.filter((l) => l.compound >= 0.05).length) / lines.length, "pct"), stat("Negative lines", (100 * lines.filter((l) => l.compound <= -0.05).length) / lines.length, "pct"));
    const closer = [...songs].sort((x, y) => Math.abs(x.score - avg) - Math.abs(y.score - avg)).slice(0, 5);
    const parsed = parseLyrics(text.value), seen = new Map();
    parsed.lines.forEach((l) => seen.set(l.toLowerCase(), (seen.get(l.toLowerCase()) || 0) + 1));
    const repeated = [...seen].filter((x) => x[1] > 1).sort((x, y) => y[1] - x[1]).slice(0, 5);
    const rank = Math.round((100 * songs.filter((s) => s.score < avg).length) / songs.length);
    const moving = lines.flatMap((l) => l.hits).reduce((m, x) => m.set(x.word.toLowerCase(), (m.get(x.word.toLowerCase()) || 0) + x.value), new Map());
    const drivers = [...moving].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 8);
    words.replaceChildren(
      card("Against the collection", h("p", { class: "verdict" }, `These words score higher than ${rank}% of the ${songs.length} songs here.`),
        drivers.length ? h("div", { class: "row" }, h("span", { class: "muted" }, "Words moving the score:"), drivers.map(([w, v]) => h("span", { class: "tag " + tone(v) }, `${w} ${fmt(v)}`))) : h("p", { class: "muted" }, "No words from the sentiment lexicon were found."),
        repeated.length ? h("p", { class: "muted" }, "Repeated lines: " + repeated.map(([l, n]) => `“${l}” ×${n}`).join(", ")) : null) ,
      sectionCard(lines.map((l) => l.compound), parsed.sections) || "",
      h("div", { class: "g2" },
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
    text.value = (await f.text()).replace(/\[\d+:\d+[.:\d]*\]/g, "");
    title.value ||= f.name.replace(/\.\w+$/, "");
    run();
  } });
  const drafts = h("div", null);
  const compareDrafts = () => {
    const list = runs();
    if (list.length < 2) return drafts.replaceChildren();
    const choose = (name, i) => {
      const s = h("select", null, list.map((r) => h("option", { value: r.id }, r.name)));
      s.value = list[i].id;
      s.onchange = show;
      return [s, field(name, s)];
    };
    const [one, f1] = choose("Draft A", 1), [two, f2] = choose("Draft B", 0), result = h("div", { class: "scroll" });
    function show() {
      const pair = [one, two].map((s) => list.find((r) => r.id === s.value));
      const stats = pair.map((r) => {
        const v = parseLyrics(r.text).lines.map((l) => score(l, lexicon).compound);
        return [fmt(mean(v)), v.length, v.filter((x) => x >= 0.05).length, v.filter((x) => x <= -0.05).length];
      });
      result.replaceChildren(h("table", null, h("thead", null, h("tr", null, h("th", null, ""), pair.map((r) => h("th", null, r.name)))),
        h("tbody", null, ["Score", "Lines", "Positive lines", "Negative lines"].map((n, k) => h("tr", null, h("td", { class: "muted" }, n), h("td", null, String(stats[0][k])), h("td", null, String(stats[1][k])))))));
    }
    drafts.replaceChildren(card("Compare two drafts", h("div", { class: "fields" }, f1, f2), result));
    show();
    reveal(drafts);
  };
  results.append(summary, card("Shape of the song", el), words);
  root.append(
    pageHead("Analyser", "Your text is scored in this browser and is never uploaded."),
    card(null, h("div", { class: "stack" }, text, h("div", { class: "row" }, title,
      h("button", { type: "button", class: "primary", onclick: () => {
        if (!lines.length) return toast("Add some lines first.");
        const list = runs(), name = title.value.trim() || lines[0].text.slice(0, 40);
        const same = list.find((r) => r.name === name);
        const entry = { id: same?.id || Date.now().toString(36), name, text: text.value.slice(0, 20000), score: mean(lines.map((l) => l.compound)), lines: lines.length };
        store.set("liner.analyses", [entry, ...list.filter((r) => r.id !== entry.id && r.name !== entry.name)].slice(0, 50)) && (toast("Saved on this device"), compareDrafts());
      } }, "Save analysis"),
      h("button", { type: "button", onclick: () => lines.length ? download("analysis.csv", toCsv([["line", "score"], ...lines.map((l) => [l.text, l.compound.toFixed(4)])])) : toast("Add some lines first.") }, icon("down"), "Export CSV"),
      h("button", { type: "button", onclick: () => (lines.length ? print() : toast("Add some lines first.")) }, "Print report"),
      h("button", { type: "button", onclick: () => ((text.value = sample), run()) }, "Add example text"), file))),
    results, drafts);
  run();
  compareDrafts();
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
      card("Pipeline", h("p", null, "Songs were collected from Spotify playlists and their lyrics from Genius. Duplicate title and artist pairs are removed. Each lyric line is scored with the VADER lexicon, and a song's score is the average of its lines. Page text and part headings are removed first."),
        h("p", null, `${data.wrong_matches} songs are left out because the text fetched for them was not their lyrics. `, h("a", { href: "#/data" }, "See the list"), ".")),
      card("Limits", h("p", null, "This is a playlist sample, not a chart history, and it leans heavily to recent songs. VADER was built for social media text, so irony, metaphor and slang are often missed. There are no human labels, so no accuracy against real feeling can be claimed."))),
    card("Can a model learn the labels?", h("p", { class: "muted" }, "Logistic regression trained to reproduce the lexicon label, 5-fold cross-validation. This measures agreement with VADER only."),
      h("div", { class: "scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "Features"), h("th", { class: "num" }, "Agreement"), h("th", { class: "num" }, "Macro F1"))),
        h("tbody", null, [...data.models.map((m) => [m.name, (100 * m.accuracy).toFixed(1) + "%", m.macro_f1.toFixed(2)]), ["Always guess the majority", (100 * data.baseline).toFixed(1) + "%", "–"]].map((r) => h("tr", null, h("td", null, r[0]), h("td", { class: "num" }, r[1]), h("td", { class: "num" }, r[2])))))),
      h("p", { class: "muted" }, "Bag of words and bigrams do no better than guessing the majority. TF-IDF is a few points ahead.")),
    card("Corrections made to the study", h("ul", null, [
      "Stop-word removal had deleted “not”, “no” and “don't” before scoring, which flips negated phrases.",
      "Each song was scored as one block of text, which pushes long lyrics to the extremes.",
      "A “word level” step did nothing, so it was really a per-song analysis.",
      "A confusion matrix titled bag of words showed the bigram network.",
      "The same song was counted once per playlist it appeared on.",
      "No comparison across eras was ever computed.",
      "The lyrics page's “You might also like” line was scored as part of every song.",
      "Songs matched to another song's words were scored as their own.",
    ].map((t) => h("li", null, t)))));
}

document.querySelector(".boot")?.remove();
createApp({
  name: "Liner Notes",
  prefix: "liner",
  mark: () => h("svg", { viewBox: "0 0 32 32" }, h("circle", { cx: 16, cy: 16, r: 15, fill: "#111111", stroke: "#efe6d2" }), h("circle", { cx: 16, cy: 16, r: 6, fill: "#a68a00" }), h("circle", { cx: 16, cy: 16, r: 1.4, fill: "#111111" })),
  nav: [
    { path: "overview", label: "Overview", icon: "home" },
    { group: "Collection" },
    { path: "library", label: "Library", icon: "list" },
    { path: "artists", label: "Artists", icon: "user" },
    { path: "eras", label: "Decades", icon: "chart" },
    { path: "words", label: "Words", icon: "search" },
    { path: "playlists", label: "Playlists", icon: "grid" },
    { path: "compare", label: "Compare songs", icon: "layers" },
    { group: "Your work" },
    { path: "analyzer", label: "Analyser", icon: "edit" },
    { path: "setlist", label: "Setlists", icon: "pin" },
    { path: "saved", label: "Saved", icon: "star" },
    { group: "About" },
    { path: "data", label: "Data check", icon: "info" },
    { path: "method", label: "Method", icon: "info" },
  ],
  routes: { overview, library, song, artists: artistsView, artist, eras, playlists: playlistsView, compare, setlist, words: wordsView, analyzer, saved: savedView, data: dataCheck, method },
  settings: null,
  search: () => [...songs.map((s) => ({ label: `${s.title}, ${s.artist}`, hint: "Song", run: () => (location.hash = "#/song/" + s.id) })), ...artists.map((a) => ({ label: a.name, hint: "Artist", run: () => (location.hash = "#/artist/" + encodeURIComponent(a.name)) }))],
  notes: [
    { title: "Recent songs dominate", text: "Nearly half of the songs are from the 2020s. The 1960s to 1980s come almost wholly from one rock playlist.", path: "eras" },
    { title: `${data.wrong_matches} songs left out`, text: "The text fetched for them was not their lyrics.", path: "data" },
    { title: "Lexicon scores", text: "A score reflects the words used, not how the music sounds or what the writer meant.", path: "method" },
  ],
});
