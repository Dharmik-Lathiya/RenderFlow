import { gsap } from 'gsap';
import {
  AmbientLight,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
} from 'three';

// Use the server artwork as the texture so a campaign change updates both views.
async function artwork(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('width', '1080');
  copy.setAttribute('height', '1260');
  const image = new Image();
  image.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await image.decode();
  return image;
}

export async function mountScene(host: HTMLElement, signal: AbortSignal) {
  if (signal.aborted) return;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return;
  const images = await Promise.all(Array.from(host.querySelectorAll('svg'), artwork));
  if (signal.aborted || context.isContextLost()) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  const key = new DirectionalLight(0xfff6ec, 1.15);
  key.position.set(-3, 4, 6);
  scene.add(key, new AmbientLight(0xffffff, 2.35));
  const paper = new PlaneGeometry(3.6, 4.2, 40, 12);
  const points = paper.attributes.position;
  if (!points) {
    renderer.dispose();
    return;
  }
  // Curl the paper slightly along its long edges to catch the key light.
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    points.setZ(i, 0.045 * x * x);
  }
  paper.computeVertexNormals();
  const cards = images.map((image, i) => {
    const map = new Texture(image);
    map.colorSpace = SRGBColorSpace;
    map.needsUpdate = true;
    const card = new Mesh(paper, new MeshStandardMaterial({ map, roughness: 0.72 }));
    const side = i - 1;
    card.position.set(side * 3.48, side === 0 ? 0.12 : -0.15, side === 0 ? 0.35 : 0);
    card.rotation.set(0, side * 0.13, -side * 0.12);
    scene.add(card);
    return card;
  });
  const render = () => renderer.render(scene, camera);
  function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = 10.55;
    camera.updateProjectionMatrix();
    render();
  }
  const observer = new ResizeObserver(resize);
  const draw = (event?: PointerEvent) => {
    const rect = host.getBoundingClientRect();
    const x = event ? (event.clientX - rect.left) / rect.width : 0.5;
    const y = event ? (event.clientY - rect.top) / rect.height : 0.5;
    const active = event ? Math.floor(x * 3) : -1;
    cards.forEach((card, i) => {
      const side = i - 1;
      const lift = i === active;
      const ease = { duration: 0.38, ease: 'power3.out', overwrite: true };
      gsap.to(card.rotation, {
        ...ease,
        x: lift ? (y - 0.5) * 0.3 : 0,
        y: lift ? (x * 3 - i - 0.5) * 0.35 : side * 0.13,
        z: lift ? 0 : -side * 0.12,
      });
      gsap.to(card.position, {
        ...ease,
        z: lift ? 0.82 : side === 0 ? 0.35 : 0,
        y: lift ? 0.14 : side === 0 ? 0.12 : -0.15,
      });
    });
  };
  // Render once per animation frame, with no perpetual WebGL loop at rest.
  const tick = () => {
    render();
    if (!cards.some((card) => gsap.isTweening(card.position) || gsap.isTweening(card.rotation)))
      gsap.ticker.remove(tick);
  };
  function animate(event?: PointerEvent) {
    draw(event);
    gsap.ticker.add(tick);
  }
  function leave() {
    animate();
  }
  function dispose() {
    observer.disconnect();
    host.removeEventListener('pointermove', animate);
    host.removeEventListener('pointerleave', leave);
    gsap.ticker.remove(tick);
    for (const { position, rotation, material } of cards) {
      gsap.killTweensOf([position, rotation]);
      material.map?.dispose();
      material.dispose();
    }
    paper.dispose();
    renderer.dispose();
    canvas.remove();
  }
  signal.addEventListener('abort', dispose, { once: true });
  canvas.addEventListener('webglcontextlost', dispose, { once: true });
  canvas.setAttribute('aria-hidden', 'true');
  resize();
  host.append(canvas);
  observer.observe(host);
  host.addEventListener('pointermove', animate);
  host.addEventListener('pointerleave', leave);
}
