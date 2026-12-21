import * as THREE from "three";
import type { GameSlug } from "@nexus/shared-types";
import type { HubPortal } from "@/content/hub";

export interface HubSceneOptions {
  portals: readonly HubPortal[];
  reducedMotion: boolean;
  onHover: (slug: GameSlug | null) => void;
  onSelect: (slug: GameSlug) => void;
}

export interface HubSceneHandle {
  focus(slug: GameSlug | null): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

const RING_RADIUS = 15;
const CAMERA_DISTANCE = 34;
const CAMERA_HEIGHT = 13;
const DRIFT_SPEED = 0.05;
const DRAG_THRESHOLD = 6;

const SWIRL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SWIRL_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPower;
uniform vec3 uFrom;
uniform vec3 uTo;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float s = sin(a * 3.0 + r * 9.0 - uTime * 1.6) * 0.5 + 0.5;
  vec3 color = mix(uFrom, uTo, s) * uPower;
  gl_FragColor = vec4(color, smoothstep(1.0, 0.55, r) * 0.92);
}`;

interface PortalNode {
  slug: GameSlug;
  angle: number;
  group: THREE.Group;
  ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>;
  swirl: THREE.ShaderMaterial;
  baseEmissive: number;
  phase: number;
  highlight: number;
}

function shortestDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function createHubScene(container: HTMLElement, opts: HubSceneOptions): HubSceneHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "pan-y";
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#08090d");
  scene.fog = new THREE.Fog("#08090d", 38, 80);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight("#bcd4ff", "#1c1426", 1.6));
  const sun = new THREE.DirectionalLight("#fff1dc", 2.2);
  sun.position.set(12, 30, 18);
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);

  const rockGeo = keep(new THREE.CylinderGeometry(1, 0.32, 1, 7, 1));
  const topGeo = keep(new THREE.CylinderGeometry(1, 1, 0.12, 7));
  rockGeo.translate(0, -0.5, 0);

  const rockMat = keep(new THREE.MeshStandardMaterial({ color: "#2a2433", roughness: 0.95, flatShading: true }));
  const island = (radius: number, depth: number, topColor: THREE.ColorRepresentation) => {
    const g = new THREE.Group();
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.scale.set(radius, depth, radius);
    const top = new THREE.Mesh(topGeo, keep(new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.8, flatShading: true })));
    top.scale.set(radius, 1, radius);
    top.position.y = 0.06;
    g.add(rock, top);
    return g;
  };

  const center = island(7, 6, "#1c2330");
  scene.add(center);
  const coreMat = keep(
    new THREE.MeshStandardMaterial({ color: "#9a75ff", emissive: "#9a75ff", emissiveIntensity: 0.9, flatShading: true }),
  );
  const core = new THREE.Mesh(keep(new THREE.OctahedronGeometry(1.4)), coreMat);
  core.position.y = 4.2;
  const spire = new THREE.Mesh(
    keep(new THREE.ConeGeometry(1.1, 3.2, 6)),
    keep(new THREE.MeshStandardMaterial({ color: "#b58b5b", roughness: 0.6, flatShading: true })),
  );
  spire.position.y = 1.7;
  scene.add(core, spire);

  const torusGeo = keep(new THREE.TorusGeometry(1.7, 0.16, 10, 40));
  const discGeo = keep(new THREE.CircleGeometry(1.58, 40));
  const bridgeGeo = keep(new THREE.BoxGeometry(0.5, 0.08, 1));
  const hitGeo = keep(new THREE.SphereGeometry(3.4, 8, 6));
  const hitMat = keep(new THREE.MeshBasicMaterial({ visible: false }));
  const bridgeMat = keep(new THREE.MeshBasicMaterial({ color: "#69d9e8", transparent: true, opacity: 0.35 }));

  const hitTargets: THREE.Object3D[] = [];
  const portals: PortalNode[] = opts.portals.map((p, i) => {
    const angle = (i / opts.portals.length) * Math.PI * 2;
    const x = Math.sin(angle) * RING_RADIUS;
    const z = Math.cos(angle) * RING_RADIUS;

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.add(island(3.4, 3.4, p.palette.via));

    const baseEmissive = p.playable ? 1.4 : 0.45;
    const ring = new THREE.Mesh(
      torusGeo,
      keep(
        new THREE.MeshStandardMaterial({ color: p.palette.accent, emissive: p.palette.accent, emissiveIntensity: baseEmissive, roughness: 0.4 }),
      ),
    );
    const swirl = keep(
      new THREE.ShaderMaterial({
        vertexShader: SWIRL_VERTEX,
        fragmentShader: SWIRL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPower: { value: p.playable ? 1 : 0.4 },
          uFrom: { value: new THREE.Color(p.palette.from) },
          uTo: { value: new THREE.Color(p.palette.to) },
        },
      }),
    );
    const gate = new THREE.Group();
    gate.position.y = 2.1;
    gate.add(ring, new THREE.Mesh(discGeo, swirl));
    group.add(gate);
    gate.lookAt(x * 2, 2.1, z * 2);

    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.y = 1.5;
    hit.userData.slug = p.slug;
    group.add(hit);
    hitTargets.push(hit);

    const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridge.scale.z = RING_RADIUS - 10.4;
    bridge.position.set((x * 8.7) / RING_RADIUS, 0.02, (z * 8.7) / RING_RADIUS);
    bridge.lookAt(0, 0.02, 0);
    scene.add(group, bridge);

    return { slug: p.slug, angle, group, ring, swirl, baseEmissive, phase: i * 1.3, highlight: 0 };
  });

  const starGeo = keep(new THREE.BufferGeometry());
  const starPos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    const theta = Math.random() * Math.PI * 2;
    const y = Math.random() * 1.6 - 0.4;
    const r = 70 + Math.random() * 30;
    starPos.set([Math.cos(theta) * r * Math.sqrt(1 - Math.min(y * y, 1)), y * r, Math.sin(theta) * r], i * 3);
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, keep(new THREE.PointsMaterial({ color: "#a9b0bd", size: 0.35, sizeAttenuation: true, fog: false }))));

  let yaw = 0.35;
  let targetYaw: number | null = null;
  let focused: GameSlug | null = null;
  let hovered: GameSlug | null = null;
  let paused = opts.reducedMotion;
  let visible = true;
  let time = 0;
  let last = performance.now();
  let frame = 0;
  let disposed = false;
  let dragging = false;
  let pointerDown = false;
  let downX = 0;
  let downYaw = 0;

  const placeCamera = () => {
    camera.position.set(Math.sin(yaw) * CAMERA_DISTANCE, CAMERA_HEIGHT, Math.cos(yaw) * CAMERA_DISTANCE);
    camera.lookAt(0, 0.5, 0);
  };

  const applyHighlights = (instant: boolean, dt: number) => {
    for (const p of portals) {
      const goal = p.slug === focused || p.slug === hovered ? 1 : 0;
      p.highlight = instant ? goal : p.highlight + (goal - p.highlight) * Math.min(1, dt * 8);
      p.ring.material.emissiveIntensity = p.baseEmissive + p.highlight * 1.6;
      p.group.scale.setScalar(1 + p.highlight * 0.12);
    }
  };

  const render = () => renderer.render(scene, camera);

  const tick = (now: number) => {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += dt;

    if (targetYaw !== null) {
      const delta = shortestDelta(yaw, targetYaw);
      yaw += delta * Math.min(1, dt * 3);
      if (Math.abs(delta) < 0.002) targetYaw = null;
    } else if (!dragging) {
      yaw += dt * DRIFT_SPEED;
    }
    for (const p of portals) {
      p.swirl.uniforms.uTime!.value = time;
      p.group.position.y = Math.sin(time * 0.8 + p.phase) * 0.35;
    }
    core.rotation.y += dt * 0.6;
    core.position.y = 4.2 + Math.sin(time * 1.2) * 0.25;
    applyHighlights(false, dt);
    placeCamera();
    render();
    schedule();
  };

  const schedule = () => {
    if (!frame && !paused && visible && !disposed && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  /** Rendu ponctuel quand l'animation est en pause (mouvement réduit ou pause demandée). */
  const refresh = () => {
    if (paused) {
      if (targetYaw !== null) {
        yaw = targetYaw;
        targetYaw = null;
      }
      applyHighlights(true, 0);
      placeCamera();
      render();
    }
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.fov = w < h ? 58 : 42;
    camera.updateProjectionMatrix();
    placeCamera();
    render();
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pick = (e: PointerEvent): GameSlug | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(hitTargets, false)[0];
    return (hit?.object.userData.slug as GameSlug | undefined) ?? null;
  };

  const setHovered = (slug: GameSlug | null) => {
    if (slug === hovered) return;
    hovered = slug;
    renderer.domElement.style.cursor = slug ? "pointer" : "grab";
    opts.onHover(slug);
    refresh();
  };

  const onPointerDown = (e: PointerEvent) => {
    pointerDown = true;
    dragging = false;
    downX = e.clientX;
    downYaw = yaw;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (pointerDown && Math.abs(e.clientX - downX) > DRAG_THRESHOLD) {
      dragging = true;
      targetYaw = null;
      yaw = downYaw - ((e.clientX - downX) / renderer.domElement.clientWidth) * Math.PI;
      renderer.domElement.style.cursor = "grabbing";
      refresh();
      return;
    }
    if (e.pointerType === "mouse") setHovered(pick(e));
  };
  const onPointerUp = (e: PointerEvent) => {
    if (pointerDown && !dragging) {
      const slug = pick(e);
      if (slug) opts.onSelect(slug);
    }
    pointerDown = false;
    dragging = false;
    if (e.pointerType === "mouse") renderer.domElement.style.cursor = hovered ? "pointer" : "grab";
  };
  const onPointerLeave = () => {
    pointerDown = false;
    dragging = false;
    setHovered(null);
  };
  const onVisibility = () => schedule();

  const canvas = renderer.domElement;
  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("pointercancel", onPointerLeave);
  document.addEventListener("visibilitychange", onVisibility);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    schedule();
  });
  intersection.observe(container);

  resize();
  applyHighlights(true, 0);
  schedule();

  return {
    focus(slug) {
      focused = slug;
      const node = portals.find((p) => p.slug === slug);
      if (node) targetYaw = node.angle;
      refresh();
    },
    setPaused(next) {
      paused = next;
      if (paused) {
        cancelAnimationFrame(frame);
        frame = 0;
        refresh();
      } else {
        schedule();
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointercancel", onPointerLeave);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
