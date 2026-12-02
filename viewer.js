const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const viewer = document.querySelector('.viewer');
const expand = document.querySelector('#expand');
const motion = document.querySelector('#motion');
const spin = document.querySelector('#spin');
const viewButtons = [...document.querySelectorAll('[data-view]')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
motion.checked = !reducedMotion.matches;

async function start() {
  const [T, { OrbitControls }, { createCharacter }] = await Promise.all([
    import('three'), import('three/addons/controls/OrbitControls.js'), import('./character.js'),
  ]);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '紺碧の狐の3Dモデル。矢印キーで回転し、プラス・マイナスキーで拡大・縮小できます。');
  stage.append(renderer.domElement);

  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xfffbf2, 0xaebbc3, 1.63));
  for (const [color, power, x, y, z] of [[0xfff0e2, 1.76, -3, 8, 6], [0xd7e3ff, .94, 4, 5, -4]]) {
    const light = new T.DirectionalLight(color, power);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const platform = new T.Mesh(new T.CylinderGeometry(1.9, 1.96, .15, 76),
    [new T.MeshStandardMaterial({color: 0x91a495}), new T.MeshStandardMaterial({color: 0xd8e3d1}), new T.MeshStandardMaterial({color: 0x91a495})]);
  platform.position.y = -.075;
  scene.add(platform);
  const edge = new T.Mesh(new T.TorusGeometry(1.77, .01, 7, 96), new T.MeshBasicMaterial({color: 0xa2b8a6}));
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = .005;
  scene.add(edge);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const brush = shadowCanvas.getContext('2d');
  const gradient = brush.createRadialGradient(64, 64, 6, 64, 64, 63);
  gradient.addColorStop(0, 'rgba(29, 54, 45, .31)');
  gradient.addColorStop(1, 'rgba(29, 54, 45, 0)');
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, 128, 128);
  const shadowMap = new T.CanvasTexture(shadowCanvas);
  shadowMap.colorSpace = T.SRGBColorSpace;
  const shadow = new T.Mesh(new T.PlaneGeometry(2.8, 2.1), new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(.11, .012, -.07);
  scene.add(shadow);

  const character = await createCharacter();
  scene.add(character.root);
  const camera = new T.PerspectiveCamera(11, 1, .1, 160);
  const focus = new T.Vector3(.025, 3.35, 0);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .12;
  controls.minDistance = 6.1;
  controls.maxDistance = 72;
  controls.minPolarAngle = .40;
  controls.maxPolarAngle = 1.81;
  controls.autoRotateSpeed = .85;
  controls.target.copy(focus);

  let transition = null;
  let angle = 0;
  let fit = 41.5;
  let firstSize = true;
  function cameraAt(theta, distance, target, height) {
    return new T.Vector3(Math.sin(theta)*distance, height, Math.cos(theta)*distance).add(target);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!height || !width) return;
    const previousFit = fit;
    camera.aspect = width / height;
    fit = Math.max(41.2, 22.1 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (firstSize) {
      camera.position.copy(cameraAt(angle, fit, focus, 0));
      firstSize = false;
    } else {
      const offset = camera.position.clone().sub(controls.target).multiplyScalar(fit / previousFit);
      camera.position.copy(controls.target).add(offset);
    }
    controls.update();
  }

  function clearSelection() {
    viewButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
  }
  function setView(theta, key, refit = false) {
    angle = theta;
    const distance = refit ? fit : camera.position.distanceTo(controls.target);
    const target = refit ? focus : controls.target;
    const height = refit ? 0 : camera.position.y - target.y;
    const next = cameraAt(angle, Math.sqrt(Math.max(1, distance*distance-height*height)), target, height);
    transition = { from: camera.position.clone(), to: next, targetFrom: controls.target.clone(), targetTo: target.clone(), start: performance.now() };
    controls.autoRotate = false;
    spin.checked = false;
    viewButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === key)));
  }

  const angles = { front: 0, side: Math.PI / 2, back: Math.PI, opposite: -Math.PI / 2 };
  viewButtons.forEach(button => button.addEventListener('click', () => setView(angles[button.dataset.view], button.dataset.view)));
  controls.addEventListener('start', () => {
    transition = null;
    clearSelection();
  });
  spin.addEventListener('change', () => {
    transition = null;
    controls.autoRotate = spin.checked;
    if (spin.checked) clearSelection();
  });
  document.querySelector('#reset').addEventListener('click', () => {
    motion.checked = !reducedMotion.matches;
    setView(0, 'front', true);
  });

  renderer.domElement.addEventListener('keydown', event => {
    const key = event.key;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(key)) return;
    event.preventDefault();
    transition = null;
    clearSelection();
    const spherical = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (key === 'ArrowLeft') spherical.theta -= .14;
    if (key === 'ArrowRight') spherical.theta += .14;
    if (key === 'ArrowUp') spherical.phi -= .09;
    if (key === 'ArrowDown') spherical.phi += .09;
    if (key === '+' || key === '=') spherical.radius *= .89;
    if (key === '-') spherical.radius *= 1.12;
    spherical.phi = T.MathUtils.clamp(spherical.phi, controls.minPolarAngle, controls.maxPolarAngle);
    spherical.radius = T.MathUtils.clamp(spherical.radius, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(new T.Vector3().setFromSpherical(spherical));
    controls.update();
  });

  if (!document.fullscreenEnabled || !viewer.requestFullscreen) expand.hidden = true;
  expand.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewer.requestFullscreen();
    } catch {
      expand.hidden = true;
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? '全画面を終了' : '全画面';
    expand.setAttribute('aria-label', label);
    expand.title = label;
  });
  new ResizeObserver(resize).observe(stage);
  resize();

  const initialTime = performance.now();
  let previousTime = initialTime;
  renderer.setAnimationLoop(now => {
    const delta = Math.min((now-previousTime)/1000, .05);
    previousTime = now;
    if (transition) {
      const t = reducedMotion.matches ? 1 : Math.min((now-transition.start)/510, 1);
      const eased = 1 - (1 - Math.max(0, t))**3;
      const from = new T.Spherical().setFromVector3(transition.from.clone().sub(transition.targetFrom));
      const to = new T.Spherical().setFromVector3(transition.to.clone().sub(transition.targetTo));
      const turn = (to.theta - from.theta + Math.PI*3) % (Math.PI*2) - Math.PI;
      const offset = new T.Vector3().setFromSpherical(new T.Spherical(
        T.MathUtils.lerp(from.radius, to.radius, eased), T.MathUtils.lerp(from.phi, to.phi, eased), from.theta + turn*eased));
      controls.target.lerpVectors(transition.targetFrom, transition.targetTo, eased);
      camera.position.copy(controls.target).add(offset);
      if (t >= 1) transition = null;
    }
    character.animate(motion.checked ? Math.max(0, (now-initialTime)/1000) : 0);
    controls.update(delta);
    renderer.render(scene, camera);
    status.hidden = true;
  });
  renderer.domElement.addEventListener('webglcontextlost', () => {
    status.textContent = '3D表示が停止しました。ページを再読み込みしてください。';
    status.hidden = false;
    renderer.setAnimationLoop(null);
  });
}

start().catch(error => {
  console.error(error);
  status.textContent = '3Dモデルを表示できませんでした。接続を確認するか、WebGL対応ブラウザで開いてください。';
});
