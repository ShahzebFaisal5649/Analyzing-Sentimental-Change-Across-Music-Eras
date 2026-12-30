// Small statistics used by the comparison views. Seeded, so the same choice always gives the same figures.
export const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

export function random(seed = 42) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 95% percentile bootstrap interval for a mean.
export function interval(values, rounds = 2000, rnd = random()) {
  if (!values.length) return [0, 0];
  const means = [];
  for (let r = 0; r < rounds; r++) {
    let sum = 0;
    for (let i = 0; i < values.length; i++) sum += values[(rnd() * values.length) | 0];
    means.push(sum / values.length);
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(rounds * 0.025)], means[Math.ceil(rounds * 0.975) - 1]];
}

// Two-sided permutation test: how often does shuffling the labels give a gap at least this large?
export function permutation(a, b, rounds = 4000, rnd = random(7)) {
  const all = [...a, ...b], gap = Math.abs(mean(a) - mean(b));
  const total = all.reduce((s, v) => s + v, 0);
  let hits = 0;
  for (let r = 0; r < rounds; r++) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const j = i + ((rnd() * (all.length - i)) | 0);
      [all[i], all[j]] = [all[j], all[i]];
      sum += all[i];
    }
    if (Math.abs(sum / a.length - (total - sum) / b.length) >= gap - 1e-12) hits++;
  }
  return (hits + 1) / (rounds + 1);
}

// Order a set of songs by score: rising, falling, or up to a peak and down again.
export function arrange(list, shape) {
  const up = [...list].sort((a, b) => a.score - b.score);
  if (shape === "rise") return up;
  if (shape === "fall") return up.reverse();
  const left = [], right = [];
  up.forEach((s, i) => (i % 2 ? right.unshift(s) : left.push(s)));
  return [...left, ...right];
}

// Split pasted text at [Verse], [Chorus] style markers.
export function parseLyrics(text) {
  const lines = [], sections = [];
  for (const raw of text.split("\n")) {
    const found = raw.trim().match(/^\[\s*(intro|verse|pre-chorus|post-chorus|chorus|bridge|refrain|hook|outro|interlude)/i);
    if (found) sections.push([lines.length, found[1].toLowerCase()]);
    const line = raw.replace(/\[[^\]]*\]/g, "").trim();
    if (line) lines.push(line);
  }
  return { lines, sections: sections.filter((s) => s[0] < lines.length) };
}

// Mean score of each named part of a song, in order of first appearance.
export function bySection(scores, sections) {
  const parts = new Map();
  sections.forEach(([from, name], i) => {
    const slice = scores.slice(from, sections[i + 1]?.[0] ?? scores.length);
    if (slice.length) parts.set(name, [...(parts.get(name) || []), ...slice]);
  });
  return [...parts].map(([name, list]) => ({ name, lines: list.length, score: mean(list) }));
}

export const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Other defensible ways to turn a song's line scores into one number. `once` and `noLike` come from the analysis.
export const METHODS = [
  ["Mean of lines (used on this site)", (s) => s.score],
  ["Median line", (s) => median(s.arc)],
  ["Only lines that carry feeling", (s) => mean(s.arc.filter((v) => Math.abs(v) >= 0.05))],
  ["Positive lines minus negative lines", (s) => (s.arc.filter((v) => v >= 0.05).length - s.arc.filter((v) => v <= -0.05).length) / (s.arc.length || 1)],
  ["Repeated lines counted once", (s) => s.once],
  ["Ignoring the word \u201clike\u201d", (s) => s.noLike],
];

// One row per method: each decade's mean, and which decade comes out on top.
export function robustness(songs, decades) {
  return METHODS.map(([name, value]) => {
    const values = decades.map((d) => mean(songs.filter((s) => s.decade === d).map(value)));
    return { name, values, top: decades[values.indexOf(Math.max(...values))] };
  });
}

// For each sentiment word, how many of these songs use it.
export function wordUse(songs) {
  const found = new Map();
  for (const s of songs)
    for (const [word, , value] of s.words) {
      const w = found.get(word) || { word, value, songs: [] };
      w.songs.push(s);
      found.set(word, w);
    }
  return [...found.values()].sort((a, b) => b.songs.length - a.songs.length);
}
