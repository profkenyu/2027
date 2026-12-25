// TR-Q1 cruise hulls share a 5.8-unit span. Frame a small hard map around
// just the eight material batches, excluding labels, ghosts and exhaust.
window.TRHullLight = function (renderer, ship, key) {
  for (const part of ship.children) {
    if (part.isMesh && part.material.isMeshStandardMaterial)
      part.castShadow = part.receiveShadow = true;
  }
  // DELAY fades the entire vessel with opacity. Preserve that envelope.
  window.TRHullLight.recoverHull(ship, renderer, true);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = 0; // BasicShadowMap, nearest depth sample
  key.castShadow = true;
  const shadow = key.shadow;
  shadow.mapSize.set(128, 128);
  shadow.bias = -0.00055;
  shadow.intensity = 0.94;

  // A directional source has no physical origin. Translate only its shadow
  // camera along with the hull, keeping the scene's moving light vector intact.
  const position = ship.position.clone(), aim = position.clone();
  const proxy = { matrixWorld: key.matrixWorld.clone(), target: ship };
  const update = shadow.updateMatrices;
  shadow.updateMatrices = function (light) {
    const s = Math.max(1e-6, ship.matrixWorld.getMaxScaleOnAxis());
    const extent = 3.55 * s;
    const camera = this.camera;
    if (camera.right !== extent) {
      camera.left = camera.bottom = -extent;
      camera.right = camera.top = extent;
      camera.near = extent;
      camera.far = 3 * extent;
      this.normalBias = 0.012 * s;
      camera.updateProjectionMatrix();
    }
    position.setFromMatrixPosition(light.matrixWorld);
    aim.setFromMatrixPosition(light.target.matrixWorld);
    position.sub(aim).setLength(2 * extent);
    aim.setFromMatrixPosition(ship.matrixWorld);
    proxy.matrixWorld.setPosition(position.add(aim));
    update.call(this, proxy);
  };
  return shadow;
};

// Grade each material once, even for the two stars in TRANSFER. This is an
// artistic adjustment ahead of the tone curve. Local occlusion still applies
// to the lifted colour, keeping panel seams and recesses dark.
const gradedHullMaterials = new WeakSet();
window.TRHullLight.recoverHull = function (root, renderer, fadingHull = false) {
  // FOLD writes straight to sRGB. ACES compresses the same low values further.
  const gain = renderer.toneMapping ? "0.032" : "0.008";
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.receiveShadow) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!m.isMeshStandardMaterial || !m.toneMapped || gradedHullMaterials.has(m)) continue;
      if (m.transparent && !fadingHull) continue;
      gradedHullMaterials.add(m);
      const compile = m.onBeforeCompile.bind(m), id = m.customProgramCacheKey();
      m.customProgramCacheKey = () => id + "-hull-toe-" + gain;
      m.onBeforeCompile = (shader, engine) => {
        compile(shader, engine);
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <aomap_fragment>",
          `vec3 hullLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse
                         + reflectedLight.directSpecular + reflectedLight.indirectSpecular
                         + totalEmissiveRadiance;
           float hullShade = 1.0 - smoothstep(.008, .15, max3(hullLight));
           vec3 paint = sqrt(clamp(diffuseColor.rgb, 0.0, 1.0));
           reflectedLight.indirectDiffuse += ${gain} * hullShade * paint * (1.6 - .6 * paint);
           #include <aomap_fragment>`,
        );
      };
    }
  });
};

// Sun-like source. 5772 K Planckian approximation (Kang xy fit) divided
// by a 5000 K camera white in linear sRGB, then normalized to unit Y.
// The cool bias is a camera choice. UV is outside the visible channels.
window.TRHullLight.sunRGB = Object.freeze([0.91004, 1.00779, 1.18774]);

// The planet is a finite disc at these distances. Integrate the illuminated
// part of four equal projected annuli, with the terminator clipped analytically.
// The single directional fill approximates the disc for a facing panel.
window.TRHullLight.planetshine = function (fill, key, sun, radius) {
  const p = fill.position, q = fill.target.position;
  const x = q.x - p.x, y = q.y - p.y, z = q.z - p.z;
  const d = Math.sqrt(x * x + y * y + z * z);
  if (radius <= 0 || d <= 0) { fill.intensity = 0; return; }
  const k = Math.min(1, radius / d);
  const c = Math.max(-1, Math.min(1, (x * sun.x + y * sun.y + z * sun.z) / (d * sun.length())));
  const s = Math.sqrt(1 - c * c);
  let incident = 0;
  for (let i = 0; i < 4; i++) {
    const u = (i + .5) / 4;
    const a = Math.sqrt(1 - u), b = Math.sqrt(1 - k * k * u);
    const mean = c * (a * b + k * u), span = s * Math.sqrt(u) * (b - k * a);
    if (mean >= span) incident += mean;
    else if (mean > -span) {
      const edge = Math.sqrt(Math.max(0, span * span - mean * mean));
      incident += (edge + mean * Math.atan2(edge, -mean)) / Math.PI;
    }
  }
  const flux = .25 * k * k * incident;
  // Compress only this approximation for close views of a wide source.
  const albedo = fill.userData.meanReflectance;
  fill.intensity = key.intensity * flux / (1 + flux * albedo / .06);
};

window.TRHullLight.setSun = function (key, fill, world) {
  // Representative linear surface colours from the respective terrain shaders.
  const rgb = [
    [.22, .159, .092], [.14, .17, .19], [.21, .202, .193], [.275, .204, .14],
  ][world - 1];
  key.color.fromArray(window.TRHullLight.sunRGB).multiplyScalar(world === 4 ? .90 : .82);
  fill.color.fromArray(rgb).multiply(key.color);
  fill.userData.meanReflectance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
};
