import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const directory = new URL('./model-v5/', import.meta.url);
const movement = {
  pony: [0.040,0.068,1.5], curl: [0.018,0.027,1.72],
  tail: [0.059,0.115,1.28], sleeveL: [0.012,0.020,1.65], sleeveR: [0.013,0.022,1.73],
};

function fitMotion(mesh, settings, bounds) {
  const geometry = mesh.geometry;
  const { min, max } = bounds;
  const vertices = geometry.getAttribute('position');
  const offsets = new Float32Array(vertices.count * 3);
  for (let i=0; i<vertices.count; i++) {
    const t = THREE.MathUtils.smoothstep((max.y-vertices.getY(i))/(max.y-min.y), .16, 1);
    offsets[i*3] = t * settings[0];
    offsets[i*3+1] = -.14 * t * settings[0];
    offsets[i*3+2] = t * settings[1];
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new THREE.BufferAttribute(offsets,3)];
  mesh.updateMorphTargets();
}

function fitEyelids(mesh, texture, blink) {
  const rect = new THREE.Vector4(...mesh.userData.blinkIsland);
  const material = mesh.material.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.closedEyes = {value:texture};
    shader.uniforms.island = {value:rect};
    shader.uniforms.blink = blink;
    shader.fragmentShader = `uniform sampler2D closedEyes;
      uniform vec4 island;
      uniform float blink;
      ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 faceUV = (vMapUv - island.xy) / island.zw;
      vec3 closed = texture2D(closedEyes, faceUV).rgb;
      diffuseColor.rgb = mix(diffuseColor.rgb, closed, blink);
    `);
  };
  material.customProgramCacheKey = () => 'eyelids-on-face';
  mesh.material = material;
}

export async function createCharacter() {
  const [figure, closedEyes] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('figure.gltf', directory).href),
    new THREE.TextureLoader().loadAsync(new URL('blink.webp', directory).href),
  ]);
  closedEyes.flipY = false;
  closedEyes.colorSpace = THREE.SRGBColorSpace;
  const blink = {value:0};
  const moving = [];
  const motions = new Map();
  figure.scene.traverse(node => {
    const settings = movement[node.userData.motion];
    if (settings) {
      motions.set(node.userData.name || node.name, {settings, bounds:new THREE.Box3().setFromObject(node)});
    }
  });
  figure.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (let node=mesh; node && node!==figure.scene; node=node.parent) {
      if (node.userData.blinkIsland) {
        mesh.userData.blinkIsland=node.userData.blinkIsland;
        fitEyelids(mesh,closedEyes,blink);
      }
      const motion=motions.get(node.userData.follows || node.userData.name || node.name);
      if (motion) {
        fitMotion(mesh,motion.settings,motion.bounds);
        moving.push({mesh,frequency:motion.settings[2]});
        break;
      }
    }
  });
  function animate(time) {
    const phase = time % 4.65;
    blink.value = phase < .24 && time > 1 ? Math.sin(phase/.24*Math.PI)**2 : 0;
    for (const {mesh,frequency} of moving) {
      mesh.morphTargetInfluences[0] = time ? Math.sin(time*frequency) : 0;
    }
  }
  return {root:figure.scene,animate};
}
