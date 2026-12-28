import { createStage } from "./scene.js";

export const fmt = (v) => (v > 0 ? "+" : "") + v.toFixed(2);
const COL = { pos: 0x46b98a, neg: 0xe8573b, neu: 0xc9bfac, dim: 0x3b342e };
const tone = (v) => (v >= 0.05 ? COL.pos : v <= -0.05 ? COL.neg : COL.neu);

// A turntable: one pin per song, radius = decade, pin height = strength of the lyric score.
export function recordStage(el, data, { onPick, focus = null, ...opts } = {}) {
  const decades = data.decades.map((d) => d.decade);
  let current = focus, apply = () => {};
  const ctl = createStage(el, (THREE, scene, camera, host) => {
    const R0 = 1.7, R1 = 6.4, band = (R1 - R0) / decades.length;
    const deck = new THREE.Group();
    scene.add(deck);
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.7, 14.4), std(0x4a2f22, { roughness: 0.65 }));
    plinth.position.set(0.9, -0.75, 0);
    plinth.receiveShadow = true;
    const platter = new THREE.Mesh(new THREE.CylinderGeometry(R1 + 0.55, R1 + 0.6, 0.3, 128), std(0xa9a49a, { metalness: 0.85, roughness: 0.32 }));
    platter.position.y = -0.28;
    const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(R1 + 0.3, R1 + 0.3, 0.14, 160), std(0x141110, { metalness: 0.45, roughness: 0.3 }));
    vinyl.position.y = -0.07;
    vinyl.receiveShadow = true;
    deck.add(plinth, platter, vinyl);
    for (let r = R0; r <= R1 + 0.01; r += band / 7) {
      const edge = Math.abs((r - R0) / band - Math.round((r - R0) / band)) < 0.01;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, edge ? 0.018 : 0.006, 6, 200), std(edge ? 0x8a7f70 : 0x3b332c, { metalness: 0.5 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.004;
      deck.add(ring);
    }
    const labelDisc = new THREE.Mesh(new THREE.CylinderGeometry(R0 - 0.2, R0 - 0.2, 0.05, 72), std(0xb4341d, { roughness: 0.75 }));
    labelDisc.position.y = 0.02;
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.55, 24), std(0xe6e1d6, { metalness: 0.95, roughness: 0.2 }));
    spindle.position.y = 0.26;
    deck.add(labelDisc, spindle);
    // tonearm
    const chrome = std(0xd9d4c9, { metalness: 0.9, roughness: 0.25 });
    const arm = new THREE.Group();
    arm.position.set(7.6, 0, -4.6);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.7, 40), chrome);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.5, 24), chrome);
    post.position.y = 0.6;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.5, 1.35, -0.6), new THREE.Vector3(0, 1.35, 0), new THREE.Vector3(-0.7, 1.35, 3.4), new THREE.Vector3(-2.1, 1.15, 5.6)]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.09, 12), chrome);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.85), std(0x1d1a18));
    head.position.set(-2.25, 1.06, 5.85);
    head.rotation.y = -0.6;
    const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.55, 24), chrome);
    weight.position.set(0.55, 1.35, -0.7);
    weight.rotation.x = Math.PI / 2;
    arm.add(base, post, tube, head, weight);
    deck.add(arm);
    arm.traverse((o) => (o.castShadow = true));

    const n = data.tracks.length;
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), std(0xffffff), n);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 14, 10), std(0xffffff, { roughness: 0.3, metalness: 0.2 }), n);
    heads.castShadow = stems.castShadow = true;
    const pins = new THREE.Group();
    pins.add(stems, heads);
    deck.add(pins);
    const seen = {};
    const spots = data.tracks.map((t) => {
      const dec = Math.floor(t[2] / 10) * 10, i = decades.indexOf(dec), k = (seen[dec] = (seen[dec] || 0) + 1);
      const radius = R0 + band * i + band * (0.1 + 0.8 * ((k * 0.754877) % 1)), a = ((k * 0.618034) % 1) * Math.PI * 2;
      return { x: Math.cos(a) * radius, z: Math.sin(a) * radius, h: 0.14 + Math.abs(t[3]) * 3.4, dec, t, now: 0, goal: 0 };
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), color = new THREE.Color();
    let hovered = -1, growing = true;
    apply = () => {
      spots.forEach((p, i) => {
        const on = current === null || p.dec === current;
        p.goal = on ? p.h : 0.05;
        color.setHex(on ? tone(p.t[3]) : COL.dim);
        stems.setColorAt(i, color);
        heads.setColorAt(i, color);
      });
      stems.instanceColor.needsUpdate = heads.instanceColor.needsUpdate = true;
      growing = true;
      host.invalidate();
    };
    apply();
    const place = (dt, still) => {
      let moving = false;
      spots.forEach((p, i) => {
        p.now = still ? p.goal : p.now + (p.goal - p.now) * Math.min(1, dt * 5);
        if (Math.abs(p.goal - p.now) > 0.003) moving = true;
        const big = i === hovered ? 2.2 : 1;
        stems.setMatrixAt(i, m.compose(v.set(p.x, p.now / 2, p.z), q, s.set(1, Math.max(p.now, 0.001), 1)));
        heads.setMatrixAt(i, m.compose(v.set(p.x, p.now, p.z), q, s.set(big, big, big)));
      });
      stems.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
      heads.computeBoundingSphere();
      return moving;
    };
    place(0, true);
    spots.forEach((p) => (p.now = 0));
    return {
      pickables: () => [heads],
      describe: (hit) => {
        const t = spots[hit.instanceId].t;
        return `${t[0]}\n${t[1]}, ${t[2]}\nscore ${fmt(t[3])}`;
      },
      hover: (hit) => {
        const id = hit ? hit.instanceId : -1;
        if (id !== hovered) (hovered = id), (growing = true);
      },
      click: onPick && ((hit) => onPick(hit.instanceId)),
      tick: (dt, t, still) => {
        const was = growing;
        if (growing) growing = place(dt, still);
        return was;
      },
    };
  }, { dist: 23, pitch: 0.66, yaw: 0.45, fit: 1.5, target: [0.3, 0, 0.2], shadows: true, rim: 0xffd2a8, label: "Turntable with one pin per song", ...opts });
  ctl.setFocus = (d) => ((current = d), apply());
  return ctl;
}

// Decades x score bins, as a city of columns.
export function erasStage(el, data, opts = {}) {
  const BINS = 12;
  const grid = data.decades.map((d) => {
    const rows = data.tracks.filter((t) => Math.floor(t[2] / 10) * 10 === d.decade);
    const bins = Array(BINS).fill(0);
    rows.forEach((t) => bins[Math.max(0, Math.min(BINS - 1, Math.floor((t[3] + 0.3) / 0.05)))]++);
    return { decade: d.decade, total: rows.length, bins: bins.map((c) => ({ c, share: c / rows.length })) };
  });
  return createStage(el, (THREE, scene) => {
    const boxes = [];
    const floor = new THREE.Mesh(new THREE.BoxGeometry(BINS + 3, 0.2, grid.length * 1.3 + 1), new THREE.MeshStandardMaterial({ color: 0x2a2420 }));
    floor.position.y = -0.11;
    floor.receiveShadow = true;
    scene.add(floor);
    const sprite = (text, x, z) => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 64;
      const g = c.getContext("2d");
      g.fillStyle = "#f1e9da";
      g.font = "600 34px system-ui";
      g.textAlign = "center";
      g.fillText(text, 128, 44);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
      sp.position.set(x, 0.4, z);
      sp.scale.set(2.4, 0.6, 1);
      scene.add(sp);
    };
    grid.forEach((row, z) => {
      const pz = (z - (grid.length - 1) / 2) * 1.3;
      sprite(row.decade + "s", -BINS / 2 - 1.2, pz);
      row.bins.forEach((bin, i) => {
        const mid = -0.3 + (i + 0.5) * 0.05;
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1, 0.8), new THREE.MeshStandardMaterial({ color: tone(mid), roughness: 0.4, metalness: 0.15 }));
        box.userData = { decade: row.decade, from: mid - 0.025, to: mid + 0.025, ...bin, h: Math.max(0.03, bin.share * 9), delay: z * 0.08 + i * 0.03 };
        box.position.set(i - (BINS - 1) / 2, 0, pz);
        box.castShadow = box.receiveShadow = true;
        box.scale.y = 0.001;
        boxes.push(box);
        scene.add(box);
      });
    });
    sprite("negative", -BINS / 2 + 1.5, grid.length * 0.65 + 1);
    sprite("positive", BINS / 2 - 1.5, grid.length * 0.65 + 1);
    let time = 0;
    return {
      pickables: () => boxes,
      describe: (hit) => {
        const d = hit.object.userData;
        return `${d.decade}s, score ${d.from.toFixed(2)} to ${d.to.toFixed(2)}\n${d.c} songs (${Math.round(d.share * 100)}%)`;
      },
      tick: (dt, elapsed, still) => {
        time += dt;
        if (time > 2.6) return false;
        for (const b of boxes) {
          const k = still ? 1 : Math.max(0, Math.min(1, (time - b.userData.delay) / 0.9));
          const s = b.userData.h * (1 - Math.pow(1 - k, 3));
          b.scale.y = Math.max(0.001, s);
          b.position.y = s / 2;
        }
        return true;
      },
    };
  }, { dist: 22, pitch: 0.55, yaw: 0.35, fit: 1.6, shadows: true, label: "Share of songs per decade and score", ...opts });
}

// One column per lyric line: the emotional shape of a song.
export function arcStage(el, values, opts = {}) {
  let set = () => {};
  const ctl = createStage(el, (THREE, scene, camera, host) => {
    const group = new THREE.Group();
    scene.add(group);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.08, 3), new THREE.MeshStandardMaterial({ color: 0x3a322c }));
    floor.receiveShadow = true;
    scene.add(floor);
    let bars = [], time = 0;
    set = (vals) => {
      bars.forEach((b) => (b.geometry.dispose(), b.material.dispose()));
      group.clear();
      const w = 12.8 / Math.max(vals.length, 8);
      bars = vals.map((value, i) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 1, 1.4), new THREE.MeshStandardMaterial({ color: tone(value), roughness: 0.4 }));
        b.position.x = -6.4 + w * (i + 0.5);
        b.userData = { value, i, h: Math.max(0.05, Math.abs(value) * 3.2), sign: value < -0.049 ? -1 : 1, delay: (i / vals.length) * 1.2 };
        b.scale.y = 0.001;
        b.castShadow = true;
        group.add(b);
        return b;
      });
      time = 0;
      host.invalidate();
    };
    set(values);
    return {
      pickables: () => bars,
      describe: (hit) => `Line ${hit.object.userData.i + 1}\nscore ${fmt(hit.object.userData.value)}`,
      tick: (dt, elapsed, still) => {
        time += dt;
        if (time > 2.4) return false;
        for (const b of bars) {
          const k = still ? 1 : Math.max(0, Math.min(1, (time - b.userData.delay) / 0.8));
          const h = b.userData.h * (1 - Math.pow(1 - k, 3));
          b.scale.y = Math.max(0.001, h);
          b.position.y = (b.userData.sign * h) / 2;
        }
        return true;
      },
    };
  }, { dist: 17, pitch: 0.3, yaw: 0.35, fit: 1.9, minPitch: -0.2, label: "Sentiment of each line in order", ...opts });
  ctl.set = (vals) => set(vals);
  return ctl;
}
