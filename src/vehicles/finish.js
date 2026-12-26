import * as THREE from 'three';
import { WU } from '../env/wet.js';

// The sky probe is an open field: no skyline, and a sunlit floor. A clear coat facing it has nothing to
// mirror and reads as matt plastic. Everything polished on a vehicle without a live street probe mirrors this
// instead: a sky with soft clouds that brightens toward the horizon, a broken row of roofs and trees about
// STREET metres off that slides past as the car moves, dark asphalt below, and lamps in a row at night.
const STREET_GLSL = `
      uniform float streetNight;
      float streetHash(float n){ return fract(sin(n*127.1)*43758.5453); }
      float roofline(float u){
        float cell=floor(u),along=fract(u);
        return mix(streetHash(cell),streetHash(cell+1.),smoothstep(.86,1.,along))*5.4+1.6+.35*sin(u*9.)*step(.55,streetHash(cell));
      }
      vec3 streetReflection(vec3 light,vec3 ray,vec3 at,float blur){
        float flat_=max(length(ray.xz),.001),rise=ray.y/flat_;
        vec2 way=ray.xz/flat_,seen=at.xz+way*24.;
        float u=(seen.x+seen.y*.73)*.11,roof=roofline(u)/24.;
        float soft=.012+blur*.35+min(fwidth(rise),.5)*.6;
        float wall=1.-smoothstep(roof-soft,roof+soft,rise);
        float road=1.-smoothstep(-.02-soft,.015+soft,rise);
        float level=dot(light,vec3(.2126,.7152,.0722));
        // Sky: a bright haze band over the roofs, deeper overhead, long torn clouds.
        vec2 drift=ray.xz/(max(ray.y,0.)+.32);
        float cloud=sin(drift.x*2.1+1.3*sin(drift.y*1.7))*sin(drift.y*2.6+1.1*sin(drift.x*1.3+.7));
        float crisp=1.-smoothstep(.1,.5,blur);
        vec3 sky=light*(1.+.34*exp(-max(rise,0.)*1.9)-.26*smoothstep(.5,3.,rise)+crisp*.2*smoothstep(-.1,.7,cloud));
        // Houses and trees in shade, some fronts paler, darker towards the ground.
        float front=streetHash(floor(u)+7.);
        vec3 shade=mix(light,vec3(level),.8)*mix(vec3(.13,.15,.10),vec3(.36,.32,.28),smoothstep(.25,.75,front));
        shade*=mix(.62,1.,smoothstep(0.,.25,rise));
        vec3 seenLight=mix(sky,shade,wall);
        if(streetNight>.02){
          // Street lamps in a row, 8 m up, warm and cool ones, and the lit shop fronts under them.
          vec2 post=vec2(fract(u*1.35)-.5,(rise-.31)*2.4);
          float size=.045+blur*.3,lamp=exp(-dot(post,post)/(size*size));
          float shops=(1.-smoothstep(.02,.13+soft,abs(rise-.075)))*step(.42,front)*(.6+.4*sin(u*7.+3.*sin(u*2.3)));
          seenLight+=streetNight*(vec3(1.,.78,.5)*lamp*1.5*min(1.,.0036/(size*size)+.12)+mix(vec3(1.,.72,.42),vec3(.72,.86,1.),step(.7,front))*shops*.1);
        }
        // The car's own shadow lies under the sills, then open road, a worn lane line and the far kerb.
        float reach=.95/max(-rise,.02);
        float open=smoothstep(.75,2.1,reach),line=smoothstep(3.1,3.3,reach)*(1.-smoothstep(3.55,3.8,reach))*crisp;
        vec3 tar=vec3(level)*vec3(.95,.975,1.)*(mix(.07,.44,open)+line*.42-.12*smoothstep(5.,12.,reach));
        return mix(seenLight,tar,road);
      }`;
const STREET_COAT = `#include <lights_fragment_maps>
      #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular) && !defined(STREET_PROBE)
      {
        vec3 streetAt=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        radiance=streetReflection(radiance,inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix),streetAt,material.roughness);
        #ifdef USE_CLEARCOAT
          clearcoatRadiance=streetReflection(clearcoatRadiance,
            inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix),streetAt,material.clearcoatRoughness);
        #endif
      }
      #endif
      #if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse)
        // What faces the road gets the dark under the car, not an open sunlit field.
        {
          float up=smoothstep(-.75,.45,inverseTransformDirection(geometryNormal,viewMatrix).y),own=mix(.25+.5*up,1.,streetNight);
          const vec3 seen=vec3(.2126,.7152,.0722);
          iblIrradiance=mix(vec3(dot(iblIrradiance,seen)),iblIrradiance,own)*mix(.42,1.,up);
          irradiance=mix(vec3(dot(irradiance,seen)),irradiance,own)*mix(.6,1.,up);
        }
      #endif`;
// Polished lacquer over the body: a car this size on screen needs a stronger mirror than bare polyurethane
// (4%) before the street in it can be read.
const LACQUER = `#include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoatF0=vec3(.12);
      #endif`;
export function streetCoat(shader) {
  if (shader.uniforms.streetNight) return;
  shader.uniforms.streetNight = WU.uWetN;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_physical_fragment>', LACQUER)
    .replace('#include <common>', '#include <common>' + STREET_GLSL)
    .replace('#include <lights_fragment_maps>', STREET_COAT);
}

// Chrome, alloy, lamps and gloss trim: the same street in the bare surface, on top of what the material already does.
// photo: a wheel whose alloy is only painted into its texture. The bright parts of the picture are the metal.
const glossed = new WeakSet();
export function streetGloss(material, photo = false) {
  if (glossed.has(material) || material.userData.paint || !material.isMeshStandardMaterial) return material;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  glossed.add(material);
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    streetCoat(shader);
    if (photo) shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      { float alloy=smoothstep(.045,.24,dot(diffuseColor.rgb,vec3(.3333)));
        metalnessFactor=max(metalnessFactor,.88*alloy); roughnessFactor=mix(roughnessFactor,.27,alloy); diffuseColor.rgb*=1.+.35*alloy; }`);
  };
  material.customProgramCacheKey = () => key + (photo ? '|street-alloy' : '|street');
  return material;
}

// A wheel face is cut on a lathe after painting: bright metal where it looks outward, dark graphite in the
// recesses and on the flanks of the spokes. Baked into the vertices, so near and far versions share it.
// `toNode` takes the mesh into vehicle space, where the axle runs along x.
const FACE = [.80, .81, .83], RECESS = [.045, .047, .052];
export function machineWheel(geometry, toNode, face, tone = 1) {
  const g = geometry.clone(), position = g.attributes.position, normal = g.attributes.normal;
  if (!normal) g.computeVertexNormals();
  const n = position.count, out = new Float32Array(n * 3), p = new THREE.Vector3(), turn = new THREE.Matrix3().getNormalMatrix(toNode);
  for (let i = 0; i < n; i++) {
    const x = Math.abs(p.fromBufferAttribute(position, i).applyMatrix4(toNode).x);
    const look = Math.abs(p.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(turn).normalize().x);
    const lit = THREE.MathUtils.smoothstep(look, .55, .86) * (1 - .86 * THREE.MathUtils.smoothstep(face - x, .022, .07));
    for (let c = 0; c < 3; c++) out[i * 3 + c] = (RECESS[c] + (FACE[c] - RECESS[c]) * lit) * tone;
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

// The fleet meshes use metres in the vehicle frame. Keep road spray attached
// to the panels through turns and instance transforms, with no extra passes.
function coat(shader) {
  streetCoat(shader);
  shader.uniforms.bodyWet = WU.uWetW;
  // A black car stays black. Seen along its flank it mirrors a low bright sky, and two glossy layers, both at full
  // strength, turned it silver.
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse)
        iblIrradiance*=mix(.58,1.,smoothstep(.12,.95,bodyPoint.y));
      #endif
      #if defined(USE_ENVMAP) && defined(USE_CLEARCOAT)
        { float deep=1.-smoothstep(.015,.16,tone); radiance*=1.-.72*deep; clearcoatRadiance*=1.-.12*deep; material.clearcoatF0=vec3(mix(.115,.17,deep)); irradiance*=mix(.7,1.,smoothstep(.12,.95,bodyPoint.y)); }
      #endif`);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float crush;\nvarying float bodyCrush;\nvarying vec3 bodyPoint;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nbodyPoint=position;\nbodyCrush=crush;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 bodyPoint;
      varying float bodyCrush;
      uniform float bodyWet;
      float panelHash(vec2 uv) {
        vec3 p=fract(uv.xyx*vec3(.1031,.103,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      // In all three directions: seen along the slanted corner of a bumper a flat pattern smears into brush strokes.
      float panelGrain(vec3 cell) { return panelHash(vec2(cell.x+cell.z*37.,cell.y+cell.z*11.)); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float nearBody=1.-smoothstep(12.,44.,length(vViewPosition));
      float along=bodyPoint.z+bodyPoint.x*.71;
      vec2 panelUV=vec2(along,bodyPoint.y);
      float footprint=length(fwidth(panelUV));
      float grit=panelGrain(floor(bodyPoint*vec3(135.,210.,135.)));
      float flecks=(grit-.5)*(1.-smoothstep(.002,.012,footprint));
      float lowerPanel=1.-smoothstep(.23,.82,bodyPoint.y+.035*sin(along*8.)+.12*flecks);
      float dust=lowerPanel*(.15+.12*flecks)*nearBody;
      vec3 sediment=mix(vec3(.215,.153,.092),vec3(.061,.046,.034),bodyWet);
      diffuseColor.rgb=mix(diffuseColor.rgb,sediment,dust);
      diffuseColor.rgb*=1.+flecks*.032*nearBody;
      // Colours are sprayed over aluminium flake, whites and creams are solid paint.
      float tone=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      // White is never paper: with a little held back the mirrored sky and street can lie on top of it.
      diffuseColor.rgb*=mix(1.,.87,smoothstep(.42,.75,tone));
      float flake=(1.-smoothstep(.34,.68,tone))*(1.-dust*2.);
      // Crushed panels lose their paint along the folds: long scrapes down to
      // primer and steel. Undamaged meshes have no crush attribute and read 0.
      float scrape=0.;
      if(bodyCrush>.02){
        // Broad worn patches, broken up by fine scratches and small chips.
        vec3 at=bodyPoint*5.3;
        float patchy=sin(at.x*1.7+sin(at.y*2.3))*sin(at.y*2.1+at.z*1.3)*sin(at.z*1.9+at.x*.7)*.5+.5;
        float worn=smoothstep(.04,.5,bodyCrush)*smoothstep(.42,.86,patchy+bodyCrush*.16);
        float slant=bodyPoint.y+along*.07;
        float lane=floor(slant*310.),dash=floor(along*8.+panelHash(vec2(lane,3.))*9.);
        float line=step(.80,panelHash(vec2(dash,lane)));
        float chip=step(.90,panelHash(floor(panelUV*vec2(150.,165.))));
        float sharp=1.-smoothstep(.003,.014,footprint);
        float grain=mix(.26,max(line*.9,chip),sharp);
        scrape=worn*grain;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.275,.28),scrape*.8);
        diffuseColor.rgb*=1.-.16*bodyCrush;
      }`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.34),flake);
      roughnessFactor=mix(roughnessFactor,.65,dust*1.8);
      roughnessFactor=mix(roughnessFactor,.18,bodyWet*.46);
      roughnessFactor=mix(roughnessFactor,.62,scrape);`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor=mix(metalnessFactor,max(metalnessFactor,.52),flake*(1.-scrape));`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // Loose flake orientation: a fine sparkle under the sun, gone a few metres away.
        vec3 grain=floor(bodyPoint*620.);
        float sparkle=flake*(1.-smoothstep(.0008,.004,footprint));
        normal=normalize(normal+sparkle*.16*(vec3(panelGrain(grain),panelGrain(grain+17.),panelGrain(grain+41.))-.5));
      }`)
    .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoatRoughness=clamp(material.clearcoatRoughness+dust*.86+
          .022*nearBody*(.5+flecks)-bodyWet*.018,.052,.48);
        material.clearcoat*=(1.-dust*1.9)*(1.-scrape)*(1.-.35*bodyCrush);
      #endif`);
}

export function roadPaint(material) {
  material.onBeforeCompile=coat;
  material.customProgramCacheKey=()=> 'vehicle-road-paint-6';
  return material;
}

// THREE.Material.clone does not retain custom shader callbacks.
export function copyFinish(source) {
  const m=source.clone();
  m.onBeforeCompile=source.onBeforeCompile;
  m.customProgramCacheKey=source.customProgramCacheKey;
  return m;
}

// Laminated glass stays in its frame when it breaks. Cracks spread from the
// damaged edge and the crushed pane turns white.
export function crackedGlass(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float crush;\nvarying float paneCrush;\nvarying vec3 panePoint;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\npaneCrush=crush;\npanePoint=position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying float paneCrush;
      varying vec3 panePoint;
      vec2 paneHash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.xx+q.yz)*q.zy);
      }
      // Distance to the nearest border between irregular shards.
      float shards(vec2 p) {
        vec2 cell=floor(p),part=fract(p);
        float a=8.,b=8.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
          vec2 g=vec2(float(x),float(y));
          float d=length(g+paneHash(cell+g)-part);
          if(d<a){b=a;a=d;}else b=min(b,d);
        }
        return b-a;
      }`)
    .replace('#include <opaque_fragment>', `if(paneCrush>.015){
        vec2 pane=vec2(panePoint.x+panePoint.z*.83,panePoint.y+panePoint.z*.31);
        float coarse=shards(pane*7.),fine=shards(pane*21.);
        float width=max(.035,length(fwidth(pane))*9.);
        float crack=(1.-smoothstep(0.,width,coarse))*smoothstep(.015,.12,paneCrush);
        crack=max(crack,(1.-smoothstep(0.,width*2.2,fine))*smoothstep(.12,.45,paneCrush));
        float frost=smoothstep(.15,.9,paneCrush)*.3;
        float white=max(crack*.85,frost);
        outgoingLight=mix(outgoingLight,vec3(.56,.62,.64)*(.35+.65*min(1.,dot(outgoingLight,vec3(1.4))+.45)),white);
        diffuseColor.a=max(diffuseColor.a,white);
      }
      #include <opaque_fragment>`);
}
