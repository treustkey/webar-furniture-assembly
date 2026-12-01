import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { parts, partState } from './assembly.js';

function woodTexture() {
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const ctx = tile.getContext('2d');
  ctx.fillStyle = '#e9bc83';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 145; i++) {
    const y = (i * 43.11) % 256;
    ctx.strokeStyle = i % 4 === 0 ? '#94663636' : '#f7d8a560';
    ctx.lineWidth = i % 8 === 0 ? 1.7 : 0.7;
    ctx.beginPath();
    ctx.moveTo(-2, y);
    ctx.bezierCurveTo(63, y + Math.sin(i) * 8, 151, y - Math.cos(i * 3) * 9, 258, y + Math.sin(i / 2) * 4);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(tile);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createViewer(host, { onTarget, onPlacePart, onEnd }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff8e9', '#aaaaa2', 2.45));
  const key = new THREE.DirectionalLight('#fff6de', 2.1);
  key.position.set(1, 2, 1.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight('#e0ebff', 0.7);
  fill.position.set(-1.5, 0.5, -0.7);
  scene.add(fill);

  const previewCamera = new THREE.PerspectiveCamera(36, 1, 0.02, 30);
  // Three.js overwrites the active camera's projection and field of view during XR.
  const arCamera = previewCamera.clone();
  const controls = new OrbitControls(previewCamera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = 0.58;
  controls.maxDistance = 2.8;
  controls.maxPolarAngle = Math.PI * 0.54;
  const reset = () => {
    controls.enableDamping = false;
    controls.update();
    controls.target.set(0, 0.32, 0);
    previewCamera.position.set(0.88, 0.83, 1.13);
    controls.update();
    controls.enableDamping = true;
  };
  reset();

  const furniture = new THREE.Group();
  scene.add(furniture);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 96;
  const shadowContext = shadowCanvas.getContext('2d');
  const gradient = shadowContext.createRadialGradient(48, 48, 0, 48, 48, 47);
  gradient.addColorStop(0, '#30271b70');
  gradient.addColorStop(0.52, '#30271b3c');
  gradient.addColorStop(1, '#30271b00');
  shadowContext.fillStyle = gradient;
  shadowContext.fillRect(0, 0, 96, 96);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 0.69),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }),
  );
  shadow.position.y = -0.002;
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  const texture = woodTexture();
  const boards = parts.map((part) => {
    const geometry = new THREE.BoxGeometry(...part.size);
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82 });
    const panel = new THREE.Mesh(geometry, material);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: '#624529', transparent: true, opacity: 0.55 }),
    );
    panel.add(edges);
    furniture.add(panel);
    return { part, panel, edges, target: new THREE.Vector3() };
  });

  const outline = new THREE.Group();
  outline.visible = false;
  const outlineMesh = new THREE.Mesh(
    boards[0].panel.geometry,
    new THREE.MeshBasicMaterial({
      color: '#03bdff', transparent: true, opacity: 0.28, depthTest: false, depthWrite: false,
    }),
  );
  outlineMesh.renderOrder = 10;
  const outlineEdges = new THREE.LineSegments(
    boards[0].edges.geometry,
    new THREE.LineBasicMaterial({ color: '#29dfff', depthTest: false, depthWrite: false }),
  );
  outlineEdges.renderOrder = 11;
  outline.add(outlineMesh, outlineEdges);
  furniture.add(outline);
  const targetBounds = new THREE.Box3();
  const halfSize = new THREE.Vector3();
  let selectedPart;

  function showAssembly(installed, selectedId) {
    for (const { part, panel, edges, target } of boards) {
      panel.visible = installed.has(part.id);
      panel.position.fromArray(part.center);
      target.copy(panel.position);
      panel.material.color.set('#d8b484');
      edges.material.color.set('#765537');
      edges.material.opacity = 0.53;
    }
    const selected = boards.find(({ part }) => part.id === selectedId);
    selectedPart = selected?.part;
    outline.visible = Boolean(selected);
    if (!selected) return;

    outline.position.fromArray(selectedPart.center);
    outlineMesh.geometry = selected.panel.geometry;
    outlineEdges.geometry = selected.edges.geometry;
    // Allow a small aiming margin, especially for thin edges seen obliquely.
    halfSize.fromArray(selectedPart.size).multiplyScalar(0.5).addScalar(0.016).clampScalar(0.036, Infinity);
    targetBounds.min.copy(outline.position).sub(halfSize);
    targetBounds.max.copy(outline.position).add(halfSize);
  }

  const guide = new THREE.Mesh(
    new THREE.RingGeometry(0.052, 0.061, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#38b783', side: THREE.DoubleSide }),
  );
  guide.visible = false;
  scene.add(guide);

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let first = true;
  function show(index) {
    for (const { part, panel, edges, target } of boards) {
      const state = partState(part, index);
      const wasVisible = panel.visible;
      const isNew = state.active && index > 0;
      target.fromArray(part.center).addScaledVector(new THREE.Vector3(...part.offset), state.offset);
      if (first || reduceMotion.matches) panel.position.copy(target);
      else if (!wasVisible && isNew) panel.position.copy(target).add(new THREE.Vector3(...part.offset));
      else if (!wasVisible || !state.visible) panel.position.copy(target);
      panel.visible = state.visible;
      panel.material.color.set(state.active ? '#8bb79c' : '#d8b484');
      edges.material.color.set(state.active ? '#22593d' : '#765537');
      edges.material.opacity = state.active ? 0.95 : 0.53;
    }
    first = false;
  }

  function resize() {
    if (renderer.xr.isPresenting) return;
    previewCamera.aspect = Math.max(host.clientWidth, 1) / Math.max(host.clientHeight, 1);
    previewCamera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  let session = null;
  let hitSource = null;
  let placed = false;
  let targetAvailable = false;
  const normal = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3();
  let lastTime = null;
  const selectionRay = new THREE.Ray();
  const inverseRoot = new THREE.Matrix4();

  function selectPart(event) {
    if (!placed || !selectedPart) return;
    const reference = renderer.xr.getReferenceSpace();
    if (!reference) return;
    const pose = event.frame.getPose(event.inputSource.targetRaySpace, reference);
    if (!pose) return;

    furniture.updateWorldMatrix(true, false);
    inverseRoot.copy(furniture.matrixWorld).invert();
    selectionRay.origin.copy(pose.transform.position);
    selectionRay.direction.set(0, 0, -1).applyQuaternion(pose.transform.orientation);
    selectionRay.applyMatrix4(inverseRoot);
    onPlacePart(selectionRay.intersectsBox(targetBounds) ? selectedPart.id : null);
  }

  function rotate(angle) {
    if (placed) furniture.rotateY(angle);
  }

  function setTarget(available) {
    guide.visible = available && !placed;
    if (targetAvailable !== available) {
      targetAvailable = available;
      onTarget(available, placed);
    }
  }

  renderer.setAnimationLoop((time, frame) => {
    const elapsed = lastTime === null ? 0 : Math.min(time - lastTime, 50);
    lastTime = time;
    const blend = reduceMotion.matches ? 1 : 1 - Math.exp(-elapsed / 90);
    for (const { panel, target } of boards) {
      if (panel.visible) panel.position.lerp(target, blend);
    }
    if (!session) controls.update();
    if (frame && hitSource && !placed) {
      const reference = renderer.xr.getReferenceSpace();
      const hit = frame.getHitTestResults(hitSource)[0];
      const pose = hit && reference && hit.getPose(reference);
      if (pose) {
        guide.position.copy(pose.transform.position);
        guide.quaternion.copy(pose.transform.orientation);
        normal.copy(up).applyQuaternion(guide.quaternion);
      }
      setTarget(Boolean(pose && normal.dot(up) > 0.9));
    }
    renderer.render(scene, renderer.xr.isPresenting ? arCamera : previewCamera);
  });

  function place() {
    if (!session) return;
    if (placed) {
      placed = false;
      furniture.visible = false;
      onTarget(false, false);
      return;
    }
    if (!targetAvailable) return;
    furniture.position.copy(guide.position);
    renderer.xr.getCamera().getWorldDirection(forward);
    furniture.rotation.y = Math.atan2(-forward.x, -forward.z);
    furniture.visible = true;
    placed = true;
    setTarget(false);
  }

  async function enter(overlay) {
    const active = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay'],
      domOverlay: { root: overlay },
    });
    session = active;
    const restore = () => {
      hitSource?.cancel();
      hitSource = null;
      session = null;
      placed = false;
      targetAvailable = false;
      active.removeEventListener('select', selectPart);
      guide.visible = false;
      outline.visible = false;
      selectedPart = null;
      furniture.visible = true;
      furniture.position.set(0, 0, 0);
      furniture.rotation.set(0, 0, 0);
      shadow.visible = true;
      controls.enabled = true;
      // Wait until Three.js has restored the non-XR framebuffer.
      requestAnimationFrame(() => {
        if (session) return;
        reset();
        resize();
        first = true;
        onEnd();
      });
    };
    active.addEventListener('end', restore, { once: true });
    active.addEventListener('select', selectPart);
    controls.enabled = false;
    shadow.visible = false;
    furniture.visible = false;
    try {
      await renderer.xr.setSession(active);
      const space = await active.requestReferenceSpace('viewer');
      const source = await active.requestHitTestSource({ space });
      if (session !== active) {
        source.cancel();
        return false;
      }
      hitSource = source;
      return true;
    } catch (error) {
      if (session === active) await active.end().catch(restore);
      throw error;
    }
  }

  return { show, showAssembly, reset, enter, place, rotate, exit: () => session?.end() };
}