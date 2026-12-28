import { loadJson, stat } from "./kit.js";
import { landing } from "./landing.js";
import { recordStage } from "./scenes.js";

const data = await loadJson("data.json");
const open = (i) => (location.href = "app.html#/song/" + i);
recordStage(document.getElementById("hero"), data, { onPick: open, spin: 0.06, shift: 0.2, dist: 25 });
const tour = recordStage(document.getElementById("tour"), data, { onPick: open, dist: 22 });
const views = [
  [null, { yaw: 0.45, pitch: 0.66, dist: 22 }],
  [1980, { yaw: -0.5, pitch: 0.42, dist: 15 }],
  [1970, { yaw: 1.4, pitch: 0.95, dist: 15 }],
  [2020, { yaw: 2.5, pitch: 0.5, dist: 21 }],
];
document.getElementById("figures").append(
  stat("Songs analysed", data.songs),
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
