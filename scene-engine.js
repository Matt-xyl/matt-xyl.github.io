/**
 * Matt-Xyl WebGL2 / Three.js 3D Product Engine
 * Loads Matt's real Blender 5.2 ZARA W/END flacon (assets/models/zara-bottle.glb),
 * renders a Death-Stranding / BYND-grade wireframe laser scan intro, custom GLSL
 * Fresnel glass-rim + volumetric obsidian backdrop shaders, baked additive halo,
 * cursor-condensing soft-sprite particle cloud + glints, CatmullRomCurve3 scroll
 * camera rail, live PBR / Clay / Wireframe switcher, and interactive cap explode
 * + drag-to-orbit inspection.
 */

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
const GLTF_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';
const ENV_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js';

async function loadThreeKit() {
  let THREE;
  let GLTFLoader;
  let RoomEnvironment;
  try {
    THREE = await import('./vendor/three.module.js');
    ({ GLTFLoader } = await import('./vendor/addons/loaders/GLTFLoader.js'));
    ({ RoomEnvironment } = await import('./vendor/addons/environments/RoomEnvironment.js'));
  } catch {
    THREE = await import(THREE_CDN);
    ({ GLTFLoader } = await import(GLTF_CDN));
    ({ RoomEnvironment } = await import(ENV_CDN));
  }
  return { THREE, GLTFLoader, RoomEnvironment };
}

function makeParticleSprite(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 250, 242, 1)');
  g.addColorStop(0.28, 'rgba(216, 199, 166, 0.72)');
  g.addColorStop(0.62, 'rgba(138, 108, 224, 0.22)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeHaloTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  g.addColorStop(0, 'rgba(116, 86, 206, 0.08)');
  g.addColorStop(0.56, 'rgba(92, 68, 178, 0.03)');
  g.addColorStop(0.68, 'rgba(154, 122, 242, 0.26)');
  g.addColorStop(0.72, 'rgba(224, 206, 170, 0.56)');
  g.addColorStop(0.76, 'rgba(146, 112, 236, 0.22)');
  g.addColorStop(0.89, 'rgba(72, 54, 138, 0.03)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeScanBeamTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(146, 112, 242, 0)');
  g.addColorStop(0.45, 'rgba(170, 140, 255, 0.65)');
  g.addColorStop(0.5, 'rgba(244, 234, 214, 1)');
  g.addColorStop(0.55, 'rgba(216, 199, 166, 0.6)');
  g.addColorStop(1, 'rgba(216, 199, 166, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export async function initThreeStage({
  canvas,
  isStill = false,
  pinnedProgress = null,
  pinnedIntro = null,
  reducedMotion = false,
  onProgress = () => {},
  onFirstFrame = () => {},
  onScanComplete = () => {},
  onVelocity = () => {}
}) {
  const { THREE, GLTFLoader, RoomEnvironment } = await loadThreeKit();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x06070a, 6.2, 18.5);

  const camera = new THREE.PerspectiveCamera(
    36,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.1,
    50
  );
  camera.position.set(0, 0.2, 5.2);

  // Subtle PMREM studio reflections so glossy cap & pyrite catch real specular highlights
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.72;
  pmrem.dispose();

  // Dark luxury 3-point rim studio lighting (obsidian + violet edge + warm champagne key)
  const hemiLight = new THREE.HemisphereLight(0xb8a8e8, 0x111218, 0.65);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xefe2ca, 2.35);
  keyLight.position.set(3.2, 3.8, 3.6);
  scene.add(keyLight);

  const violetRim = new THREE.PointLight(0x8c68f2, 11.5, 11, 1.8);
  violetRim.position.set(-2.6, 1.1, -1.8);
  scene.add(violetRim);

  const champagneRim = new THREE.PointLight(0xd8c7a6, 8.2, 10, 1.9);
  champagneRim.position.set(2.3, -0.7, -1.6);
  scene.add(champagneRim);

  const coreFill = new THREE.PointLight(0x52408a, 3.5, 6, 2.0);
  coreFill.position.set(0, 0.1, 2.2);
  scene.add(coreFill);

  // Root stage group for responsive offset & drag orbit
  const worldStage = new THREE.Group();
  scene.add(worldStage);

  const orbitPivot = new THREE.Group();
  worldStage.add(orbitPivot);

  // Custom GLSL volumetric obsidian atmosphere plane behind the bottle
  const atmoShaderMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: pinnedProgress ?? 0 },
      uPointer: { value: new THREE.Vector2(0, 0) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform vec2 uPointer;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv * 2.0 - 1.0;
        vec2 p = uv - uPointer * 0.14;
        float r1 = length(p - vec2(-0.22 + sin(uTime * 0.25) * 0.08, 0.14));
        float r2 = length(p - vec2(0.28 + cos(uTime * 0.2) * 0.07, -0.18));
        float violetGlow = exp(-r1 * r1 * 2.6) * (0.24 + 0.12 * sin(uProgress * 3.14159));
        float champagneGlow = exp(-r2 * r2 * 3.1) * (0.16 + 0.14 * uProgress);
        vec3 col = vec3(0.45, 0.30, 0.86) * violetGlow + vec3(0.84, 0.76, 0.61) * champagneGlow;
        float edgeFade = smoothstep(1.25, 0.2, length(uv));
        gl_FragColor = vec4(col * edgeFade, (violetGlow + champagneGlow) * edgeFade);
      }
    `,
    blending: THREE.AdditiveBlending
  });
  const atmoBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 10.5), atmoShaderMat);
  atmoBackdrop.position.set(0, 0, -3.2);
  worldStage.add(atmoBackdrop);

  // Baked additive optical halo ring behind the bottle (fake-bloom kit)
  const haloTex = makeHaloTexture(THREE);
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), haloMat);
  haloPlane.position.set(0, 0.05, -0.95);
  worldStage.add(haloPlane);

  // 3 thin expanding sonar rings (AETHER / BYND sculptural pulse)
  const sonarRings = [];
  for (let i = 0; i < 3; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: i === 1 ? 0xd8c7a6 : 0x8e6ef0,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const rMesh = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.205, 72), rMat);
    rMesh.position.set(0, 0.02, -0.82 - i * 0.04);
    worldStage.add(rMesh);
    sonarRings.push({ mesh: rMesh, mat: rMat, phaseOffset: i / 3 });
  }

  // Horizontal laser scan plane for the Death-Stranding / BYND intro sweep
  const scanBeamMat = new THREE.MeshBasicMaterial({
    map: makeScanBeamTexture(THREE),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const scanBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.34), scanBeamMat);
  scanBeam.position.set(0, -1.2, 0.55);
  orbitPivot.add(scanBeam);

  // Soft-sprite cursor-condensing particle cloud (860 main + 240 sparkle glints)
  const particleTex = makeParticleSprite(THREE);
  const P_COUNT = 860;
  const pPos = new Float32Array(P_COUNT * 3);
  const pBaseX = new Float32Array(P_COUNT);
  const pSpeed = new Float32Array(P_COUNT);
  const pPhase = new Float32Array(P_COUNT);
  for (let i = 0; i < P_COUNT; i++) {
    const x = (Math.random() - 0.5) * 10.5;
    const y = (Math.random() - 0.5) * 7.5;
    const z = -4.2 + Math.random() * 5.8;
    pPos[i * 3] = x;
    pPos[i * 3 + 1] = y;
    pPos[i * 3 + 2] = z;
    pBaseX[i] = x;
    pSpeed[i] = 0.08 + Math.random() * 0.22;
    pPhase[i] = Math.random() * Math.PI * 2;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: particleTex,
    size: 0.095,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true
  });
  const particleCloud = new THREE.Points(pGeo, pMat);
  scene.add(particleCloud);

  // Sparkle sub-cloud copying random indices from main cloud
  const S_COUNT = 220;
  const sIndices = new Uint16Array(S_COUNT);
  const sPos = new Float32Array(S_COUNT * 3);
  for (let i = 0; i < S_COUNT; i++) {
    sIndices[i] = Math.floor(Math.random() * P_COUNT);
    const idx = sIndices[i] * 3;
    sPos[i * 3] = pPos[idx];
    sPos[i * 3 + 1] = pPos[idx + 1];
    sPos[i * 3 + 2] = pPos[idx + 2];
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({
    map: particleTex,
    color: 0xf4ead6,
    size: 0.16,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true
  });
  const sparkleCloud = new THREE.Points(sGeo, sMat);
  scene.add(sparkleCloud);

  // Custom GLSL Fresnel rim shader material overlaid softly on BottleBody
  const fresnelMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColorViolet: { value: new THREE.Color(0x9a78ff) },
      uColorGold: { value: new THREE.Color(0xd8c7a6) },
      uMix: { value: 0.35 },
      uOpacity: { value: 0.38 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorViolet;
      uniform vec3 uColorGold;
      uniform float uMix;
      uniform float uOpacity;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 2.8);
        vec3 col = mix(uColorViolet, uColorGold, uMix);
        gl_FragColor = vec4(col, fresnel * uOpacity);
      }
    `
  });

  // Shared Clay & Wireframe shader-switcher materials
  const clayMat = new THREE.MeshStandardMaterial({
    color: 0x8d93a1,
    roughness: 0.68,
    metalness: 0.04
  });
  const clayDarkMat = new THREE.MeshStandardMaterial({
    color: 0x5d626f,
    roughness: 0.58,
    metalness: 0.08
  });
  const wireModeMat = new THREE.MeshBasicMaterial({
    color: 0xa488ff,
    wireframe: true,
    transparent: true,
    opacity: 0.85
  });
  const wireGoldMat = new THREE.MeshBasicMaterial({
    color: 0xd8c7a6,
    wireframe: true,
    transparent: true,
    opacity: 0.9
  });

  // Intro scan wireframe overlay clones
  const scanWireMat = new THREE.MeshBasicMaterial({
    color: 0xb296ff,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // Loaded GLB node references
  const modelState = {
    loaded: false,
    root: null,
    bottleBody: null,
    bottleCap: null,
    atomizerNeck: null,
    capRestY: 0.7601,
    orbiters: [],
    pbrMaterials: new Map(),
    meshes: [],
    scanClones: [],
    fresnelShell: null
  };

  // Load Matt's real ZARA W/END GLB
  const loader = new GLTFLoader();
  await new Promise((resolve) => {
    loader.load(
      './assets/models/zara-bottle.glb',
      (gltf) => {
        const root = gltf.scene;
        modelState.root = root;
        orbitPivot.add(root);

        // Collect meshes FIRST before mutating scene graph (adding children inside traverse() causes infinite recursion!)
        const foundMeshes = [];
        root.traverse((obj) => {
          if (obj.isMesh) foundMeshes.push(obj);
        });

        for (const obj of foundMeshes) {
          modelState.meshes.push(obj);
          modelState.pbrMaterials.set(obj, obj.material);

          // Prep materials for smooth intro scan fade-in
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!isStill && !reducedMotion) {
              m.transparent = true;
              m.opacity = 0;
            }
          }

          if (obj.name === 'BottleBody') {
            modelState.bottleBody = obj;
            const fShell = new THREE.Mesh(obj.geometry, fresnelMat);
            fShell.name = '__FresnelShell';
            fShell.scale.setScalar(1.006);
            obj.add(fShell);
            modelState.fresnelShell = fShell;
          } else if (obj.name === 'BottleCap') {
            modelState.bottleCap = obj;
            modelState.capRestY = obj.position.y;
          } else if (obj.name === 'AtomizerNeck') {
            modelState.atomizerNeck = obj;
          } else if (obj.name.startsWith('ObsidianShard_') || obj.name.startsWith('PyriteBlock_')) {
            const basePos = obj.position.clone();
            const radial = basePos.clone().normalize();
            modelState.orbiters.push({
              mesh: obj,
              basePos,
              radial,
              baseRot: obj.rotation.clone(),
              seed: modelState.orbiters.length * 1.17 + 0.4,
              isPyrite: obj.name.startsWith('PyriteBlock_')
            });
          }

          // Low-opacity wireframe scan clone for intro laser sweep
          const wireClone = new THREE.Mesh(obj.geometry, scanWireMat);
          wireClone.name = '__ScanWire';
          wireClone.scale.setScalar(1.008);
          obj.add(wireClone);
          modelState.scanClones.push(wireClone);
        }

        modelState.loaded = true;
        onProgress(100);
        resolve();
      },
      (xhr) => {
        if (xhr && xhr.total > 0) {
          onProgress(Math.min(99, Math.round((xhr.loaded / xhr.total) * 100)));
        }
      },
      () => {
        // Fallback procedural monolith if GLB somehow fails to load
        const fallback = new THREE.Mesh(
          new THREE.BoxGeometry(0.97, 1.52, 0.45),
          new THREE.MeshStandardMaterial({ color: 0x161923, roughness: 0.45, metalness: 0.15 })
        );
        orbitPivot.add(fallback);
        modelState.meshes.push(fallback);
        modelState.pbrMaterials.set(fallback, fallback.material);
        modelState.loaded = true;
        onProgress(100);
        resolve();
      }
    );
  });

  const camRailDesktop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.14, 5.15), // 0.00 Hero: bottle cleanly framed right of H1 with open typography margin
    new THREE.Vector3(1.55, 0.24, 4.75),  // 0.25 Selected Commercials flank orbit
    new THREE.Vector3(-1.32, 0.30, 5.25), // 0.50 Exploded 3D Stage: bottle dead-center inside right #orbit-capture-pad!
    new THREE.Vector3(-1.35, -0.05, 4.85),// 0.75 Atelier Process silhouette
    new THREE.Vector3(0.42, -0.22, 4.75)  // 1.00 Launch Kits & Quote Desk low-angle hero
  ]);

  const lookRailDesktop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.86, 0.02, 0),    // pushes bottle cleanly into right column in Hero
    new THREE.Vector3(0.32, 0.02, 0),
    new THREE.Vector3(-1.42, 0.24, 0),    // centers BottleBody + lifted BottleCap + AtomizerNeck inside right orbit pad!
    new THREE.Vector3(-0.48, 0.02, 0),
    new THREE.Vector3(-0.35, 0.04, 0)
  ]);

  const camRailMobile = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.22, 7.95),   // 0.00 Mobile Hero: full bottle + cap + ZARA base unobstructed above headline card
    new THREE.Vector3(1.1, 0.28, 6.5),
    new THREE.Vector3(0.0, 0.30, 6.25),   // 0.50 Mobile Exploded 3D Stage
    new THREE.Vector3(-0.9, 0.0, 6.4),
    new THREE.Vector3(0.2, -0.25, 6.2)
  ]);

  const lookRailMobile = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.82, 0),       // floats full bottle cleanly between sleek 2-row mobile header & headline card!
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0, 0.28, 0),
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0, 0.0, 0)
  ]);

  // Interactive controller state
  let currentMode = 'pbr'; // 'pbr' | 'clay' | 'wireframe'
  let manualExplode = false;
  let explodeAmount = 0;

  let scrollTargetP = pinnedProgress !== null ? pinnedProgress : 0;
  let scrollSmoothP = scrollTargetP;
  let lastScrollP = scrollSmoothP;

  let hasPointer = false;
  const pointer = { x: 0, y: 0 };
  const pointerSmooth = { x: 0, y: 0 };

  // Drag-to-orbit inspection state
  let isDragging = false;
  let dragLastX = 0;
  let dragLastY = 0;
  let userYaw = 0;
  let userPitch = 0;
  let userYawVel = 0;
  let userPitchVel = 0;

  function setShaderMode(mode) {
    if (!['pbr', 'clay', 'wireframe'].includes(mode)) return;
    currentMode = mode;
    for (const mesh of modelState.meshes) {
      if (mode === 'pbr') {
        mesh.material = modelState.pbrMaterials.get(mesh);
      } else if (mode === 'clay') {
        mesh.material = (mesh.name === 'BottleCap' || mesh.name === 'AtomizerNeck') ? clayDarkMat : clayMat;
      } else {
        mesh.material = mesh.name.startsWith('PyriteBlock_') ? wireGoldMat : wireModeMat;
      }
    }
    if (modelState.fresnelShell) {
      modelState.fresnelShell.visible = (mode === 'pbr');
    }
    if (isStill) renderFrame(performance.now());
  }

  function setExplode(flag) {
    manualExplode = Boolean(flag);
    if (isStill) renderFrame(performance.now());
  }

  function setDragInput(dx, dy) {
    userYawVel = dx * 0.0085;
    userPitchVel = dy * 0.005;
    userYaw += userYawVel;
    userPitch = Math.max(-0.55, Math.min(0.55, userPitch + userPitchVel));
  }

  function setPointer(nx, ny) {
    hasPointer = true;
    pointer.x = nx;
    pointer.y = ny;
  }

  function setScrollProgress(p) {
    if (pinnedProgress !== null) return;
    scrollTargetP = Math.max(0, Math.min(1, p));
  }

  function resetOrbit() {
    userYaw = 0;
    userPitch = 0;
    userYawVel = 0;
    userPitchVel = 0;
  }

  function handleResize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < 760 ? 44 : 36;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // Render an immediate atmospheric frame BEFORE the 1.4 MB GLB finishes decoding so canvas is NEVER blank
  handleResize();
  renderer.render(scene, camera);

  // Elapsed-time driven render loop (starts cleanly at first rendered frame so intro scan is NEVER skipped during load!)
  let scanStartMs = null;
  let firstFrameFired = false;
  let scanCompleteFired = (isStill && pinnedIntro === null) || reducedMotion;
  let rafId = 0;

  // Snap final materials immediately in still or reduced-motion mode
  function applyScanProgress(k) {
    const solidFade = smoothstep(0.36, 0.90, k);
    const wireFade = k < 0.45 ? 0.88 : (1 - smoothstep(0.45, 0.98, k)) * 0.88;

    for (const mesh of modelState.meshes) {
      const orig = modelState.pbrMaterials.get(mesh);
      const mats = Array.isArray(orig) ? orig : [orig];
      for (const m of mats) {
        if (k >= 0.999) {
          m.opacity = 1;
          m.transparent = false;
        } else {
          m.transparent = true;
          m.opacity = solidFade;
        }
      }
    }

    scanWireMat.opacity = wireFade;
    for (const wc of modelState.scanClones) {
      wc.visible = wireFade > 0.01;
    }

    // Horizontal laser scan plane sweeps upward from -1.15 -> +1.25 during intro (or pinnedIntro inspection!)
    if (k < 0.96 && (!isStill || pinnedIntro !== null) && !reducedMotion) {
      scanBeam.visible = true;
      scanBeam.position.y = -1.15 + smoothstep(0.04, 0.88, k) * 2.45;
      scanBeamMat.opacity = Math.sin(smoothstep(0.04, 0.94, k) * Math.PI) * 1.0;
    } else {
      scanBeam.visible = false;
      scanBeamMat.opacity = 0;
    }
  }

  if (pinnedIntro !== null && !reducedMotion) {
    applyScanProgress(pinnedIntro);
  } else if (isStill || reducedMotion) {
    applyScanProgress(1);
  }

  const camPosVec = new THREE.Vector3();
  const lookPosVec = new THREE.Vector3();

  function renderFrame(now) {
    if (scanStartMs === null) scanStartMs = now;
    const elapsed = pinnedIntro !== null
      ? pinnedIntro * 1.85
      : ((isStill || reducedMotion) ? 4.2 : (now - scanStartMs) / 1000);
    const scanK = pinnedIntro !== null
      ? pinnedIntro
      : ((isStill || reducedMotion) ? 1 : Math.min(1, elapsed / 1.85));

    if (!scanCompleteFired) {
      applyScanProgress(scanK);
      if (scanK >= 1 && pinnedIntro === null) {
        scanCompleteFired = true;
        onScanComplete();
      }
    }

    // Smooth scroll progress (instant when pinned or still)
    if (pinnedProgress !== null || isStill || reducedMotion) {
      scrollSmoothP = scrollTargetP;
    } else {
      scrollSmoothP += (scrollTargetP - scrollSmoothP) * 0.075;
    }
    const scrollDelta = scrollSmoothP - lastScrollP;
    lastScrollP = scrollSmoothP;

    // Idle gentle pointer drift until user moves mouse
    const targetPx = hasPointer ? pointer.x : (isStill ? 0.12 : Math.sin(elapsed * 0.28) * 0.34);
    const targetPy = hasPointer ? pointer.y : (isStill ? 0.05 : Math.cos(elapsed * 0.22) * 0.18);
    pointerSmooth.x += (targetPx - pointerSmooth.x) * (isStill ? 1 : 0.055);
    pointerSmooth.y += (targetPy - pointerSmooth.y) * (isStill ? 1 : 0.055);

    // Drag inertia decay
    if (!isDragging) {
      userYaw += userYawVel;
      userPitch = Math.max(-0.55, Math.min(0.55, userPitch + userPitchVel));
      userYawVel *= 0.92;
      userPitchVel *= 0.92;
    }

    // Camera rail evaluation (keep bottle dead-center inside intro reticle during scan, then smoothly land on rail!)
    const isMobile = window.innerWidth < 760;
    const cRail = isMobile ? camRailMobile : camRailDesktop;
    const lRail = isMobile ? lookRailMobile : lookRailDesktop;
    cRail.getPointAt(scrollSmoothP, camPosVec);
    lRail.getPointAt(scrollSmoothP, lookPosVec);

    if (scanK < 1 && (!isStill || pinnedIntro !== null) && !reducedMotion) {
      const settleMix = smoothstep(0.62, 1.0, scanK);
      lookPosVec.x *= settleMix;
      camPosVec.x *= settleMix;
      camPosVec.z = 4.65 + settleMix * (camPosVec.z - 4.65);
    }

    camPosVec.x += pointerSmooth.x * (isMobile ? 0.24 : 0.42);
    camPosVec.y -= pointerSmooth.y * (isMobile ? 0.16 : 0.26);
    camera.position.copy(camPosVec);
    camera.lookAt(lookPosVec);

    // Intro bottle spin -> calm sculptural presentation + scroll rotation (p=0.5 faces FRONT +Z cleanly!)
    const introSpin = (1 - smoothstep(0, 1, scanK)) * Math.PI * 0.42;
    const idleSway = (isStill || reducedMotion) ? 0.14 : Math.sin(elapsed * 0.48) * 0.14;
    const scrollSpin = scrollSmoothP * Math.PI * 4.0;
    orbitPivot.rotation.y = introSpin + idleSway + scrollSpin + userYaw + pointerSmooth.x * 0.22;
    orbitPivot.rotation.x = userPitch + pointerSmooth.y * 0.12;
    orbitPivot.position.y = (isStill || reducedMotion) ? 0 : Math.sin(elapsed * 0.85) * 0.045;

    // Exploded view: auto-expands during scroll 46%..72% OR whenever manualExplode is active
    const scrollExplodeWindow =
      smoothstep(0.43, 0.53, scrollSmoothP) * (1 - smoothstep(0.68, 0.78, scrollSmoothP));
    const targetExplode = manualExplode ? 1 : scrollExplodeWindow;
    explodeAmount += (targetExplode - explodeAmount) * ((isStill || pinnedProgress !== null) ? 1 : 0.09);

    if (modelState.bottleCap) {
      modelState.bottleCap.position.y = modelState.capRestY + explodeAmount * 0.46;
      modelState.bottleCap.rotation.y = explodeAmount * 0.55;
    }

    // Orbiting volcanic obsidian shards & metallic pyrite cubes
    for (const o of modelState.orbiters) {
      const expand = 1 + explodeAmount * 0.58;
      const bob = (isStill || reducedMotion) ? 0 : Math.sin(elapsed * 0.9 + o.seed) * 0.055;
      const orbitAngle = (isStill || reducedMotion) ? 0 : elapsed * (o.isPyrite ? -0.14 : 0.11);
      const cosA = Math.cos(orbitAngle);
      const sinA = Math.sin(orbitAngle);
      const bx = o.basePos.x * expand;
      const bz = o.basePos.z * expand;
      o.mesh.position.set(
        bx * cosA - bz * sinA,
        o.basePos.y * (1 + explodeAmount * 0.22) + bob,
        bx * sinA + bz * cosA
      );
      if (!isStill && !reducedMotion) {
        o.mesh.rotation.x = o.baseRot.x + elapsed * 0.18 * (o.isPyrite ? -1 : 1);
        o.mesh.rotation.y = o.baseRot.y + elapsed * 0.24;
      }
    }

    // Fresnel & atmosphere uniforms
    atmoShaderMat.uniforms.uTime.value = elapsed;
    atmoShaderMat.uniforms.uProgress.value = scrollSmoothP;
    atmoShaderMat.uniforms.uPointer.value.set(pointerSmooth.x, pointerSmooth.y);
    fresnelMat.uniforms.uMix.value = 0.22 + scrollSmoothP * 0.65;

    // Halo breathing + sonar ring expansion
    const haloScale = 1 + (isStill ? 0 : Math.sin(elapsed * 0.7) * 0.05) + explodeAmount * 0.22;
    haloPlane.scale.setScalar(haloScale);
    haloMat.opacity = 0.52 + explodeAmount * 0.24;

    for (let i = 0; i < sonarRings.length; i++) {
      const sr = sonarRings[i];
      const ph = isStill ? (0.18 + i * 0.31) : ((elapsed * 0.22 + sr.phaseOffset) % 1);
      const sc = 0.92 + ph * 1.45;
      sr.mesh.scale.setScalar(sc);
      sr.mat.opacity = Math.pow(1 - ph, 2) * (0.28 + explodeAmount * 0.18);
    }

    // Cursor-condensing soft-sprite particle drift
    if (!isStill && !reducedMotion) {
      const posArr = pGeo.attributes.position.array;
      const targetWorldX = pointerSmooth.x * 3.6;
      for (let i = 0; i < P_COUNT; i++) {
        const idx = i * 3;
        posArr[idx + 1] += pSpeed[i] * 0.014;
        if (posArr[idx + 1] > 3.8) posArr[idx + 1] = -3.8;
        const driftX = pBaseX[i] + Math.sin(elapsed * 0.45 + pPhase[i]) * 0.28;
        posArr[idx] += ((driftX * 0.78 + targetWorldX * 0.22) - posArr[idx]) * 0.015;
      }
      pGeo.attributes.position.needsUpdate = true;

      const sArr = sGeo.attributes.position.array;
      for (let i = 0; i < S_COUNT; i++) {
        const src = sIndices[i] * 3;
        sArr[i * 3] = posArr[src];
        sArr[i * 3 + 1] = posArr[src + 1];
        sArr[i * 3 + 2] = posArr[src + 2];
      }
      sGeo.attributes.position.needsUpdate = true;
      sMat.opacity = 0.26 + Math.abs(Math.sin(elapsed * 0.85)) * 0.32;
    }

    // Reactive studio lights
    violetRim.intensity = 10.5 + Math.sin(elapsed * 0.9) * 1.4 + explodeAmount * 3.2;
    champagneRim.intensity = 7.6 + scrollSmoothP * 3.4;

    renderer.render(scene, camera);

    if (!firstFrameFired) {
      firstFrameFired = true;
      onFirstFrame();
    }

    onVelocity(scrollDelta * 120, userYawVel);

    if (!isStill) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  // Kick off immediately (or render exact pinned frame in ?still mode)
  renderFrame(performance.now());

  return {
    setShaderMode,
    setExplode,
    getMode: () => currentMode,
    getExplode: () => manualExplode,
    setPointer,
    setScrollProgress,
    setDragging: (flag, x = 0, y = 0) => {
      isDragging = flag;
      dragLastX = x;
      dragLastY = y;
    },
    dragMove: (x, y) => {
      if (!isDragging) return;
      setDragInput(x - dragLastX, y - dragLastY);
      dragLastX = x;
      dragLastY = y;
    },
    resetOrbit,
    destroy: () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    }
  };
}
