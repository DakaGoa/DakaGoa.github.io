// Hero: a 3D "spectrum waterfall" of glowing ridge lines that pulse on a 145 BPM kick.
import * as THREE from 'three';

const canvas = document.querySelector('.hero-canvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pointer = { x: 0, y: 0, active: false };

addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
  pointer.active = true;
});

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch {
  canvas.remove(); // no WebGL: the CSS background carries the hero
}

if (renderer) {
  renderer.setClearColor(0x120b2e);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);

  const ROWS = 72, COLS = 220, WIDTH = 90, NEAR = 6, FAR = -70;
  const pos = new Float32Array(ROWS * COLS * 3);
  const index = [];
  for (let r = 0; r < ROWS; r++) {
    const z = NEAR + (FAR - NEAR) * (r / (ROWS - 1));
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      pos.set([(c / (COLS - 1) - 0.5) * WIDTH, 0, z], i * 3);
      if (c) index.push(i - 1, i);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);

  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vH; varying float vX; varying float vDepth;
      void main() {
        vec3 p = position;
        float t = uTime;
        float h = sin(p.x * 0.22 + t * 0.7) * 0.9
                + sin(p.z * 0.35 - t * 1.1 + p.x * 0.12) * 0.7
                + sin((p.x - p.z) * 0.8 + t * 0.5) * 0.18;
        // kick at 145 BPM: a ripple that rolls out from the centre of the field
        float beat = fract(t * 145.0 / 60.0);
        float d = length(p.xz - vec2(0.0, -18.0));
        h += exp(-beat * 4.0) * 1.6 * exp(-d * 0.09) * sin(d * 0.9 - beat * 9.0);
        // keep a calm valley under the headline, mountains at the sides
        h *= 0.25 + smoothstep(4.0, 30.0, abs(p.x)) * 1.6;
        p.y += h;
        vH = h; vX = p.x;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vH; varying float vX; varying float vDepth;
      vec3 holo(float k) {
        vec3 cyan = vec3(0.24, 0.96, 1.0), magenta = vec3(1.0, 0.24, 0.8), acid = vec3(0.91, 1.0, 0.24);
        k = fract(k) * 3.0;
        return k < 1.0 ? mix(cyan, magenta, k) : k < 2.0 ? mix(magenta, acid, k - 1.0) : mix(acid, cyan, k - 2.0);
      }
      void main() {
        vec3 c = holo(vX * 0.012 + vH * 0.12 + vDepth * 0.008 - uTime * 0.04);
        float fade = smoothstep(75.0, 10.0, vDepth) * smoothstep(1.0, 6.0, vDepth);
        float glow = 0.45 + max(vH, 0.0) * 0.25;
        gl_FragColor = vec4(c * fade * glow, 1.0);
      }`,
  });
  scene.add(new THREE.LineSegments(geo, mat));

  const look = new THREE.Vector3(0, 0, -30);
  camera.position.set(0, 5, 12);
  camera.lookAt(look);
  uniforms.uTime.value = 2;

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (reduced) renderer.render(scene, camera); // one still frame, redrawn on resize
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  const clock = new THREE.Clock();
  const frame = () => {
    const t = clock.getElapsedTime();
    // without a mouse (touch, idle) the camera drifts on its own
    const px = pointer.active ? pointer.x : Math.sin(t * 0.25) * 0.6;
    const py = pointer.active ? pointer.y : Math.cos(t * 0.2) * 0.3;
    camera.position.x += (px * 6 - camera.position.x) * 0.04;
    camera.position.y += (5 - py * 2.5 - camera.position.y) * 0.04;
    camera.position.z = 12;
    camera.lookAt(look);
    uniforms.uTime.value = t;
    renderer.render(scene, camera);
  };

  if (!reduced) renderer.setAnimationLoop(() => visible && frame());
}
