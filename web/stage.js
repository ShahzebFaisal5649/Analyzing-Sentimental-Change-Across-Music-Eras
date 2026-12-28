// Small three.js stage: lazy loaded, paused off screen, pointer and keyboard orbit, hover picking.
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function mountStage(el, build, opts = {}) {
  const fallback = el.querySelector(".stage-fallback");
  const tip = el.querySelector(".stage-tip");
  const fail = (msg) => {
    el.classList.add("no-webgl");
    if (fallback) fallback.hidden = false;
    const note = el.querySelector(".stage-loading");
    if (note) note.textContent = msg || "";
  };
  if (!webglOk()) return fail("3D view needs WebGL. The same data is in the tables on this page.");

  let started = false;
  const io = new IntersectionObserver(
    (entries) => {
      el.dataset.visible = entries[0].isIntersecting ? "1" : "";
      if (entries[0].isIntersecting && !started) {
        started = true;
        start().catch((e) => {
          console.warn(e);
          fail("The 3D view could not be loaded.");
        });
      }
    },
    { rootMargin: "120px" }
  );
  io.observe(el);

  async function start() {
    const THREE = await import(THREE_URL);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", (opts.label || "3D view") + ". Arrow keys rotate, plus and minus zoom.");
    el.prepend(canvas);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(opts.fov || 35, 1, 0.1, 400);
    const view = {
      yaw: opts.yaw ?? 0.6,
      pitch: opts.pitch ?? 0.6,
      dist: opts.dist ?? 14,
      target: new THREE.Vector3(...(opts.target || [0, 0, 0])),
    };
    scene.add(new THREE.HemisphereLight(0xffffff, opts.ground ?? 0x444444, opts.ambient ?? 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, opts.sun ?? 1.8);
    sun.position.set(6, 10, 4);
    scene.add(sun);

    const api = build(THREE, scene, camera) || {};
    const ray = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let dirty = true;
    let drag = null;
    let touched = false;

    const place = () => {
      const narrow = Math.max(1, (opts.fit || 1.25) / camera.aspect);
      const d = view.dist * narrow;
      camera.position.set(
        view.target.x + d * Math.cos(view.pitch) * Math.sin(view.yaw),
        view.target.y + d * Math.sin(view.pitch),
        view.target.z + d * Math.cos(view.pitch) * Math.cos(view.yaw)
      );
      camera.lookAt(view.target);
    };
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      dirty = true;
    };
    new ResizeObserver(resize).observe(el);
    resize();

    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const rotate = (dx, dy) => {
      touched = true;
      view.yaw -= dx;
      view.pitch = clamp(view.pitch + dy, opts.minPitch ?? 0.08, 1.45);
      dirty = true;
    };
    const zoom = (f) => {
      view.dist = clamp(view.dist * f, (opts.dist ?? 14) * 0.45, (opts.dist ?? 14) * 1.8);
      dirty = true;
    };

    const pick = (ev) => {
      if (!api.pickables || !tip) return;
      const r = canvas.getBoundingClientRect();
      mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      const hit = ray.intersectObjects(api.pickables(), false)[0];
      const text = hit ? api.describe(hit) : null;
      if (api.hover) api.hover(hit || null);
      tip.hidden = !text;
      if (text) {
        tip.textContent = text;
        tip.style.left = clamp(ev.clientX - r.left + 14, 8, Math.max(8, r.width - tip.offsetWidth - 8)) + "px";
        tip.style.top = clamp(ev.clientY - r.top + 14, 8, r.height - tip.offsetHeight - 8) + "px";
      }
      dirty = true;
    };

    canvas.addEventListener("pointerdown", (e) => {
      drag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      pick(e);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (drag) {
        rotate((e.clientX - drag.x) * 0.008, (e.clientY - drag.y) * 0.006);
        drag = { x: e.clientX, y: e.clientY };
      } else pick(e);
    });
    const release = () => (drag = null);
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => {
      if (tip) tip.hidden = true;
      if (api.hover) api.hover(null);
      dirty = true;
    });
    canvas.addEventListener("keydown", (e) => {
      const k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (k) rotate(k[0], k[1]);
      else if (e.key === "+" || e.key === "=") zoom(0.9);
      else if (e.key === "-") zoom(1.1);
      else return;
      e.preventDefault();
    });
    el.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => zoom(+b.dataset.zoom)));
    el.addEventListener("stage:refresh", () => (dirty = true));

    el.classList.add("ready");
    api.ready?.(() => (dirty = true));
    let last = performance.now();
    renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!el.dataset.visible || document.hidden) return;
      if (!reduced.matches && !touched && !drag && opts.spin) {
        view.yaw += dt * opts.spin;
        dirty = true;
      }
      if (api.tick && api.tick(dt, reduced.matches)) dirty = true;
      if (!dirty) return;
      dirty = false;
      place();
      renderer.render(scene, camera);
    });
  }
}
