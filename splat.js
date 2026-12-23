// Live 3D view of one rock, on PlayCanvas. Splats are sorted on the graphics card where the browser has
// WebGPU, so a fast turn stays clean. Phones and browsers without WebGPU get the smaller file.
//
// splat: { file, small, center: [x, y, z], distance, yaw, pitch }, in the splat's own units (y down, z away).
import * as pc from './vendor/playcanvas-2.25.0.min.mjs';

const UNIT = 10; // enlarge the scene so tiny splats keep their precision
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const rad = degrees => degrees * Math.PI / 180;

export async function show(canvas, splat, { progress = () => {}, ready = () => {} } = {}) {
  const phone = matchMedia('(pointer: coarse)').matches;
  const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2], antialias: false, alpha: false });
  const url = (phone || !device.isWebGPU) && splat.small || splat.file;
  const sharp = phone ? Math.min(devicePixelRatio, 2) : clamp(devicePixelRatio, 1.5, 2);
  let moving = sharp; // pixels per CSS pixel while turning: lowered only if this machine can't keep up

  const options = new pc.AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [pc.CameraComponentSystem, pc.GSplatComponentSystem];
  options.resourceHandlers = [pc.GSplatHandler, pc.TextureHandler]; // .sog stores its data as images
  const app = new pc.AppBase(canvas);
  app.init(options);
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.autoRender = false;
  const g = app.scene.gsplat;
  if (device.isWebGPU) g.dataFormat = pc.GSPLATDATA_LARGE;
  g.minPixelSize = 0; g.minContribution = 0;       // macro splats are tiny: keep them all
  g.antiAlias = true; g.antiAliasFilterSize = 0.1; // and soften the ones thinner than a pixel
  g.colorUpdateAngle = 2;

  const camera = new pc.Entity();
  camera.addComponent('camera', { clearColor: new pc.Color(0, 0, 0), nearClip: 0.05 * UNIT, farClip: 20 * UNIT, toneMapping: pc.TONEMAP_NONE });
  app.root.addChild(camera);

  let yaw, pitch, zoom, due = 0, width = 0, height = 0, ratio = sharp, still = 0;
  const draw = (frames = 4) => { due = Math.max(due, frames); };
  function aim() {
    const c = Math.cos(pitch), [x, y, z] = splat.center, d = splat.distance / zoom;
    camera.setPosition((x + Math.sin(yaw) * c * d) * UNIT, -(y - Math.sin(pitch) * d) * UNIT, -(z - Math.cos(yaw) * c * d) * UNIT);
    camera.lookAt(new pc.Vec3(x * UNIT, -y * UNIT, -z * UNIT));
    moved = true;
    draw();
  }
  function reset() { yaw = rad(splat.yaw || 0); pitch = rad(splat.pitch || 0); zoom = 1; aim(); }
  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    if (!width || !height) return;
    at(ratio);
    camera.camera.fov = 2 * Math.atan(height / 2 / Math.min(width * 1.85, height * 2.14)) * 180 / Math.PI;
    draw();
  }
  function at(density) {
    ratio = density;
    device.setResolution(Math.round(width * ratio), Math.round(height * ratio));
    draw();
  }
  function magnify(f) { zoom = clamp(zoom * f, 0.6, 4); aim(); }

  // One slow turn to show that it moves. Any touch ends it.
  let moved = false, idle = !matchMedia('(prefers-reduced-motion: reduce)').matches, turned = 0, visible = true, slow = 0;
  app.on('update', dt => {
    if (!visible) return;
    if (idle && loaded) { const step = Math.min(dt, 0.05) * 0.16; turned += step; yaw += step; aim(); if (turned > 2 * Math.PI) idle = false; }
    if (moved) { still = 0; if (ratio !== moving) at(moving); } else if (++still === 12 && ratio !== sharp) at(sharp);
    slow = moved && loaded && dt > 0.04 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 12 && moving > 0.8) { moving = Math.max(0.75, moving * 0.75); slow = 0; }
    moved = false;
    if (due > 0) { due--; app.renderNextFrame = true; }
  });
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) draw(); });
  seen.observe(canvas);
  const sized = new ResizeObserver(resize);
  sized.observe(canvas);

  const pointers = new Map();
  canvas.addEventListener('pointerdown', e => { idle = false; canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); canvas.classList.add('held'); });
  for (const end of ['lostpointercapture', 'pointercancel']) canvas.addEventListener(end, e => { pointers.delete(e.pointerId); if (!pointers.size) canvas.classList.remove('held'); });
  canvas.addEventListener('pointermove', e => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last[0], dy = e.clientY - last[1];
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [other] = [...pointers].find(([id]) => id !== e.pointerId).slice(1);
      const before = Math.hypot(last[0] - other[0], last[1] - other[1]);
      if (before > 5) magnify(Math.hypot(e.clientX - other[0], e.clientY - other[1]) / before);
    } else if (pointers.size === 1) {
      const rate = 2.7 / Math.max(450, Math.min(width, height)) / Math.max(1, zoom);
      yaw -= dx * rate; pitch = clamp(pitch + dy * rate, -0.35, 1.3); aim();
    }
  });
  // On the page the wheel scrolls. It zooms in full screen, or while Ctrl is held.
  canvas.addEventListener('wheel', e => {
    if (!e.ctrlKey && !document.fullscreenElement) return;
    e.preventDefault(); idle = false;
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    magnify(Math.exp(-clamp(pixels * (e.ctrlKey ? 0.006 : 0.00125), -0.16, 0.16)));
  }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (step) { yaw += step[0]; pitch = clamp(pitch + step[1], -0.35, 1.3); aim(); } else if (e.key === '+' || e.key === '=') magnify(1.25); else if (e.key === '-') magnify(0.8); else return;
    idle = false; e.preventDefault();
  });

  let loaded = false;
  app.start(); resize(); reset();
  const asset = new pc.Asset('rock', 'gsplat', { url, filename: url.split('/').pop() });
  asset.on('progress', (got, total) => progress(total ? got / total : 0));
  await new Promise((done, fail) => { asset.once('load', done); asset.once('error', e => fail(new Error(e))); app.assets.add(asset); app.assets.load(asset); });
  const rock = new pc.Entity();
  rock.addComponent('gsplat', { asset });
  rock.setEulerAngles(180, 0, 0);
  rock.setLocalScale(UNIT, UNIT, UNIT);
  app.root.addChild(rock);
  draw(60);
  let drawn = 0;
  await new Promise(done => { const on = () => { if (++drawn > 12) { app.off('frameend', on); done(); } }; app.on('frameend', on); });
  loaded = true;
  ready({ webgpu: device.isWebGPU, url });
  return { rest: () => { idle = false; }, magnify: f => { idle = false; magnify(f); }, reset: () => { idle = false; reset(); }, app, draw };
}
