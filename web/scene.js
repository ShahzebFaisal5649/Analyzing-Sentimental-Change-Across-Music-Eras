// three.js stage: lazy, paused off screen, camera tweening, orbit, picking, scroll progress.
// "three" and "three/addons/" are pinned by the import map in the HTML files.
export const reducedMotion = () =>
  document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

// Stages marked "eager" are built one after another while the visitor is still at the top of the page,
// so no shader compiling or texture upload lands in the middle of a scroll.
let queue = Promise.resolve();

export function createStage(el, build, opts = {}) {
  const ctl = { flyTo() {}, refresh() {}, dispose() {}, api: null };
  el.classList.add("stage");
  const note = Object.assign(document.createElement("p"), { className: "stage-note", textContent: "Setting up the 3D view" });
  note.setAttribute("role", "status");
  el.append(note);
  el.classList.add("loading");
  if (!webglOk()) {
    el.classList.remove("loading");
    el.classList.add("no-webgl");
    note.textContent = opts.fallback || "This device cannot show 3D. All figures are listed on the page.";
    return ctl;
  }
  let started = false, seen = false, disposed = false, pendingFly = null;
  let built;
  const done = new Promise((r) => (built = r));
  const begin = () => {
    if (started || disposed) return built();
    started = true;
    start().catch((e) => {
      console.warn(e);
      note.textContent = "The 3D view could not be loaded.";
      el.classList.remove("loading");
      el.classList.add("no-webgl");
      built();
    });
    return done;
  };
  if (opts.eager) queue = queue.then(() => Promise.race([begin(), new Promise((r) => setTimeout(r, 6000))]));
  const io = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting && !started) begin();
    },
    { rootMargin: "900px" } // build before it scrolls into view, so shader compiling never stalls a visible scroll
  );
  io.observe(el);
  // "visible" follows the real viewport: nothing renders off screen.
  const near = new IntersectionObserver(([e]) => (seen = e.isIntersecting));
  near.observe(el);
  ctl.dispose = () => {
    disposed = true;
    io.disconnect();
    near.disconnect();
  };
  ctl.flyTo = (v) => (pendingFly = v);

  async function start() {
    const [THREE, { RGBELoader }, { RoundedBoxGeometry }] = await Promise.all([
      import("three"), import("three/addons/loaders/RGBELoader.js"), import("three/addons/geometries/RoundedBoxGeometry.js"),
    ]);
    if (disposed) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = opts.exposure ?? 1;
    renderer.shadowMap.enabled = !!opts.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    if (!opts.background) {
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", (opts.label || "3D view") + ". Arrow keys rotate" + (opts.zoom === false ? "." : ", plus and minus zoom."));
    } else canvas.setAttribute("aria-hidden", "true");
    el.prepend(canvas);
    const tip = Object.assign(document.createElement("div"), { className: "stage-tip", hidden: true });
    el.append(tip);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(opts.fov || 34, 1, 0.1, 500);
    const view = { yaw: opts.yaw ?? 0.6, pitch: opts.pitch ?? 0.55, dist: opts.dist ?? 16, tx: 0, ty: 0, tz: 0 };
    [view.tx, view.ty, view.tz] = opts.target || [0, 0, 0];
    scene.add(new THREE.HemisphereLight(0xfff8ec, 0x1a1712, 0.35));
    const sun = new THREE.DirectionalLight(0xfff1dc, opts.sun ?? 2.2);
    sun.position.set(...(opts.sunPos || [-7, 14, 8]));
    if (opts.shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.02;
      sun.shadow.radius = 5;
    }
    scene.add(sun);
    let envMap = null;
    const textures = [];
    const manager = new THREE.LoadingManager();
    new RGBELoader(manager).load("assets/studio.hdr", (hdr) => {
      const pmrem = new THREE.PMREMGenerator(renderer);
      envMap = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
      if (disposed) return envMap.dispose();
      scene.environment = envMap;
      scene.environmentIntensity = opts.env ?? 0.75;
    });
    // Show the canvas only when lighting and textures are all in, so nothing pops in afterwards.
    let shown = false;
    const show = async () => {
      if (shown || disposed) return;
      shown = true;
      await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]); // never wait for ever
      intro = reducedMotion() ? 1 : 0;
      resize();
      place();
      renderer.render(scene, camera); // upload textures and shadow maps now, not on first sight
      built();
      el.classList.remove("loading");
      el.classList.add("ready");
      dirty = true;
    };
    manager.onLoad = show;
    setTimeout(show, 8000);
    const loader = new THREE.TextureLoader(manager);
    const texture = (url, { srgb, repeat } = {}) => {
      const t = loader.load(url, () => (dirty = true));
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) (t.wrapS = t.wrapT = THREE.RepeatWrapping), t.repeat.set(...repeat);
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      textures.push(t);
      return t;
    };

    let dirty = true, intro = reducedMotion() ? 1 : 0;
    const api = build(THREE, scene, camera, { invalidate: () => (dirty = true), el, texture, RoundedBoxGeometry }) || {};
    ctl.api = api;
    ctl.refresh = () => (dirty = true);
    // camera tween
    let tween = null;
    ctl.flyTo = (to, ms = 1100) => {
      const from = { ...view }, goal = { ...view, ...to };
      if (to.target) [goal.tx, goal.ty, goal.tz] = to.target;
      if (reducedMotion()) {
        Object.assign(view, goal);
        dirty = true;
        return;
      }
      tween = { from, goal, t: 0, ms };
    };
    if (pendingFly) ctl.flyTo(pendingFly);

    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
    let drag = null, touched = false, moved = 0;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const hitAt = (e) => {
      if (!api.pickables) return null;
      const r = canvas.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      return ray.intersectObjects(api.pickables(), false)[0] || null;
    };
    const hover = (e) => {
      const hit = hitAt(e), text = hit && api.describe ? api.describe(hit) : null;
      api.hover?.(hit);
      tip.hidden = !text;
      canvas.style.cursor = hit && api.click ? "pointer" : "";
      if (text) {
        const r = canvas.getBoundingClientRect();
        tip.textContent = text;
        tip.style.left = clamp(e.clientX - r.left + 14, 8, Math.max(8, r.width - tip.offsetWidth - 8)) + "px";
        tip.style.top = clamp(e.clientY - r.top + 14, 8, Math.max(8, r.height - tip.offsetHeight - 8)) + "px";
      }
      dirty = true;
    };
    const rotate = (dx, dy) => {
      touched = true;
      tween = null;
      view.yaw -= dx;
      view.pitch = clamp(view.pitch + dy, opts.minPitch ?? 0.06, 1.45);
      dirty = true;
    };
    const zoom = (f) => {
      view.dist = clamp(view.dist * f, (opts.dist ?? 16) * 0.4, (opts.dist ?? 16) * 1.9);
      dirty = true;
    };
    if (!opts.background) {
      canvas.addEventListener("pointerdown", (e) => {
        drag = { x: e.clientX, y: e.clientY };
        moved = 0;
        canvas.setPointerCapture(e.pointerId);
        hover(e);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!drag) return hover(e);
        moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);
        rotate((e.clientX - drag.x) * 0.008, (e.clientY - drag.y) * 0.006);
        drag = { x: e.clientX, y: e.clientY };
      });
      canvas.addEventListener("pointerup", (e) => {
        if (drag && moved < 6 && api.click) {
          const hit = hitAt(e);
          if (hit) api.click(hit);
          dirty = true;
        }
        drag = null;
      });
      canvas.addEventListener("pointercancel", () => (drag = null));
      canvas.addEventListener("pointerleave", () => {
        tip.hidden = true;
        api.hover?.(null);
        dirty = true;
      });
      canvas.addEventListener("keydown", (e) => {
        const k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (k) rotate(...k);
        else if ((e.key === "+" || e.key === "=") && opts.zoom !== false) zoom(0.88);
        else if (e.key === "-" && opts.zoom !== false) zoom(1.14);
        else return;
        e.preventDefault();
      });
      const zooms = document.createElement("div");
      zooms.className = "stage-zoom";
      for (const [label, f, name] of [["+", 0.85, "Zoom in"], ["−", 1.18, "Zoom out"]]) {
        const b = Object.assign(document.createElement("button"), { textContent: label, type: "button" });
        b.setAttribute("aria-label", name);
        b.onclick = () => zoom(f);
        zooms.append(b);
      }
      if (opts.zoom !== false) el.append(zooms);
    }

    let last = performance.now(), elapsed = 0;
    const place = () => {
      // Keep a box of opts.fit (width over height) in view on tall screens.
      const narrow = Math.max(1, (opts.fit || 1.3) / camera.aspect);
      const ease = 1 - Math.pow(1 - intro, 3);
      const d = view.dist * narrow * (1 + (1 - ease) * 0.12), yaw = view.yaw - (1 - ease) * 0.22;
      camera.position.set(
        view.tx + d * Math.cos(view.pitch) * Math.sin(yaw),
        view.ty + d * Math.sin(view.pitch),
        view.tz + d * Math.cos(view.pitch) * Math.cos(yaw)
      );
      camera.lookAt(view.tx, view.ty, view.tz);
      if (opts.shift && el.clientWidth > 860)
        camera.setViewOffset(el.clientWidth, el.clientHeight, -el.clientWidth * opts.shift, 0, el.clientWidth, el.clientHeight);
      else camera.clearViewOffset();
    };
    renderer.setAnimationLoop((now) => {
      if (disposed || !el.isConnected) {
        renderer.setAnimationLoop(null);
        ro.disconnect();
        io.disconnect();
        near.disconnect();
        textures.forEach((t) => t.dispose());
        envMap?.dispose();
        api.dispose?.();
        scene.traverse((o) => {
          o.geometry?.dispose();
          [].concat(o.material || []).forEach((m) => (m.map?.dispose(), m.dispose()));
        });
        renderer.dispose();
        renderer.forceContextLoss();
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!seen || document.hidden) return;
      elapsed += dt;
      const still = reducedMotion();
      if (intro < 1 && shown) {
        intro = Math.min(1, intro + dt / 1.4);
        dirty = true;
      }
      if (tween) {
        tween.t = Math.min(1, tween.t + (dt * 1000) / tween.ms);
        const k = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - Math.pow(-2 * tween.t + 2, 3) / 2;
        for (const key in view) view[key] = tween.from[key] + (tween.goal[key] - tween.from[key]) * k;
        if (tween.t === 1) tween = null;
        dirty = true;
      } else if (!still && !drag && opts.spin && !touched) {
        view.yaw += dt * opts.spin;
        dirty = true;
      }
      if (api.tick?.(dt, elapsed, still, view)) dirty = true;
      if (!dirty) return;
      dirty = false;
      place();
      renderer.render(scene, camera);
    });
  }
  return ctl;
}
