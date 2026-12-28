// Compact JavaScript port of the VADER rules (C.J. Hutto, MIT licence). Lexicon: lexicon.json.
const NEGATE = new Set("aint arent cannot cant couldnt darent didnt doesnt ain't aren't can't couldn't daren't didn't doesn't dont hadnt hasnt havent isnt mightnt mustnt neither don't hadn't hasn't haven't isn't mightn't mustn't neednt needn't never none nope nor not nothing nowhere oughtnt shant shouldnt uhuh wasnt werent oughtn't shan't shouldn't uh-uh wasn't weren't without wont wouldnt won't wouldn't rarely seldom despite".split(" "));
const UP = "absolutely amazingly awfully completely considerable considerably decidedly deeply effing enormous enormously entirely especially exceptional exceptionally extreme extremely fabulously flipping flippin fracking friggin frickin fucking fuckin fully greatly hella highly hugely incredible incredibly intensely major majorly more most particularly purely quite really remarkably so substantially thoroughly total totally tremendous tremendously uber unbelievably unusually utter utterly very".split(" ");
const DOWN = ["almost","barely","hardly","just enough","kind of","kinda","kindof","kind-of","less","little","marginal","marginally","occasional","occasionally","partly","scarce","scarcely","slight","slightly","somewhat","sort of","sorta","sortof","sort-of"];
const BOOST = Object.fromEntries([...UP.map((w) => [w, 0.293]), ...DOWN.map((w) => [w, -0.293])]);

const isCaps = (w) => w === w.toUpperCase() && w !== w.toLowerCase();
const negated = (w) => NEGATE.has(w) || w.includes("n't");

export function score(text, lexicon) {
  const words = text.split(/\s+/).filter(Boolean).map((w) => {
    const s = w.replace(/^[!-\/:-@\[-`{-~]+|[!-\/:-@\[-`{-~]+$/g, "");
    return s.length <= 2 ? w : s;
  });
  const low = words.map((w) => w.toLowerCase());
  const caps = words.filter(isCaps).length;
  const capDiff = caps > 0 && caps < words.length;
  const hits = [];
  const sent = words.map((w, i) => {
    const key = low[i];
    if (BOOST[key] !== undefined) return 0;
    if (key === "kind" && low[i + 1] === "of") return 0;
    if (!(key in lexicon)) return 0;
    let v = lexicon[key];
    if (key === "no" && i < words.length - 1 && low[i + 1] in lexicon) v = 0;
    if (low[i - 1] === "no" || low[i - 2] === "no" || (low[i - 3] === "no" && ["or", "nor"].includes(low[i - 1]))) v = lexicon[key] * -0.74;
    if (isCaps(w) && capDiff) v += v > 0 ? 0.733 : -0.733;
    for (let s = 0; s < 3; s++) {
      if (i <= s || low[i - s - 1] in lexicon) continue;
      let b = BOOST[low[i - s - 1]] || 0;
      if (b) {
        if (v < 0) b = -b;
        if (isCaps(words[i - s - 1]) && capDiff) b += v > 0 ? 0.733 : -0.733;
        v += b * [1, 0.95, 0.9][s];
      }
      const p1 = low[i - 1], p2 = low[i - 2], p3 = low[i - 3];
      if (s === 0 && negated(low[i - 1])) v *= -0.74;
      if (s === 1) {
        if (p2 === "never" && (p1 === "so" || p1 === "this")) v *= 1.25;
        else if (p2 === "without" && p1 === "doubt") {} else if (negated(p2)) v *= -0.74;
      }
      if (s === 2) {
        if ((p3 === "never" && (p2 === "so" || p2 === "this")) || p1 === "so" || p1 === "this") v *= 1.25; // precedence as in the Python original
        else if (p3 === "without" && (p2 === "doubt" || p1 === "doubt")) {} else if (negated(p3)) v *= -0.74;
        // two-word boosters such as "kind of" or "sort of"
        for (const gram of [`${p3} ${p2} ${p1}`, `${p3} ${p2}`, `${p2} ${p1}`]) if (gram in BOOST) v += BOOST[gram];
      }
    }
    if (low[i - 1] === "least" && !(low[i - 1] in lexicon)) {
      if (i === 1 || (low[i - 2] !== "at" && low[i - 2] !== "very")) v *= -0.74;
    }
    if (v) hits.push({ word: w, value: v });
    return v;
  });
  const but = low.indexOf("but");
  if (but >= 0) sent.forEach((v, i) => (sent[i] = i < but ? v * 0.5 : i > but ? v * 1.5 : v));
  let sum = sent.reduce((a, b) => a + b, 0);
  const excl = Math.min((text.match(/!/g) || []).length, 4) * 0.292;
  const q = (text.match(/\?/g) || []).length;
  const punct = excl + (q > 1 ? (q <= 3 ? q * 0.18 : 0.96) : 0);
  if (sum > 0) sum += punct;
  else if (sum < 0) sum -= punct;
  const compound = sum ? Math.max(-1, Math.min(1, sum / Math.sqrt(sum * sum + 15))) : 0;
  return { compound, hits };
}
export const label = (c) => (c >= 0.05 ? "positive" : c <= -0.05 ? "negative" : "neutral");
