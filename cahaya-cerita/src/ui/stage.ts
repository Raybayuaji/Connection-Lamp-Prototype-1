import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bounds, type Mesh } from '../core/mesh.ts';

const vertex = /* glsl */ `
  attribute float thickness;
  attribute float inner;
  centroid varying float vT;
  centroid varying float vInner;
  varying vec3 vP;
  void main() {
    vT = thickness; vInner = inner;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// Beer-Lambert: light left after t mm is exp(-k t). No scattering, so real prints look softer.
const fragment = /* glsl */ `
  uniform float uLit, uK, uStrength, uOpaque;
  uniform float uRadius;  // cylinder inner radius, 0 for panels
  uniform float uPuckZ;
  uniform vec3 uCentre;
  uniform float uSpan;
  centroid varying float vT, vInner;
  varying vec3 vP;
  void main() {
    vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
    if (dot(n, cameraPosition - vP) < 0.0) n = -n;
    float key = max(dot(n, normalize(vec3(-0.75, -0.55, 0.5))), 0.0);
    float sky = 0.5 + 0.5 * n.z;
    vec3 stuff = mix(vec3(0.83, 0.78, 0.71), vec3(0.30, 0.19, 0.13), uOpaque);
    vec3 day = stuff * (0.24 + 0.2 * sky + 0.62 * key);

    // Light reaching the back of the wall.
    float e;
    if (uRadius > 0.0) {
      float h = max(vP.z - uPuckZ, 0.0) / uRadius;
      float direct = h / pow(1.0 + h * h, 2.0) / 0.325; // upward puck on a vertical wall
      e = 0.5 + 0.5 * direct;                           // plus light bounced around inside
    } else {
      float d = length(vP - uCentre) / uSpan;
      e = 0.72 + 0.28 * exp(-3.0 * d * d);
    }
    float through = exp(-uK * vT);
    vec3 tint = mix(vec3(1.0, 0.40, 0.12), vec3(1.0, 0.76, 0.46), smoothstep(0.0, 0.45, through));
    vec3 lit = tint * through * e * uStrength * 3.4;
    lit = mix(lit, vec3(1.0, 0.80, 0.54) * e * uStrength * 1.1, smoothstep(0.5, 1.0, vInner));
    lit += stuff * vec3(0.03, 0.02, 0.018) * (0.4 + key);   // the dim room
    if (uOpaque > 0.5)
      lit = stuff * (vec3(0.10, 0.07, 0.06) * (0.4 + key) + vec3(1.0, 0.6, 0.3) * 0.4 * uStrength * max(n.z, 0.0));
    lit = lit / (1.0 + max(max(lit.r, max(lit.g, lit.b)) - 0.8, 0.0)); // hold the hue when bright
    gl_FragColor = vec4(mix(day, lit, uLit), 1.0);
    #include <colorspace_fragment>
  }`;

const glowFragment = /* glsl */ `
  uniform float uAmount, uShade;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float g = pow(max(1.0 - d, 0.0), 2.4);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) / 255.0;
    gl_FragColor = vec4(vec3(1.0, 0.56, 0.26) * (g * uAmount + grain * step(d, 1.0) * uAmount), g * uShade);
  }`;

export interface Part {
  mesh: Mesh;
  opaque?: boolean;
  lift?: number;
}
export interface Look { k: number; strength: number; radius: number; puckZ: number }

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 8000);
  private orbit: OrbitControls;
  private group = new THREE.Group();
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private pool: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private mats: THREE.ShaderMaterial[] = [];
  private lit = 1;
  private litTarget = 1;
  private strength = 1;
  private framed = '';
  private queued = false;
  private last = 0;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(-60, -400, 120);
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enablePan = false;
    this.orbit.maxPolarAngle = Math.PI * 0.54;
    this.orbit.listenToKeyEvents(canvas);
    this.orbit.addEventListener('change', () => this.draw());
    canvas.addEventListener('keydown', (e) => {
      const turn = { ArrowLeft: -0.12, ArrowRight: 0.12 }[e.key];
      if (!turn) return;
      e.preventDefault();
      this.camera.position.sub(this.orbit.target).applyAxisAngle(this.camera.up, turn).add(this.orbit.target);
      this.orbit.update();
    });
    const glow = () => new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: glowFragment,
        uniforms: { uAmount: { value: 0 }, uShade: { value: 0 } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        // Colour adds light; alpha takes it away. One quad does both glow and shadow.
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.halo = glow();
    this.halo.renderOrder = -2;
    this.halo.material.depthTest = false;
    this.pool = glow();
    this.pool.renderOrder = -1;
    this.scene.add(this.halo, this.pool, this.group);
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  private resize() {
    // The canvas fills the room; the subject is centred in the space beside the panel.
    const { clientWidth: full, clientHeight: h } = this.canvas;
    const w = this.canvas.parentElement!.clientWidth;
    if (!w || !h) return;
    this.renderer.setSize(full, h, false);
    this.camera.aspect = w / h;
    if (full > w) this.camera.setViewOffset(w, h, w - full, 0, full, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.framed = '';
    this.frame();
    this.draw();
  }

  setLit(on: boolean) {
    this.litTarget = on ? 1 : 0;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.lit = this.litTarget;
    this.draw();
  }

  setLook(l: Look) {
    this.strength = l.strength;
    for (const m of this.mats) {
      m.uniforms.uK.value = l.k;
      m.uniforms.uStrength.value = l.strength;
      m.uniforms.uRadius.value = l.radius;
      m.uniforms.uPuckZ.value = l.puckZ;
    }
    this.draw();
  }

  /** Replaces what stands on the table. `view` names it; the camera only reframes when that or the size changes. */
  show(parts: Part[], view: string) {
    for (const c of this.group.children) (c as THREE.Mesh).geometry.dispose();
    this.mats.forEach((m) => m.dispose());
    this.mats = [];
    this.group.clear();
    for (const p of parts) {
      const g = new THREE.BufferGeometry();
      const n = p.mesh.positions.length / 3;
      g.setAttribute('position', new THREE.BufferAttribute(p.mesh.positions, 3));
      g.setAttribute('thickness', new THREE.BufferAttribute(p.mesh.thickness ?? new Float32Array(n), 1));
      g.setAttribute('inner', new THREE.BufferAttribute(p.mesh.inner ?? new Float32Array(n), 1));
      g.setIndex(new THREE.BufferAttribute(p.mesh.indices, 1));
      const m = new THREE.ShaderMaterial({
        vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide,
        transparent: true, // fully opaque, but sorted after the halo so the halo stays behind
        uniforms: {
          uLit: { value: this.lit }, uK: { value: 1 }, uStrength: { value: 1 }, uOpaque: { value: p.opaque ? 1 : 0 },
          uRadius: { value: 0 }, uPuckZ: { value: 0 }, uCentre: { value: new THREE.Vector3() }, uSpan: { value: 1 },
        },
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.z = p.lift ?? 0;
      mesh.renderOrder = 1;
      this.mats.push(m);
      this.group.add(mesh);
    }
    this.view = view;
    this.frame();
    this.draw();
  }
  private view = '';

  private frame() {
    if (!this.group.children.length) return;
    const box = new THREE.Box3();
    for (const c of this.group.children as THREE.Mesh[]) {
      const b = bounds((c.geometry as THREE.BufferGeometry).attributes.position.array as Float32Array);
      box.expandByPoint(new THREE.Vector3(...b.min).setZ(b.min[2] + c.position.z));
      box.expandByPoint(new THREE.Vector3(...b.max).setZ(b.max[2] + c.position.z));
    }
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    for (const m of this.mats) {
      m.uniforms.uCentre.value.copy(centre);
      m.uniforms.uSpan.value = span;
    }
    this.halo.position.copy(centre);
    this.halo.scale.setScalar(span * 3.6);
    this.pool.position.set(centre.x, centre.y, -0.4);
    this.pool.scale.set(Math.max(size.x, size.y) * 2.6 + 40, size.y * 2.2 + size.x * 1.1 + 30, 1);

    const key = [this.view, ...[size.x, size.y, size.z].map((v) => Math.round(v / 4)), this.camera.aspect.toFixed(2)].join();
    if (key === this.framed) return;
    const sameView = this.framed.split(',')[0] === this.view;
    this.framed = key;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const across = Math.hypot(size.x, size.y);
    const dist = Math.max((size.z * 0.5) / (half * 0.62), (across * 0.5) / (half * this.camera.aspect * 0.78)) + size.y / 2;
    const dir = sameView
      ? this.camera.position.clone().sub(this.orbit.target).normalize()
      : new THREE.Vector3(-0.34, -1, this.view === 'base' ? 0.75 : 0.24).normalize();
    this.orbit.target.copy(centre).setZ(centre.z - size.z * 0.06);
    this.camera.position.copy(this.orbit.target).addScaledVector(dir, dist);
    this.camera.near = dist / 50;
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.orbit.minDistance = dist * 0.25;
    this.orbit.maxDistance = dist * 3;
    this.orbit.update();
  }

  private draw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame((now) => {
      this.queued = false;
      const dt = Math.min(200, now - (this.last || now - 16)); // same fade on slow and fast screens
      this.last = this.lit === this.litTarget ? 0 : now;
      const gap = this.litTarget - this.lit;
      this.lit = Math.abs(gap) < 0.004 ? this.litTarget : this.lit + gap * (1 - Math.exp(-dt / 220));
      const amount = this.view === 'base' ? 0.35 : 1;
      for (const m of this.mats) m.uniforms.uLit.value = this.lit;
      this.halo.quaternion.copy(this.camera.quaternion);
      this.halo.material.uniforms.uAmount.value = this.lit * 0.3 * amount * this.strength;
      this.pool.material.uniforms.uAmount.value = this.lit * 0.42 * amount * this.strength;
      this.pool.material.uniforms.uShade.value = (1 - this.lit) * 0.5;
      this.renderer.render(this.scene, this.camera);
      if (this.lit !== this.litTarget) this.draw();
    });
  }
}
