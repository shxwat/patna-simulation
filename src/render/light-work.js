import * as THREE from 'three';

// Three works out every light for every pixel, also a lamp that is off by day or too far to reach it, and looks sixteen
// times into the shadow map for a wall that faces away from the sun. All of that comes to nothing in the end, so it is
// left out here. The picture is the same.
export function skipIdleLights() {
  const chunks = THREE.ShaderChunk, name = 'lights_fragment_begin';
  const change = (from, to, times) => {
    const parts = chunks[name].split(from);
    if (parts.length !== times + 1) throw new Error('light-work: three.js light chunk changed');
    chunks[name] = parts.join(to);
  };
  const work = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  change(work, `if ( directLight.color != vec3( 0.0 ) ) ${work}`, 3);
  // lamps: no shadow to look up where the light does not get to
  change('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.visible = directLight.visible && directLight.color != vec3( 0.0 );', 1);
  // a coat of lacquer has a normal of its own
  change('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
		#if defined( RE_Direct ) && ! defined( USE_CLEARCOAT ) && ! defined( TOON )
		if ( dot( geometryNormal, directLight.direction ) <= 0.0 ) directLight.color = vec3( 0.0 );
		directLight.visible = directLight.color != vec3( 0.0 );
		#endif`, 1);
}
