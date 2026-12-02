import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const modelDirectory = new URL('./model/', import.meta.url);

// The fixed end of each lock, sleeve or cord stays attached. The morph grows
// smoothly towards the free end and includes displacement in depth.
const movements = {
  pony:    { amplitude: .071, depth: .105, frequency: 1.61, phase: .28 },
  curl:    { amplitude: .022, depth: .032, frequency: 1.89, phase: .71 },
  tail:    { amplitude: .092, depth: .173, frequency: 1.32, phase: .16 },
  sleeveL: { amplitude: .016, depth: .037, frequency: 1.84, phase: .82 },
  sleeveR: { amplitude: .017, depth: .043, frequency: 1.79, phase: .11 },
  braids:  { amplitude: .022, depth: .034, frequency: 2.15, phase: .51 },
};

function fitMovement(mesh, settings) {
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const position = geometry.getAttribute('position');
  const offset = new Float32Array(position.count * 3);

  for (let i = 0; i < position.count; i++) {
    const length = (max.y - position.getY(i)) / (max.y - min.y);
    const weight = THREE.MathUtils.smoothstep(length, .17, 1);
    offset[i * 3] = settings.amplitude * weight;
    offset[i * 3 + 1] = -.17 * settings.amplitude * weight;
    offset[i * 3 + 2] = settings.depth * weight;
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new THREE.BufferAttribute(offset, 3)];
  mesh.updateMorphTargets();
}

// The atlas contains a separate painting for each object's curved profile.
// Smoothly interpolate through the oblique angles to preserve the ink lines.
function applyPaint(mesh, eyelids, blink) {
  const geometry = mesh.geometry;
  const material = mesh.material.clone();
  geometry.setAttribute('profileUV', geometry.getAttribute('uv1'));
  const rect = mesh.userData.lidsUV;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute vec2 profileUV;
      varying vec2 vProfileUV;
      varying float vSide;
      varying float vFormLight;
    `).replace('#include <project_vertex>', `
      #include <project_vertex>
      vProfileUV = profileUV;
      vec3 p = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vec3 cameraDirection = normalize(cameraPosition - p);
      vSide = smoothstep(0.23, 0.96, abs(cameraDirection.x));
      vec3 sculptNormal = normalize(mat3(modelMatrix) * normal);
      vFormLight = 0.88 + 0.12 * dot(sculptNormal, normalize(vec3(-0.4, 0.7, 0.65)));
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec2 vProfileUV;
      varying float vSide;
      varying float vFormLight;
    `);
    let paint = `
      #include <map_fragment>
      vec3 profileColor = texture2D(map, vProfileUV).rgb;
      diffuseColor.rgb = mix(diffuseColor.rgb, profileColor * vFormLight, vSide);
    `;
    if (rect) {
      shader.uniforms.eyelidMap = { value: eyelids };
      shader.uniforms.eyeRect = { value: new THREE.Vector4(...rect) };
      shader.uniforms.blink = blink;
      shader.uniforms.profileRect = { value: new THREE.Vector4(...mesh.userData.profileUV) };
      shader.fragmentShader = 'uniform sampler2D eyelidMap;\nuniform vec4 eyeRect;\nuniform vec4 profileRect;\nuniform float blink;\n' + shader.fragmentShader;
      paint += `
        vec2 profile = (vProfileUV - profileRect.xy) / profileRect.zw;
        vec2 eye = (profile - vec2(0.847, 0.602)) / vec2(0.068, 0.05);
        if (blink > 0.001 && dot(eye, eye) < 1.1) {
          vec2 skinUV = profileRect.xy + vec2(0.78, 0.69) * profileRect.zw;
          vec3 skin = texture2D(map, skinUV).rgb * vFormLight;
          float lash = 1.0 - smoothstep(0.045, 0.12, abs(eye.y - 0.19 + 0.29 * eye.x * eye.x));
          vec3 closed = mix(skin, vec3(0.065, 0.032, 0.038), lash);
          diffuseColor.rgb = mix(diffuseColor.rgb, closed, blink * vSide * (1.0 - smoothstep(0.85, 1.1, dot(eye, eye))));
        }
        vec2 lidUV = (vMapUv - eyeRect.xy) / eyeRect.zw;
        if (blink > 0.001 && all(greaterThanEqual(lidUV, vec2(0.0))) && all(lessThanEqual(lidUV, vec2(1.0)))) {
          vec4 lid = texture2D(eyelidMap, lidUV);
          float sweep = 1.0 - smoothstep(blink * 1.15 - 0.15, blink * 1.15, lidUV.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, lid.rgb, lid.a * sweep * (1.0 - vSide));
        }
      `;
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', paint);
  };
  material.customProgramCacheKey = () => rect ? 'portrait-profile-eyes' : 'portrait-profile';
  mesh.material = material;
}

function attachObiCord(root) {
  const knot = root.getObjectByName('Obi_back_knot');
  if (!knot) return;
  const cord = new THREE.MeshStandardMaterial({ color: 0x297d83, roughness: .76 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd7ae79, roughness: .62 });
  function thread(points, radius, material) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x,y,z]) =>
      new THREE.Vector3((x - 544)/215, (1435 - y)/215, z/215)));
    knot.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, radius, 7), material));
  }
  for (const side of [-1, 1]) {
    const points = [[0,0,-158],[10,-13,-155],[24,-19,-148],[29,-13,-146],[22,-6,-151],[0,0,-158]];
    thread(points.map(([x,y,z]) => [505 + side*x, 485+y, z]), .009, cord);
    thread([[505,485,-160],[505+side*10,494,-152],[505+side*18,508,-139],[505+side*23,521,-130]], .008, cord);
    thread([[505+side*22,518,-132],[505+side*24,521,-130],[505+side*26,525,-129]], .010, gold);
  }
}

export async function createCharacter() {
  const [model, eyelids] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('character.gltf', modelDirectory).href),
    new THREE.TextureLoader().loadAsync(new URL('eyelids.png', modelDirectory).href),
  ]);
  const animated = [];
  eyelids.flipY = false;
  eyelids.colorSpace = THREE.SRGBColorSpace;
  const blink = { value: 0 };
  model.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    applyPaint(mesh, eyelids, blink);
    const settings = movements[mesh.userData.motion];
    if (settings) {
      fitMovement(mesh, settings);
      animated.push({ mesh, settings });
    }
  });

  attachObiCord(model.scene);

  function animate(time) {
    const phase = time % 4.65;
    blink.value = phase < .25 && time > 1 ? Math.sin(phase / .25 * Math.PI) ** 2 : 0;
    for (const { mesh, settings } of animated) {
      mesh.morphTargetInfluences[0] = time ? Math.sin(time * settings.frequency + settings.phase) : 0;
    }
  }
  return { root: model.scene, animate };
}
