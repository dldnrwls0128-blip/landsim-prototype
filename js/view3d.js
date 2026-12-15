import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

let renderer, scene, camera, controls, group, host;
export function init3D(el) {
  host = el;
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0xeef2f5);
  camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x99aabb, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-30, 60, 40); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60 });
  scene.add(sun);
  group = new THREE.Group(); scene.add(group);
  const ro = new ResizeObserver(resize); ro.observe(el); resize();
  (function loop() { requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); })();
}
function resize() { if (!host) return; const w = host.clientWidth || 600, h = host.clientHeight || 420; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }

const mat = (c, o = 1) => new THREE.MeshStandardMaterial({ color: c, transparent: o < 1, opacity: o, roughness: 0.8 });
function box(x, y, z, w, h, d, m, shadow = true) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.position.set(x + w / 2, y + h / 2, z + d / 2);
  g.castShadow = shadow; g.receiveShadow = true; group.add(g); return g;
}
function outline(x, z, w, d, color, y = 0.03, dashed = false) {
  const pts = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([a, b]) => new THREE.Vector3(a, y, b));
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const l = new THREE.Line(geo, dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.6, gapSize: 0.4 }) : new THREE.LineBasicMaterial({ color }));
  if (dashed) l.computeLineDistances(); group.add(l);
}

// res: engine 결과, opts.cutLevel: 이 층까지 표시(내부 배치 보이기)
export function render3D(res, site, opts = {}) {
  if (!group) return;
  group.clear();
  const S = res.site; const color = new THREE.Color(res.alt.color);
  // 지면·도로
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0xdfe6e9)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.position.set(S.W / 2, 0, S.D / 2); group.add(ground);
  const rw = site.roadWidth || 6;
  box(-40, -0.02, -rw, S.W + 80, 0.03, rw, mat(0x7f8c8d), false);
  box(0, 0, 0, S.W, 0.02, S.D, mat(0xc8e6c9), false);
  outline(0, 0, S.W, S.D, 0x555555, 0.06);
  outline(S.side, S.front, S.W - 2 * S.side, S.D - S.front - S.rear, 0xd35400, 0.08, true);
  const cut = opts.cutLevel || 999;
  for (const f of res.floors) {
    if (f.level > cut) continue;
    const p = f.plate; const showIn = f.level === cut && f.layout;
    box(p.x, f.z, p.y, p.w, 0.2, p.h, mat(0xb0b7bd)); // 슬래브
    if (f.level === 1) {
      const share = res.alt.ground === "piloti" ? 0.12 : res.alt.ground === "lobby" ? 0.2 : 0.55; const uh = p.h * share;
      box(p.x, 0.2, p.y + p.h - uh, p.w, f.h - 0.2, uh, mat(res.alt.ground === "retail" ? 0xf5cba7 : 0xd5dbdb, 0.92));
      for (let i = 0; i < 4; i++) for (const cx of [p.x + 0.2, p.x + p.w - 0.6]) box(cx, 0.2, p.y + 0.2 + i * ((p.h - uh - 0.6) / 3), 0.4, f.h - 0.2, 0.4, mat(0x95a5a6));
      const side = Math.sqrt(50.7); let x = p.x + 0.3;
      for (let t = 0; t < res.parking.towers; t++) { box(x, 0, p.y + p.h - uh - side - 0.2, side, f.h + 0.2, side, mat(0x5dade2, 0.85)); x += side + 0.3; }
      continue;
    }
    if (!f.layout) { box(p.x, f.z + 0.2, p.y, p.w, f.h - 0.2, p.h, mat(0xf5cba7, 0.9)); continue; }
    const L = f.layout;
    const H = f.h - 0.2;
    const core = L.core; box(p.x + core.x, f.z + 0.2, p.y + core.y, core.w, showIn ? H : H, core.h, mat(0x7b7d7d));
    L.units.forEach((u, i) => {
      const shade = color.clone().offsetHSL(0, 0, (i % 2) * 0.06 - 0.03);
      if (showIn) {
        // 내부 보기: 낮은 벽 + 가구 블록 (욕실·주방·침대만)
        const wallH = 1.1; const m = mat(shade);
        box(p.x + u.x, f.z + 0.2, p.y + u.y, u.w, wallH, 0.1, m); box(p.x + u.x, f.z + 0.2, p.y + u.y + u.h - 0.1, u.w, wallH, 0.1, m);
        box(p.x + u.x, f.z + 0.2, p.y + u.y, 0.1, wallH, u.h, m); box(p.x + u.x + u.w - 0.1, f.z + 0.2, p.y + u.y, 0.1, wallH, u.h, m);
        const bw = Math.min(1.7, u.w * 0.5), bd = Math.min(2.3, u.h * 0.4);
        const nearCorr = Math.abs(u.y + u.h - L.corridor.y) < 0.05; // 복도가 +y 쪽
        const by = nearCorr ? u.y + u.h - bd : u.y;
        box(p.x + u.x + 0.1, f.z + 0.2, p.y + by, bw, 2.2, bd, mat(0xd6eaf8, 0.8));
        const bedY = nearCorr ? u.y + 0.3 : u.y + u.h - 2.3;
        if (u.h > 4.5) box(p.x + u.x + (u.w - 1.6) / 2, f.z + 0.2, p.y + bedY, Math.min(1.6, u.w - 0.6), 0.5, 2.0, mat(0xfdfefe));
        box(p.x + u.x + u.w - 0.7, f.z + 0.2, p.y + (nearCorr ? u.y + u.h - 2.7 : u.y + 0.9), 0.6, 0.9, 1.8, mat(0xa04000));
      } else {
        box(p.x + u.x + 0.05, f.z + 0.2, p.y + u.y + 0.05, u.w - 0.1, H, u.h - 0.1, mat(shade, 0.95));
      }
    });
    const c = L.corridor; box(p.x + c.x, f.z + 0.2, p.y + c.y, c.w, showIn ? 0.05 : H * 0.98, c.h, mat(0xecf0f1, showIn ? 1 : 0.6));
  }
  if (site.heightLimit > 0 && opts.showLimit !== false) {
    const lim = new THREE.Mesh(new THREE.PlaneGeometry(S.W, S.D), new THREE.MeshBasicMaterial({ color: 0xe74c3c, transparent: true, opacity: 0.12, side: THREE.DoubleSide }));
    lim.rotation.x = -Math.PI / 2; lim.position.set(S.W / 2, site.heightLimit, S.D / 2); group.add(lim);
    outline(0, 0, S.W, S.D, 0xe74c3c, site.heightLimit);
  }
  const top = res.height;
  if (!opts.keepCamera) {
    const target = new THREE.Vector3(S.W / 2, Math.min(top, cut < 999 ? (res.floors.find((f) => f.level === cut)?.z || top) : top) / 2, S.D / 2);
    controls.target.copy(target);
    const dist = Math.max(S.W, S.D, top) * 1.9;
    camera.position.set(target.x - dist * 0.75, target.y + dist * 0.8, target.z - dist * 0.9);
  }
}
export function snapshot() { return renderer ? renderer.domElement.toDataURL("image/png") : null; }
