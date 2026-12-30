import { createStage, reducedMotion } from "./scene.js";

export const fmt = (v) => (v > 0 ? "+" : "") + v.toFixed(2);
export const TONE = { pos: "#d3a80f", neg: "#4f88c4", neu: "#8f8773", dim: "#34312c" };
const tone = (v) => (v >= 0.05 ? TONE.pos : v <= -0.05 ? TONE.neg : TONE.neu);
const decadeOf = (year) => Math.floor(year / 10) * 10;
const SANS = '"Archivo", "Arial Narrow", sans-serif';

function paint(THREE, w, h, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const walnut = (THREE, host, repeat, extra = {}) =>
  new THREE.MeshPhysicalMaterial({
    map: host.texture("assets/walnut_diff.jpg", { srgb: true, repeat }),
    roughnessMap: host.texture("assets/walnut_rough.jpg", { repeat }),
    normalMap: host.texture("assets/walnut_nor_gl.jpg", { repeat }),
    clearcoat: 0.12, clearcoatRoughness: 0.3, ...extra,
  });

// The darkening where an object meets a surface: black, fading out past its footprint.
function softShadow(THREE, w, h, fw, fh, strength = 0.85) {
  const S = 512, k = S / Math.max(w, h);
  return paint(THREE, Math.round(w * k), Math.round(h * k), (g, W, H) => {
    g.filter = `blur(${Math.round(0.9 * k)}px)`;
    g.fillStyle = `rgba(0,0,0,${strength})`;
    g.fillRect((W - fw * k) / 2, (H - fh * k) / 2, fw * k, fh * k);
  });
}

// A vinyl record: black PVC with groove normals and a tangential anisotropy direction, so the light
// breaks into the two wedges seen on a real record.
const groovePaint = new Map();
function vinylMaterial(THREE, radius, gaps) {
  const S = 2048;
  const key = radius + ":" + gaps.join();
  if (!groovePaint.has(key)) groovePaint.set(key, paint(THREE, S, S, (g) => {
    g.fillStyle = "rgb(128,128,255)";
    g.fillRect(0, 0, S, S);
    for (let r = 0.33; r < 0.98; r += 0.0052) {
      const R = (r * S) / 2;
      g.lineWidth = 2;
      g.strokeStyle = "rgba(146,146,250,.5)";
      g.beginPath(), g.arc(S / 2, S / 2, R, 0, 7), g.stroke();
      g.strokeStyle = "rgba(110,110,250,.5)";
      g.beginPath(), g.arc(S / 2, S / 2, R + 2.4, 0, 7), g.stroke();
    }
    for (const gap of gaps) {
      g.lineWidth = 10;
      g.strokeStyle = "rgb(128,128,255)";
      g.beginPath(), g.arc(S / 2, S / 2, (gap / radius) * (S / 2), 0, 7), g.stroke();
    }
  }, false).image);
  const normal = new THREE.CanvasTexture(groovePaint.get(key));
  normal.anisotropy = 8;
  const direction = paint(THREE, 256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = Math.atan2(h / 2 - y, x - w / 2), i = (y * w + x) * 4;
        img.data[i] = 128 - Math.sin(a) * 127;
        img.data[i + 1] = 128 + Math.cos(a) * 127;
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  }, false);
  return new THREE.MeshPhysicalMaterial({
    color: 0x0b0b0c, roughness: 0.34, metalness: 0.15, normalMap: normal, normalScale: new THREE.Vector2(0.45, 0.45),
    anisotropy: 0.85, anisotropyMap: direction, clearcoat: 0.25, clearcoatRoughness: 0.25,
  });
}

// A deck with one pin per song: distance from the centre is the decade, height the strength of the score.
export function recordStage(el, data, { onPick, focus = null, controls = true, pins: showPins = true, ...opts } = {}) {
  const decades = data.decades.map((d) => d.decade);
  let current = focus, apply = () => {}, pinsOn = showPins, playing = !reducedMotion(), setPins = () => {};
  const ctl = createStage(el, (THREE, scene, camera, host) => {
    const R0 = 2.35, R1 = 6.25, RV = 6.55, band = (R1 - R0) / decades.length, TOP = 0;
    const M = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, ...o });
    const alu = M(0xc9c7c1, { metalness: 1, roughness: 0.3 });
    const chrome = M(0xf0efec, { metalness: 1, roughness: 0.12 });
    const black = M(0x0d0d0d, { roughness: 0.38, clearcoat: 0.4 });
    const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const cyl = (r, h, seg = 64, r2 = r) => new THREE.CylinderGeometry(r, r2, h, seg);
    const deck = new THREE.Group();
    scene.add(deck);
    // plinth and feet
    add(deck, new host.RoundedBoxGeometry(18, 1.35, 15, 5, 0.3), walnut(THREE, host, [1.4, 1.2], { color: 0xc07c4e, envMapIntensity: 0.25 }), 1.35, -1.32, 0);
    for (const [x, z] of [[-6.6, -6.3], [9.3, -6.3], [-6.6, 6.3], [9.3, 6.3]]) {
      add(deck, cyl(0.75, 0.55, 40, 0.85), black, x, -2.2, z);
      add(deck, cyl(0.8, 0.12, 40), alu, x, -1.95, z);
    }
    const table = add(scene, new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.55 }), 0, -2.49, 0);
    table.rotation.x = -Math.PI / 2;
    table.castShadow = false;
    const contact = add(scene, new THREE.PlaneGeometry(24, 21), new THREE.MeshBasicMaterial({ map: softShadow(THREE, 24, 21, 17.4, 14.4), transparent: true, depthWrite: false }), 1.35, -2.47, 0);
    contact.rotation.x = -Math.PI / 2;
    contact.castShadow = contact.receiveShadow = false;
    // platter with strobe dots
    add(deck, cyl(RV + 0.28, 0.14, 160), alu, 0, -0.57, 0);
    add(deck, cyl(RV + 0.18, 0.36, 160), M(0x8f8d87, { metalness: 1, roughness: 0.38 }), 0, -0.34, 0);
    const spin = new THREE.Group();
    deck.add(spin);
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), chrome, 150);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < 150; i++) {
      const a = (i / 150) * Math.PI * 2;
      dots.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * (RV + 0.19), -0.32, Math.sin(a) * (RV + 0.19)));
    }
    spin.add(dots);
    // record
    const gaps = decades.map((_, i) => R0 + band * i);
    add(spin, cyl(RV, 0.12, 180), black, 0, TOP - 0.1, 0);
    const face = add(spin, new THREE.CircleGeometry(RV, 180), vinylMaterial(THREE, RV, gaps), 0, TOP - 0.038, 0);
    face.rotation.x = -Math.PI / 2;
    const labelMap = paint(THREE, 512, 512, (g, w) => {
      g.fillStyle = "#efe6d2";
      g.fillRect(0, 0, w, w);
      g.fillStyle = "#a68a00";
      g.beginPath(), g.arc(256, 256, 256, Math.PI, 0), g.fill();
      g.fillStyle = "#111111";
      g.textAlign = "center";
      g.font = `800 56px ${SANS}`;
      g.fillText("LINER NOTES", 256, 150);
      g.font = `600 26px ${SANS}`;
      g.fillText("SIDE A    33 \u2153 RPM", 256, 196);
      g.fillText(`${data.songs} SONGS SCORED`, 256, 370);
      g.fillText(`${decades[0]}s TO ${decades.at(-1)}s`, 256, 408);
    });
    const label = add(spin, new THREE.CircleGeometry(R0 - 0.3, 96), M(0xd8d4cc, { map: labelMap, roughness: 0.75, envMapIntensity: 0.35 }), 0, TOP - 0.02, 0);
    label.rotation.x = -Math.PI / 2;
    add(deck, cyl(0.11, 0.62, 32), chrome, 0, 0.24, 0);
    add(deck, new THREE.SphereGeometry(0.11, 24, 12), chrome, 0, 0.55, 0);
    // tonearm
    const pivot = new THREE.Vector3(8.35, 0.75, -3.9);
    add(deck, cyl(1.15, 0.3), black, pivot.x, -0.5, pivot.z);
    add(deck, cyl(0.82, 0.55), alu, pivot.x, -0.1, pivot.z);
    add(deck, cyl(0.3, 0.9, 32), chrome, pivot.x, 0.4, pivot.z);
    const arm = new THREE.Group();
    arm.position.copy(pivot);
    deck.add(arm);
    add(arm, new host.RoundedBoxGeometry(0.7, 0.45, 0.9, 3, 0.1), alu);
    const curve = new THREE.CatmullRomCurve3([[0, 0, -1.6], [0, 0, 0], [0, 0.02, 2.6], [-0.18, 0.02, 4.9], [-0.55, 0, 6.3]].map((p) => new THREE.Vector3(...p)));
    add(arm, new THREE.TubeGeometry(curve, 90, 0.11, 20), chrome);
    const weight = add(arm, cyl(0.46, 0.8, 48), black, 0, 0, -1.55);
    weight.rotation.x = Math.PI / 2;
    for (let i = 0; i < 4; i++) add(arm, new THREE.TorusGeometry(0.462, 0.018, 6, 48), alu, 0, 0, -1.85 + i * 0.2);
    const head = new THREE.Group();
    head.position.set(-0.72, -0.02, 6.72);
    head.rotation.y = -0.38;
    arm.add(head);
    add(head, new host.RoundedBoxGeometry(0.52, 0.16, 1.05, 3, 0.06), black);
    add(head, new host.RoundedBoxGeometry(0.4, 0.3, 0.55, 3, 0.05), M(0xa68a00, { metalness: 0.5, roughness: 0.35 }), 0, -0.22, 0.1);
    add(head, cyl(0.02, 0.34, 8, 0.004), chrome, 0, -0.5, 0.3);
    add(head, new host.RoundedBoxGeometry(0.34, 0.05, 0.12, 2, 0.02), chrome, 0.36, 0.02, 0.45);
    // rest post, start button, speed buttons, pitch slider
    add(deck, cyl(0.16, 1.1, 24), alu, 8.95, -0.1, 0.9);
    add(deck, new host.RoundedBoxGeometry(0.55, 0.18, 0.3, 2, 0.06), black, 8.7, 0.5, 0.9);
    const start = add(deck, cyl(0.85, 0.24, 48), alu, -6.2, -0.55, 6.1);
    add(deck, cyl(0.62, 0.1, 48), black, -6.2, -0.39, 6.1);
    for (const [i, x] of [-4.7, -3.7].entries()) add(deck, new host.RoundedBoxGeometry(0.75, 0.18, 0.45, 2, 0.06), i ? black : alu, x - 0.1, -0.58, 6.55);
    add(deck, new host.RoundedBoxGeometry(0.22, 0.04, 4.4, 2, 0.02), black, 9.25, -0.63, 4.1);
    add(deck, new host.RoundedBoxGeometry(0.85, 0.32, 0.45, 3, 0.1), alu, 9.25, -0.5, 4.1);
    for (let z = 2.2; z <= 6; z += 0.38) add(deck, new THREE.BoxGeometry(0.28, 0.02, 0.04), alu, 8.75, -0.62, z);

    // song pins
    const n = data.tracks.length;
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.008, 1, 8), chrome, n);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.088, 18, 12), M(0xffffff, { roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 0.45 }), n);
    heads.castShadow = stems.castShadow = true;
    const pins = new THREE.Group();
    pins.add(stems, heads);
    spin.add(pins);
    const seen = {};
    const spots = data.tracks.map((t) => {
      const dec = decadeOf(t[2]), i = decades.indexOf(dec), k = (seen[dec] = (seen[dec] || 0) + 1);
      const radius = R0 + band * i + band * (0.12 + 0.76 * ((k * 0.754877) % 1)), a = ((k * 0.618034) % 1) * Math.PI * 2;
      return { x: Math.cos(a) * radius, z: Math.sin(a) * radius, h: 0.12 + Math.abs(t[3]) * 2.3, dec, t, now: 0, goal: 0 };
    });
    const color = new THREE.Color();
    const mark = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xa68a00, transparent: true, opacity: 0.28, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2;
    mark.position.y = TOP - 0.03;
    mark.visible = false;
    spin.add(mark);
    let hovered = -1, growing = true;
    apply = () => {
      spots.forEach((p, i) => {
        const on = current === null || p.dec === current;
        p.goal = !pinsOn || !on ? 0 : p.h;
        heads.setColorAt(i, color.set(tone(p.t[3])));
      });
      heads.instanceColor.needsUpdate = true;
      // a mustard band on the vinyl marks the chosen decade
      const i = decades.indexOf(current);
      mark.visible = i >= 0;
      if (i >= 0) {
        mark.geometry.dispose();
        mark.geometry = new THREE.RingGeometry(R0 + band * i + 0.03, R0 + band * (i + 1) - 0.03, 128);
      }
      growing = true;
      host.invalidate();
    };
    const place = (dt, still) => {
      let moving = false;
      spots.forEach((p, i) => {
        p.now = still ? p.goal : p.now + (p.goal - p.now) * Math.min(1, dt * 4);
        if (Math.abs(p.goal - p.now) > 0.003) moving = true;
        const big = i === hovered ? 2 : p.now < 0.02 ? 0.001 : 1;
        stems.setMatrixAt(i, m4.compose(v.set(p.x, p.now / 2, p.z), q, s.set(1, Math.max(p.now, 0.001), 1)));
        heads.setMatrixAt(i, m4.compose(v.set(p.x, p.now, p.z), q, s.set(big, big, big)));
      });
      stems.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
      heads.computeBoundingSphere();
      pins.visible = pinsOn || moving;
      return moving;
    };
    apply();
    place(0, true);
    spots.forEach((p) => (p.now = 0));
    // tonearm positions: parked on its rest, or over the record while the deck plays without pins
    let yaw = 0, lift = 0, speed = 0, played = 0, over = false;
    setPins = () => (apply(), (played = 0));
    return {
      pickables: () => (pinsOn ? [heads] : []),
      describe: (hit) => {
        const t = spots[hit.instanceId].t;
        return `${t[0]}\n${t[1]}, ${t[2]}\nscore ${fmt(t[3])}`;
      },
      hover: (hit) => {
        const id = hit ? hit.instanceId : -1;
        over = !!hit;
        if (id !== hovered) (hovered = id), (growing = true);
      },
      click: onPick && ((hit) => onPick(hit.instanceId)),
      tick: (dt, t, still) => {
        const was = growing;
        if (growing) growing = place(dt, still);
        const want = playing && !over ? (pinsOn ? 0.16 : 3.49) : 0;
        speed = still ? 0 : speed + (want - speed) * Math.min(1, dt * 3);
        spin.rotation.y -= speed * dt;
        const needle = playing && !pinsOn;
        if (needle) played = Math.min(1, played + dt / 120);
        const goalYaw = needle ? -0.46 - played * 0.3 : 0.015, goalLift = needle && Math.abs(goalYaw - yaw) < 0.04 ? -0.052 : 0.02;
        const k = still ? 1 : Math.min(1, dt * 2.4);
        const moved = Math.abs(goalYaw - yaw) + Math.abs(goalLift - lift) > 0.001;
        yaw += (goalYaw - yaw) * k;
        lift += (goalLift - lift) * k;
        arm.rotation.set(-lift, yaw, 0, "YXZ");
        start.position.y = playing ? -0.6 : -0.55;
        return was || moved || speed > 0.002;
      },
    };
  }, { dist: 30, pitch: 0.7, yaw: 0.28, fit: 1.45, target: [1.1, -0.4, 0.3], shadows: true, fov: 30, label: "Record deck with one pin per song", ...opts });
  ctl.setFocus = (d) => ((current = d), apply());
  if (controls) {
    const button = (text, pressed, run) => {
      const b = Object.assign(document.createElement("button"), { type: "button", textContent: text });
      b.setAttribute("aria-pressed", String(pressed));
      b.onclick = () => b.setAttribute("aria-pressed", String(run()));
      return b;
    };
    const bar = document.createElement("div");
    bar.className = "deck-controls";
    bar.append(
      button("Spin", playing, () => (playing = !playing)),
      button("Show the songs", pinsOn, () => ((pinsOn = !pinsOn), setPins(), pinsOn))
    );
    el.append(bar);
  }
  return ctl;
}

// Sleeve art is the data itself: one dot per song in that decade, brightest first.
function sleeveArt(g, S, d, scores, index) {
  const looks = [["#a68a00", "#111111"], ["#efe6d2", "#111111"], ["#111111", "#efe6d2"], ["#2c3e50", "#efe6d2"]];
  const [ground, ink] = looks[index % looks.length];
  g.fillStyle = ground;
  g.fillRect(0, 0, S, S);
  g.fillStyle = ink;
  g.textBaseline = "alphabetic";
  g.font = `800 132px ${SANS}`;
  g.fillText(`${d.decade}s`, 34, 140);
  g.font = `600 30px ${SANS}`;
  g.fillText(`${d.songs} SONGS`, 38, 188);
  g.textAlign = "right";
  g.fillText(`MEAN ${fmt(d.mean)}`, S - 38, 188);
  g.textAlign = "left";
  g.fillRect(36, 208, S - 72, 4);
  const cols = Math.ceil(Math.sqrt(scores.length * 1.55)), step = (S - 72) / cols;
  [...scores].sort((a, b) => b - a).forEach((v, i) => {
    g.fillStyle = v >= 0.05 ? (ground === "#a68a00" ? "#111111" : "#c4a316") : v <= -0.05 ? "#5d86ae" : ground === "#efe6d2" ? "#bbb29c" : "#7d776a";
    g.beginPath();
    g.arc(36 + (i % cols) * step + step / 2, 232 + Math.floor(i / cols) * step + step / 2, step * 0.36, 0, 7);
    g.fill();
  });
  g.globalAlpha = 0.07; // paper grain
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = i % 2 ? "#ffffff" : "#000000";
    g.fillRect((i * 97.31) % S, (i * 57.77 + i * i * 0.13) % S, 2, 2);
  }
  g.globalAlpha = 1;
  // ring wear: the record inside slowly prints its edge through the card
  g.lineWidth = 7;
  g.strokeStyle = "rgba(255,248,230,.10)";
  g.beginPath(), g.arc(S / 2, S / 2 + 6, S * 0.455, 0.3 + index, 4.6 + index), g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = "rgba(0,0,0,.12)";
  g.beginPath(), g.arc(S / 2, S / 2 + 6, S * 0.447, 0, 7), g.stroke();
  g.strokeStyle = "rgba(255,248,230,.22)";
  g.strokeRect(2, 2, S - 4, S - 4);
}

// One record sleeve per decade on walnut ledges. Choosing one pulls the record out.
export function crateStage(el, data, { onPick, selected = null, eager = false } = {}) {
  let chosen = selected;
  const narrow = (el.clientWidth || innerWidth) < 640;
  const cols = narrow ? 2 : 4, rows = Math.ceil(data.decades.length / cols);
  const W = cols * 3.55, H = rows * 4.05;
  const list = document.createElement("div");
  list.className = "sr-pick";
  data.decades.forEach((d) => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: `${d.decade}s` });
    b.setAttribute("aria-label", `Open the ${d.decade}s, ${d.songs} songs`);
    b.onclick = () => onPick?.(d.decade);
    list.append(b);
  });
  el.style.height = narrow ? "640px" : "600px";
  const ctl = createStage(el, (THREE, scene, camera, host) => {
    const sleeves = [];
    const wood = walnut(THREE, host, [3, 0.25], { color: 0xc07c4e, envMapIntensity: 0.25 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshStandardMaterial({ color: 0x191917, roughness: 0.95, envMapIntensity: 0.2 }));
    wall.position.z = -1.25;
    wall.receiveShadow = true;
    scene.add(wall);
    for (let r = 0; r < rows; r++) {
      const y = H / 2 - (r + 1) * 4.05 + 0.35;
      const ledge = new THREE.Mesh(new host.RoundedBoxGeometry(W + 0.5, 0.28, 1.5, 3, 0.06), wood);
      ledge.position.set(0, y, -0.45);
      const lip = new THREE.Mesh(new host.RoundedBoxGeometry(W + 0.5, 0.36, 0.14, 2, 0.04), wood);
      lip.position.set(0, y + 0.16, 0.33);
      ledge.castShadow = ledge.receiveShadow = lip.castShadow = true;
      scene.add(ledge, lip);
    }
    const disc = vinylMaterial(THREE, 1.45, []);
    const edge = new THREE.MeshStandardMaterial({ color: 0xd8cfbc, roughness: 0.9 });
    data.decades.forEach((d, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, data.decades.length - r * cols);
      const group = new THREE.Group();
      const scores = data.tracks.filter((t) => decadeOf(t[2]) === d.decade).map((t) => t[3]);
      const art = new THREE.MeshPhysicalMaterial({ map: paint(THREE, 640, 640, (g, S) => sleeveArt(g, S, d, scores, i)), roughness: 0.7, clearcoat: 0.18, clearcoatRoughness: 0.3, envMapIntensity: 0.35 });
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(3.15, 3.15, 0.09), [edge, edge, edge, edge, art, edge]);
      sleeve.castShadow = sleeve.receiveShadow = true;
      sleeve.userData = { decade: d.decade, d };
      const record = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.035, 96), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.3 }));
      body.rotation.x = Math.PI / 2;
      const front = new THREE.Mesh(new THREE.CircleGeometry(1.47, 96), disc);
      front.position.z = 0.019;
      const label = new THREE.Mesh(new THREE.CircleGeometry(0.48, 48), new THREE.MeshStandardMaterial({ color: 0xa68a00, roughness: 0.7 }));
      label.position.z = 0.022;
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), edge);
      hole.position.z = 0.024;
      record.add(body, front, label, hole);
      record.position.z = -0.08;
      const shade = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 4.3), new THREE.MeshBasicMaterial({ map: softShadow(THREE, 4.3, 4.3, 3.15, 3.15, 0.75), transparent: true, depthWrite: false }));
      shade.position.set(0.12, -0.16, -0.7);
      group.add(record, sleeve, shade);
      group.position.set((c - (inRow - 1) / 2) * 3.55, H / 2 - (r + 1) * 4.05 + 2.08, -0.25);
      group.rotation.set(-0.07, [0.035, -0.02, 0.015, -0.03][i % 4], 0);
      scene.add(group);
      sleeves.push({ group, sleeve, record, y: group.position.y, k: 0 });
    });
    let hovered = null, fitted = "";
    return {
      pickables: () => sleeves.map((s) => s.sleeve),
      describe: (hit) => {
        const d = hit.object.userData.d;
        return `${d.decade}s: ${d.songs} songs\nmean ${fmt(d.mean)}, 95% interval ${fmt(d.low)} to ${fmt(d.high)}`;
      },
      hover: (hit) => (hovered = hit ? hit.object.userData.decade : null),
      click: (hit) => {
        chosen = hit.object.userData.decade;
        onPick?.(chosen);
      },
      tick: (dt, t, still, view) => {
        let moving = false;
        const size = `${el.clientWidth}x${el.clientHeight}`;
        if (size !== fitted && el.clientWidth) {
          fitted = size;
          const tan = Math.tan((camera.fov * Math.PI) / 360), aspect = el.clientWidth / el.clientHeight;
          view.dist = Math.max((H + 0.7) / 2 / tan, (W + 1.1) / 2 / tan / aspect);
          moving = true;
        }
        for (const s of sleeves) {
          const d = s.sleeve.userData.decade, goal = d === chosen ? 1 : d === hovered ? 0.45 : 0;
          if (Math.abs(goal - s.k) < 0.002) continue;
          s.k = still ? goal : s.k + (goal - s.k) * Math.min(1, dt * 7);
          s.group.position.y = s.y + s.k * 0.2;
          s.group.position.z = -0.25 + s.k * 0.55;
          s.record.position.x = s.k * 1.25;
          moving = true;
        }
        return moving;
      },
    };
  }, { dist: 24, pitch: 0.05, yaw: 0, fit: 0.1, fov: 30, shadows: true, sun: 1.7, sunPos: [-4, 8, 14], minPitch: -0.1, label: "One record sleeve for each decade", env: 0.65, eager });
  el.append(list);
  ctl.select = (d) => ((chosen = d), ctl.refresh());
  return ctl;
}

// The emotional shape of a song: one anodised bar per lyric line against a printed scale.
export function arcStage(el, values, opts = {}) {
  let set = () => {};
  el.classList.add("arc");
  const ctl = createStage(el, (THREE, scene, camera, host) => {
    const group = new THREE.Group();
    scene.add(group);
    const scale = paint(THREE, 2048, 800, (g, w, h) => {
      g.fillStyle = "#1c1c1a";
      g.fillRect(0, 0, w, h);
      g.font = `600 34px ${SANS}`;
      for (const v of [1, 0.5, 0, -0.5, -1]) {
        const y = h / 2 - v * (h / 2 - 50);
        g.fillStyle = v ? "#3c3a34" : "#8d8672";
        g.fillRect(150, y, w - 190, v ? 2 : 4);
        g.fillStyle = "#b9b09c";
        g.fillText(v > 0 ? "+" + v : String(v), 50, y + 12);
      }
    });
    const panel = new THREE.Mesh(new host.RoundedBoxGeometry(15.2, 7.2, 0.35, 3, 0.12), new THREE.MeshStandardMaterial({ color: 0x8d8b85, metalness: 1, roughness: 0.35 }));
    panel.position.set(0, 0, -0.75);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 6.8), new THREE.MeshStandardMaterial({ map: scale, roughness: 0.6, envMapIntensity: 0.35 }));
    face.position.set(0, 0, -0.565);
    face.receiveShadow = true;
    const base = new THREE.Mesh(new host.RoundedBoxGeometry(16.2, 0.7, 2.6, 3, 0.18), walnut(THREE, host, [3, 0.4], { color: 0xc07c4e, envMapIntensity: 0.25 }));
    base.position.set(0, -3.95, -0.3);
    base.receiveShadow = true;
    scene.add(panel, face, base);
    let bars = [], time = 0;
    const UNIT = 2.987; // height of a score of 1 on the printed scale
    set = (vals) => {
      bars.forEach((b) => (b.geometry.dispose(), b.material.dispose()));
      group.clear();
      const w = 12.6 / Math.max(vals.length, 12);
      bars = vals.map((value, i) => {
        const h = Math.max(0.07, Math.abs(value) * UNIT);
        const b = new THREE.Mesh(new host.RoundedBoxGeometry(w * 0.72, h, 0.42, 2, Math.min(w * 0.3, h / 2, 0.08)),
          new THREE.MeshPhysicalMaterial({ color: tone(value), metalness: 0.55, roughness: 0.3, clearcoat: 0.6 }));
        b.position.set(-5.95 + w * (i + 0.5), 0, -0.32);
        b.userData = { value, i, h, sign: value <= -0.05 ? -1 : 1, delay: (i / vals.length) * 1.2 };
        b.scale.y = 0.001;
        b.castShadow = true;
        group.add(b);
        return b;
      });
      time = 0;
      host.invalidate();
    };
    set(values);
    let fitted = "";
    return {
      pickables: () => bars,
      describe: (hit) => `Line ${hit.object.userData.i + 1}\nscore ${fmt(hit.object.userData.value)}`,
      tick: (dt, elapsed, still, view) => {
        let reframed = false;
        const size = `${el.clientWidth}x${el.clientHeight}`;
        if (size !== fitted && el.clientWidth) {
          fitted = size;
          const tan = Math.tan((camera.fov * Math.PI) / 360), aspect = el.clientWidth / el.clientHeight;
          view.dist = Math.max(10.4 / 2 / tan, 18.6 / 2 / tan / aspect);
          reframed = true;
        }
        time += dt;
        if (time > 2.4) return reframed;
        for (const b of bars) {
          const k = still ? 1 : Math.max(0, Math.min(1, (time - b.userData.delay) / 0.8));
          const e = Math.max(0.001, 1 - Math.pow(1 - k, 3));
          b.scale.y = e;
          b.position.y = (b.userData.sign * b.userData.h * e) / 2;
        }
        return true;
      },
    };
  }, { dist: 22, pitch: 0.12, yaw: 0.16, fit: 0.1, fov: 32, target: [0, -0.3, 0], shadows: true, sun: 1.6, minPitch: -0.1, label: "Sentiment of each line in order", ...opts });
  ctl.set = (vals) => set(vals);
  return ctl;
}
