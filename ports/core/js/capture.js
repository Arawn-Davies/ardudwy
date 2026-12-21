// Run in the web game (a development build) by ports/capture.sh: the static things main.ts adds to the
// scene beside the world (the railway, platforms, street lamps, doorstep clutter, bus stops, signs), as
// JSON for the bake. Typed arrays are base64.
(async () => {
  navigator.getGamepads = () => [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let k = 0; k < 180 && !window.ardudwyDebug; k++) await wait(1000);
  await wait(20000); // the railway and the rest load after the world
  const d = window.ardudwyDebug;
  d.allLamps?.(); // (the game draws only the lamps near the camera: the bake takes every one)
  const scene = d.scene;
  const b64 = (a) => {
    const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  // what moves or can be used, and what isn't scenery: not captured
  // (the street lamps too: the ports draw their own near you, lampPools.ts)
  const SKIP = /^(crowd|traffic|figure|car|bicycle|plane|sea|glimpse|interior|rain|stars|moon|smoke|packets|cash|weaponPickups|lamps)/;
  const out = [];
  const take = (m) => {
    const g = m.geometry;
    const pos = g?.attributes?.position;
    if (!pos || !m.visible) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat || mat.type === "ShaderMaterial" || mat.type === "MeshBasicMaterial" || mat.type === "SpriteMaterial") return;
    m.updateWorldMatrix(true, false);
    const ni = g.getAttribute("normal");
    const col = mat.vertexColors ? g.getAttribute("color") : undefined;
    const e = {
      name: m.name || m.parent?.name || "",
      position: b64(new Float32Array(pos.array)),
      normal: ni ? b64(new Float32Array(ni.array)) : "",
      colour: col ? b64(new Float32Array(col.array)) : "",
      index: g.index ? b64(new Uint32Array(g.index.array)) : "",
      matrix: Array.from(m.matrixWorld.elements),
      hex: mat.color ? mat.color.getHex() : 0xffffff,
      // (lit now, or lit after dark: a street lamp's head, dark when this runs by day)
      glow: (mat.emissive && mat.emissive.getHex() !== 0) || mat.userData?.glowsAfterDark ? 1 : 0,
      twoSided: mat.side === 2 ? 1 : 0, // (THREE.DoubleSide: seen from either face, as the railway's flat rails)
    };
    if (m.isInstancedMesh) {
      // every placement, where only those near are drawn in the web game (the clutter): the ports choose for themselves
      e.instances = b64(m.userData.allMatrices ? new Float32Array(m.userData.allMatrices) : new Float32Array(m.instanceMatrix.array.slice(0, m.count * 16)));
      if (m.instanceColor) e.tints = b64(new Float32Array(m.instanceColor.array.slice(0, m.count * 3)));
    }
    out.push(e);
  };
  for (const top of scene.children) {
    if (top === d.world?.group || top.name === "world" || SKIP.test(top.name)) continue;
    if (!top.visible) continue;
    if (top.isMesh) take(top);
    else if (top.name) top.traverse((o) => o.isMesh && o !== top && take(o));
  }
  return JSON.stringify(out);
})()
