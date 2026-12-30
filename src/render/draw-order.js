// Solid things are drawn shader by shader, then material by material, near before far. Three goes by material alone, so
// two materials with the same shader end up far apart and the shader, its lights and its textures are bound again in between.
export function byShader(renderer) {
  let shader = new Int32Array(4096), known = 0;
  const of = (material) => {
    const { id } = material, { properties } = renderer;   // new ones after a lost context
    if (id < shader.length && shader[id]) return shader[id];
    const program = properties.has(material) && properties.get(material).currentProgram;
    if (!program) return 0;
    if (id >= shader.length) { const larger = new Int32Array(Math.max(id + 1, shader.length * 2)); larger.set(shader); shader = larger; }
    return shader[id] = program.id + 1;
  };
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder ||
    (a.material === b.material ? 0 : of(a.material) - of(b.material) || a.material.id - b.material.id) || a.z - b.z || a.id - b.id);
  // Lamps, fog and weather give materials another shader. An old number only costs time, so now and then is enough.
  return (now) => { if (now - known > 2000) { known = now; shader.fill(0); } };
}
