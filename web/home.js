import { loadJson, stat } from "./kit.js";
import { landing } from "./landing.js";
import { recordStage, crateStage, fmt } from "./scenes.js";

await document.fonts?.load('800 40px "Archivo"').catch(() => {}); // sleeve and label art is drawn with it
const data = await loadJson("data.json");
const open = (i) => (location.href = "app.html#/song/" + i);
const wide = innerWidth > 860;
recordStage(document.getElementById("hero"), data, { onPick: open, shift: wide ? 0.21 : 0, dist: wide ? 44 : 31, pins: false, zoom: false, eager: true });
const tour = recordStage(document.getElementById("tour"), data, { onPick: open, dist: 33, controls: false, zoom: false, eager: true });
crateStage(document.getElementById("crate"), data, { onPick: (d) => (location.href = "app.html#/eras/" + d), eager: true });

const of = (y) => data.decades.find((d) => d.decade === y);
const inDecade = (y) => data.tracks.filter((t) => Math.floor(t[2] / 10) * 10 === y);
const rock = (y) => inDecade(y).filter((t) => t[5] === "Rock Classics").length;
const s80 = of(1980), s70 = of(1970), s20 = of(2020);
document.getElementById("s80").textContent = `Their mean is ${fmt(s80.mean)}, with a 95% interval of ${fmt(s80.low)} to ${fmt(s80.high)}, and ${s80.negative || "none"} of the ${s80.songs} songs ${s80.negative === 1 ? "leans" : "lean"} negative. ${rock(1980)} of them come from the Rock Classics playlist.`;
document.getElementById("s70").textContent = `All ${rock(1970)} of the ${s70.songs} songs are from Rock Classics, so this says something about that playlist, not about the whole decade's music.`;
document.getElementById("s20").textContent = `${s20.songs} of the ${data.songs} songs, spread over many playlists. This is a picture of playlists people build today, not of every chart.`;
const views = [
  [null, { yaw: 0.28, pitch: 0.72, dist: 33 }],
  [1980, { yaw: -0.4, pitch: 0.55, dist: 30 }],
  [1970, { yaw: 0.6, pitch: 0.95, dist: 31 }],
  [2020, { yaw: 1.0, pitch: 0.7, dist: 34 }],
];
document.getElementById("figures").append(
  stat("Songs scored", data.songs),
  stat("Lean positive", (100 * (data.labels.positive || 0)) / data.songs, "pct"),
  stat("Lean negative", (100 * (data.labels.negative || 0)) / data.songs, "pct"),
  stat("Lyric lines scored", data.tracks.reduce((s, t) => s + t[4].length, 0))
);
landing({
  onStep: (i) => {
    tour.setFocus(views[i][0]);
    tour.flyTo(views[i][1]);
  },
});
