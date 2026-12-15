import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildModel, modelSolids } from "./geom.js";
import { solarAzAlt } from "./surround.js";
import { solidVisible } from "./buildsched.js";

let renderer, scene, camera, controls, world, content, host, sun, hemi;

const COLOR = {
  SLAB: 0xd5dbe0, WALL: 0xf3efe6, WINDOW: 0x9fd8ea, UNIT: 0xffffff, ROOF: 0xb7c0c7, STAIR: 0x4b5563,
  ELEV: 0x374151, SHAFT: 0xd97706, RETAIL: 0xf0c9a0, LOBBY: 0xd9d3cb, PARK: 0x8fb8d6, RAMP: 0x9aa3ad,
  ELEC: 0xe6c229, GEN: 0xe09f3e, MECH: 0x4aa3df, FIRE: 0xd64545, WATER: 0x3d8eb9, SEWER: 0x8d6a3a,
  EXCAV: 0xc4a574, ODU: 0x94a3b8, CORR: 0xeef2f4,
};
const DISC = {
  arch: ["SLAB", "WALL", "WINDOW", "UNIT", "ROOF", "ELEV", "STAIR", "RETAIL", "LOBBY", "PARK", "RAMP", "CORR"],
  mech: ["MECH", "WATER", "ODU"],
  elec: ["ELEC", "GEN", "SHAFT"],
  fire: ["FIRE", "STAIR"],
  civil: ["EXCAV", "SEWER", "STORM", "RAMP"],
};

function hexOf(h) {
  return parseInt(String(h).replace("#", ""), 16);
}
function lookColor(layer, look) {
  if (!look) return null;
  if (layer === "WALL" || layer === "SLAB") return hexOf(look.wall);
  if (layer === "WINDOW") return hexOf(look.frame || look.glassInk || look.glass);
  if (layer === "ROOF") return hexOf(look.roof);
  if (layer === "RETAIL" || layer === "LOBBY") return hexOf(look.base);
  return null;
}
const texCache = new Map();
function facadeTexture(look) {
  const key = (look.kind || "flat") + "|" + look.wall + "|" + (look.frame || "");
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  const wall = look.wall || "#cccccc";
  const line = look.wallInk || "#888888";
  if (look.kind === "brick") {
    g.fillStyle = look.frame || "#efe6d8";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = wall;
    for (let row = 0; row < 8; row++) {
      const off = row % 2 ? 16 : 0;
      for (let col = -1; col < 4; col++) g.fillRect(col * 34 + off + 1, row * 16 + 1, 30, 13);
    }
  } else if (look.kind === "stone") {
    g.fillStyle = wall;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = line;
    g.lineWidth = 1;
    for (let y = 0; y < 128; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke();
    }
    for (let x = 0; x < 128; x += 42) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke();
    }
    g.fillStyle = "rgba(90,84,74,0.08)";
    for (let i = 0; i < 40; i++) g.fillRect((i * 37) % 128, (i * 19) % 128, 3, 2);
  } else if (look.kind === "metal") {
    g.fillStyle = wall;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = look.roof || "#2a2622";
    for (let x = 0; x < 128; x += 16) g.fillRect(x, 0, 3, 128);
    g.fillStyle = "rgba(255,220,180,0.16)";
    g.fillRect(0, 0, 128, 18);
  } else {
    g.fillStyle = wall;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(look.kind === "metal" ? 1.2 : 2.4, look.kind === "brick" ? 3.2 : 2.2);
  texCache.set(key, tex);
  return tex;
}
function applyMood(look, showSun) {
  if (!look || !showSun) {
    hemi.color.set(0xfffaf3);
    hemi.groundColor.set(0x8aa0b4);
    hemi.intensity = showSun ? 1.05 : 1.45;
    return;
  }
  hemi.color.set(hexOf(look.sky));
  hemi.groundColor.set(hexOf(look.base || "#8aa0b4"));
  if (look.kind === "stone") { hemi.intensity = 1.35; sun.intensity = 0.72; }
  else if (look.kind === "metal") { hemi.intensity = 0.62; sun.intensity = 1.75; }
  else { hemi.intensity = 0.9; sun.intensity = 1.4; }
}
function layerOn(layer, disc) {
  if (!disc) return true;
  const keys = Object.keys(DISC).filter((k) => DISC[k].includes(layer));
  if (!keys.length) return disc.arch !== false;
  return keys.some((k) => disc[k] !== false);
}

export function init3D(el) {
  host = el;
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.localClippingEnabled = true;
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe7edf2);
  camera = new THREE.PerspectiveCamera(40, 1, 0.4, 2000);
  renderer.domElement.style.touchAction = "none";
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 1.05;
  controls.enablePan = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  hemi = new THREE.HemisphereLight(0xfffaf3, 0x8aa0b4, 1.15);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff5e6, 1.55);
  sun.position.set(-28, 48, 32);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 50, top: 40, bottom: -40, near: 1, far: 180 });
  scene.add(sun);
  scene.add(sun.target);
  world = new THREE.Group();
  scene.add(world);
  content = new THREE.Group();
  world.add(content);
  new ResizeObserver(resize).observe(el);
  resize();
  (function loop() { requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); })();
}
function resize() {
  if (!host) return;
  const w = host.clientWidth || 640, h = host.clientHeight || 420;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function mat(color, opacity, planes, rough = 0.72) {
  return new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.04,
    transparent: opacity < 1, opacity,
    clippingPlanes: planes, clipShadows: true, side: THREE.FrontSide,
  });
}

let imageryToken = 0;

export function render3D(res, site, opts = {}) {
  if (!content) return;
  content.clear();
  imageryToken += 1;
  const depth = opts.basementDepth ?? 4;
  const model = buildModel(res, site, { basementDepth: depth, excavMargin: opts.excavMargin ?? 1, facade: opts.look?.facade || null });
  const showSun = opts.sun !== false;
  scene.background = new THREE.Color(opts.look?.sky ? hexOf(opts.look.sky) : 0xe7edf2);
  if (opts.look?.sun) sun.color = new THREE.Color(hexOf(opts.look.sun));
  else sun.color = new THREE.Color(0xfff5e6);
  sun.castShadow = showSun;
  sun.intensity = showSun ? 1.55 : 0.15;
  hemi.intensity = showSun ? 1.05 : 1.45;
  const real = opts.sceneMode === "context" && opts.surround?.ok;
  const cut = opts.section == null ? 1 : opts.section;
  const planes = [];
  if (cut < 0.985) {
    const x = res.floors[0].plate.x + res.floors[0].plate.w * cut;
    planes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), x));
  }
  const S = res.site;
  sun.target.position.set(S.W / 2, Math.min(8, res.height * 0.3), S.D / 2);
  sun.target.updateMatrixWorld();
  if (showSun) aimSun(opts, real, S);
  applyMood(opts.look, showSun);
  const rw = site.roadWidth || 6;
  const span = real ? 280 : 160;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span), mat(0xe4ebe4, 1, planes, 1));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(S.W / 2, -0.04, S.D / 2);
  ground.receiveShadow = true;
  content.add(ground);
  if (!real) addBox(-8, -0.03, -rw, S.W + 16, 0.04, rw, mat(0x8b939c, 1, planes, 0.9), false);
  addBox(0, 0, 0, S.W, 0.03, S.D, mat(0xd7ead6, 1, planes, 1), false);
  outline(0, 0, S.W, S.D, 0x334155, 0.06);
  outline(S.side, S.front, S.W - 2 * S.side, S.D - S.front - S.rear, 0xc2410c, 0.08, true);
  if (!real) {
    for (const n of model.context.neighbors) {
      addBox(n.x, 0, n.y, n.w, n.elev, n.h, mat(0xb7c0c8, 0.28, planes), false);
    }
  } else {
    drawReal(opts.surround, S, planes, imageryToken);
    Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 320 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  if (model.depth > 0) outline(model.excav.x, model.excav.y, model.excav.w, model.excav.h, 0x92400e, 0.05, true);
  for (const pipe of model.pipes) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(pipe.x1, -0.4, pipe.y1),
      new THREE.Vector3(pipe.x2, -0.8, pipe.y2),
    ]);
    content.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: pipe.layer === "SEWER" ? 0x854d0e : 0x0369a1 })));
  }
  const explode = opts.explode || 0;
  const solids = modelSolids(model, res).filter((s) => layerOn(s.layer, opts.disciplines));
  const isolate = opts.isolate || 0;
  for (const s of solids) {
    if (opts.build && !solidVisible(s, opts.build)) continue;
    if (isolate && s.floor !== isolate && s.floor !== 99 && s.layer !== "EXCAV") continue;
    const color = s.layer === "UNIT" ? new THREE.Color(res.alt.color) : new THREE.Color(lookColor(s.layer, opts.look) ?? COLOR[s.layer] ?? 0xcccccc);
    const glass = s.layer === "WINDOW";
    const faint = s.layer === "UNIT" || s.layer === "EXCAV" || s.layer === "PARK";
    const opacity = glass ? (opts.look ? 0.62 : 0.38) : s.layer === "EXCAV" ? 0.35 : (s.layer === "UNIT" && opts.look) ? 0.16 : faint ? 0.55 : 1;
    const rough = glass ? (opts.look?.kind === "metal" ? 0.18 : 0.12) : (opts.look && (s.layer === "WALL" || s.layer === "ROOF" || s.layer === "SLAB") ? opts.look.rough : 0.78);
    const m = mat(color, opacity, planes, rough);
    const shell = opts.build && (opts.build.id === "frame" || opts.build.id === "found" || opts.build.id === "earth");
    if (opts.look && s.layer === "WALL" && opts.look.kind && !shell) {
      m.map = facadeTexture(opts.look);
      m.color.set(0xffffff);
    }
    if (opts.look && (s.layer === "WALL" || s.layer === "ROOF")) m.metalness = s.layer === "ROOF" && opts.look.kind === "metal" ? opts.look.metal : (s.layer === "WALL" ? opts.look.metal : 0.04);
    if (glass) { m.transparent = true; m.roughness = opts.look?.kind === "metal" ? 0.16 : 0.08; m.metalness = opts.look?.kind === "metal" ? 0.45 : 0.08; }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.05, s.w), Math.max(0.05, s.h), Math.max(0.05, s.d)), m);
    const gap = (s.floor === 0 ? -1 : s.floor === 99 ? res.floors.length : s.floor === -1 ? -1 : s.floor - 1) * explode;
    mesh.position.set(s.x + s.w / 2, s.z + s.h / 2 + gap, s.y + s.d / 2);
    if (s.ramp) mesh.rotation.x = -0.35;
    mesh.castShadow = !glass && opacity > 0.7;
    mesh.receiveShadow = true;
    content.add(mesh);
  }
  if (opts.showRooms) {
    const floors = isolate ? model.floors.filter((f) => f.level === isolate) : model.floors;
    for (const f of floors) {
      const gap = (f.level - 1) * explode;
      for (const fu of f.furniture || []) {
        const col = fu.name === "욕실" ? 0xd6eaf8 : fu.name === "주방" ? 0xc4a484 : 0xf8fafc;
        addBox(fu.x, f.z + 0.28 + gap, fu.y, fu.w, fu.name === "침대" ? 0.45 : 0.9, fu.h, mat(col, 0.95, planes), true);
      }
    }
  }
  if (site.heightLimit > 0 && opts.showLimit !== false) {
    const lim = new THREE.Mesh(new THREE.PlaneGeometry(S.W + 2, S.D + 2), new THREE.MeshBasicMaterial({ color: 0xb91c1c, transparent: true, opacity: 0.13, side: THREE.DoubleSide, clippingPlanes: planes }));
    lim.rotation.x = -Math.PI / 2;
    lim.position.set(S.W / 2, site.heightLimit, S.D / 2);
    content.add(lim);
  }
  arrowNorth(S, site);
  if (!opts.keepCamera) {
    const top = res.height;
    const target = new THREE.Vector3(S.W / 2, Math.min(top, site.heightLimit || top) * 0.38, S.D / 2);
    controls.target.copy(target);
    const dist = Math.max(S.W, S.D, top) * (real ? 3.4 : 1.85);
    camera.position.set(target.x + dist * 0.15, target.y + dist * 0.72, target.z + dist * 0.95);
  }
  controls.update();
  renderer.render(scene, camera);
}

function addBox(x, y, z, w, h, d, m, shadow) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.05, w), Math.max(0.05, h), Math.max(0.05, d)), m);
  mesh.position.set(x + w / 2, y + h / 2, z + d / 2);
  mesh.castShadow = !!shadow;
  mesh.receiveShadow = true;
  content.add(mesh);
  return mesh;
}
function outline(x, z, w, d, color, y = 0.05, dashed = false) {
  const pts = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([a, b]) => new THREE.Vector3(a, y, b));
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const l = new THREE.Line(geo, dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.55, gapSize: 0.35 }) : new THREE.LineBasicMaterial({ color }));
  if (dashed) l.computeLineDistances();
  content.add(l);
}
function aimSun(opts, real, S) {
  const hour = opts.sunHour ?? 15;
  if (real && opts.surround) {
    const sunPos = solarAzAlt(opts.sunDate || "2026-12-15", hour, opts.surround.lat, opts.surround.lon);
    if (sunPos && sunPos.altitude > 0.02) {
      const r = 140;
      sun.position.set(
        S.W / 2 + Math.sin(sunPos.azimuth) * Math.cos(sunPos.altitude) * r,
        Math.sin(sunPos.altitude) * r,
        S.D / 2 + Math.cos(sunPos.azimuth) * Math.cos(sunPos.altitude) * r,
      );
      sun.intensity = 1.55;
      return;
    }
    sun.intensity = 0.2;
  }
  const az = ((hour - 12) / 6) * 1.1;
  sun.position.set(S.W / 2 + Math.sin(az) * 46, 26 + Math.cos((hour - 12) / 7) * 18, S.D / 2 + Math.cos(az) * 38);
  sun.intensity = 1.55;
}

function toSite(lon, lat, origin, S) {
  const east = (lon - origin.lon) * Math.PI / 180 * 6378137 * Math.cos(origin.lat * Math.PI / 180);
  const north = (lat - origin.lat) * Math.PI / 180 * 6378137;
  return { x: S.W / 2 + east, z: S.D / 2 + north };
}

function drawReal(data, S, planes, token) {
  const origin = { lon: data.lon, lat: data.lat };
  const line = (ring, color, y) => {
    if (!ring || ring.length < 2) return;
    const pts = ring.map(([lon, lat]) => {
      const p = toSite(lon, lat, origin, S);
      return new THREE.Vector3(p.x, y, p.z);
    });
    content.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color })));
  };
  line(data.parcel, 0xc2410c, 0.18);
  for (const road of data.roads || []) line(road, 0x334155, 0.1);
  for (const b of data.buildings || []) {
    if (!b.ring || b.ring.length < 4) continue;
    if (!(b.height > 0)) { line(b.ring, 0x64748b, 0.22); continue; }
    const shape = new THREE.Shape();
    b.ring.forEach(([lon, lat], i) => {
      const p = toSite(lon, lat, origin, S);
      if (i === 0) shape.moveTo(p.x, -p.z);
      else shape.lineTo(p.x, -p.z);
    });
    const geo = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat(0xb7c0c8, 0.9, planes, 0.86));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    content.add(mesh);
  }
  if (data.tiles?.length) loadImagery(data, S, token);
}

function loadImagery(data, S, token) {
  const tiles = data.tiles;
  const images = tiles.map(() => null);
  let left = tiles.length;
  const done = () => {
    left -= 1;
    if (left > 0 || token !== imageryToken) return;
    if (images.some((img) => !img)) {
      const note = document.getElementById("ctxNote");
      if (note) note.textContent = (note.textContent ? note.textContent + " " : "") + "위성 타일을 이 브라우저에서 깔지 못했습니다. 바닥은 평면으로 둡니다.";
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 256 * 3;
    canvas.height = 256 * 3;
    const g = canvas.getContext("2d");
    images.forEach((img, i) => g.drawImage(img, tiles[i].col * 256, tiles[i].row * 256));
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const nw = toSite(tiles[0].lon0, tiles[0].lat1, data, S);
    const se = toSite(tiles[8].lon1, tiles[8].lat0, data, S);
    const w = se.x - nw.x, d = se.z - nw.z;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(w), Math.abs(d)), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((nw.x + se.x) / 2, -0.02, (nw.z + se.z) / 2);
    mesh.receiveShadow = true;
    content.add(mesh);
  };
  tiles.forEach((tile, i) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { images[i] = img; done(); };
    img.onerror = () => done();
    img.src = tile.url;
  });
}

function arrowNorth(S, site) {
  const x = S.W + 2.2, z = S.D * 0.2;
  const pts = [new THREE.Vector3(x, 0.2, z), new THREE.Vector3(x, 0.2, z + 3.2)];
  content.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x111827 })));
  addBox(x - 0.15, 0.2, z + 2.7, 0.3, 0.05, 0.7, mat(0x111827, 1, []), false);
}

export function snapshot() { return renderer ? renderer.domElement.toDataURL("image/png") : null; }
