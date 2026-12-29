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
