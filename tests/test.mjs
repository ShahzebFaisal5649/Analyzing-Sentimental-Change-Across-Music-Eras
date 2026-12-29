// node --test tests/test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const load = async (name) => JSON.parse(await readFile(new URL(name, import.meta.url), "utf8"));
const source = async (name) => import("data:text/javascript," + encodeURIComponent(await readFile(new URL(name, import.meta.url), "utf8")));
const { score } = await source("../web/vader.js");
const { interval, permutation, arrange, parseLyrics, bySection, mean } = await source("../web/stats.js");
const data = await load("../web/data.json");

test("browser scorer matches the reference VADER package", async () => {
  const lexicon = await load("../web/lexicon.json");
  for (const [line, expected] of await load("./vader_cases.json"))
    assert.ok(Math.abs(score(line, lexicon).compound - expected) < 0.001, `${line}: ${score(line, lexicon).compound} != ${expected}`);
});

test("published figures follow from the published songs", () => {
  assert.equal(data.tracks.length, data.songs);
  assert.equal(data.excluded.length, data.wrong_matches);
  for (const d of data.decades) {
    const list = data.tracks.filter((t) => Math.floor(t[2] / 10) * 10 === d.decade);
    assert.equal(list.length, d.songs);
    assert.ok(Math.abs(mean(list.map((t) => t[3])) - d.mean) < 0.001);
  }
});

test("nothing excluded is still scored, and no lyrics are published", () => {
  const scored = new Set(data.tracks.map((t) => t[0] + "|" + t[1]));
  assert.ok(data.excluded.every((e) => !scored.has(e[0] + "|" + e[1])));
  assert.ok(data.tracks.every((t) => t[4].every(Number.isInteger)));
  assert.ok(!data.tracks.some((t) => t[5] === "Peaceful Piano"));
});

test("interval and permutation test behave", () => {
  const low = Array.from({ length: 40 }, (_, i) => (i % 5) / 100), high = low.map((v) => v + 0.3);
  const [a, b] = interval(low);
  assert.ok(a <= mean(low) && mean(low) <= b);
  assert.ok(permutation(low, high) < 0.01);
  assert.ok(permutation(low, [...low]) > 0.9);
  assert.equal(permutation(low, high), permutation(low, high));
});

test("setlist ordering", () => {
  const list = [0.3, -0.2, 0.1, 0.5, 0].map((score) => ({ score }));
  assert.deepEqual(arrange(list, "rise").map((s) => s.score), [-0.2, 0, 0.1, 0.3, 0.5]);
  assert.equal(arrange(list, "fall")[0].score, 0.5);
  const peak = arrange(list, "peak").map((s) => s.score);
  assert.equal(peak.indexOf(0.5), 2);
  assert.equal(list[0].score, 0.3, "input is left alone");
});

test("section markers", () => {
  const { lines, sections } = parseLyrics("[Verse 1]\nalpha\nbeta\n\n[Chorus]\ngamma\n[Outro]");
  assert.deepEqual(lines, ["alpha", "beta", "gamma"]);
  assert.deepEqual(sections, [[0, "verse"], [2, "chorus"]]);
  assert.deepEqual(bySection([0.1, 0.3, -0.5], sections).map((p) => [p.name, p.lines]), [["verse", 2], ["chorus", 1]]);
});
