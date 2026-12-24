import { WU } from '../env/wet.js';

// The sky probe is an open field: no skyline, and a sunlit floor. A clear coat facing it has nothing to
// mirror and reads as matt plastic. Cars without a live street probe mirror this instead: dark asphalt
// below, a broken row of roofs and trees about STREET metres off that slides past as the car moves.
const STREET_GLSL = `
      float roofline(float u){
        float cell=floor(u),along=fract(u);
        float a=fract(sin(cell*127.1)*43758.5453),b=fract(sin((cell+1.)*127.1)*43758.5453);
        return mix(a,b,smoothstep(.86,1.,along))*5.4+1.6+.35*sin(u*9.)*step(.55,a);
      }
      vec3 streetReflection(vec3 light,vec3 ray,vec3 at,float blur){
        float flat_=max(length(ray.xz),.001),rise=ray.y/flat_;
        vec2 seen=at.xz+ray.xz/flat_*24.;
        float roof=(roofline((seen.x+seen.y*.73)*.11))/24.;
        float soft=.012+blur*.35;
        float wall=1.-smoothstep(roof-soft,roof+soft,rise);
        float road=1.-smoothstep(-.02-soft,.015+soft,rise);
        vec3 seenLight=mix(light,light*vec3(.40,.37,.33),wall);
        // The car's own shadow lies under the sills, then open sunlit road, a worn lane line and the far kerb.
        float reach=.95/max(-rise,.02);
        float open=smoothstep(.75,2.1,reach),line=smoothstep(3.1,3.3,reach)*(1.-smoothstep(3.55,3.8,reach));
        vec3 tar=light*(mix(.14,.86,open)+line*.55-.34*smoothstep(5.,12.,reach));
        return mix(seenLight,tar,road);
      }`;
const STREET_COAT = `#include <lights_fragment_maps>
      #if defined(USE_CLEARCOAT) && defined(USE_ENVMAP) && !defined(STREET_PROBE)
        clearcoatRadiance=streetReflection(clearcoatRadiance,
          inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix),
          cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz,material.clearcoatRoughness);
      #endif`;
// Polished lacquer over the body: a car this size on screen needs a stronger mirror than bare polyurethane
// (4%) before the street in it can be read.
const LACQUER = `#include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoatF0=vec3(.085);
      #endif`;
export function streetCoat(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_physical_fragment>', LACQUER)
    .replace('#include <common>', '#include <common>' + STREET_GLSL)
    .replace('#include <lights_fragment_maps>', STREET_COAT);
}

// The fleet meshes use metres in the vehicle frame. Keep road spray attached
// to the panels through turns and instance transforms, with no extra passes.
function coat(shader) {
  streetCoat(shader);
  shader.uniforms.bodyWet = WU.uWetW;
  // A black car stays black. Seen along its flank it mirrors a low bright sky, and two glossy layers, both at full
  // strength, turned it silver.
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined(USE_ENVMAP) && defined(USE_CLEARCOAT)
        { float deep=1.-smoothstep(.015,.16,tone); radiance*=1.-.72*deep; clearcoatRadiance*=1.-.42*deep; }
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
      }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float nearBody=1.-smoothstep(12.,44.,length(vViewPosition));
      float along=bodyPoint.z+bodyPoint.x*.71;
      vec2 panelUV=vec2(along,bodyPoint.y);
      float footprint=length(fwidth(panelUV));
      float grit=panelHash(floor(panelUV*vec2(135.,210.)));
      float flecks=(grit-.5)*(1.-smoothstep(.002,.012,footprint));
      float lowerPanel=1.-smoothstep(.23,.82,bodyPoint.y+.035*sin(along*8.)+.12*flecks);
      float dust=lowerPanel*(.15+.12*flecks)*nearBody;
      vec3 sediment=mix(vec3(.215,.153,.092),vec3(.061,.046,.034),bodyWet);
      diffuseColor.rgb=mix(diffuseColor.rgb,sediment,dust);
      diffuseColor.rgb*=1.+flecks*.032*nearBody;
      // Colours are sprayed over aluminium flake, whites and creams are solid paint.
      float tone=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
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
        vec2 grain=floor(panelUV*vec2(620.));
        float sparkle=flake*(1.-smoothstep(.0008,.004,footprint));
        normal=normalize(normal+sparkle*.16*(vec3(panelHash(grain),panelHash(grain+17.),panelHash(grain+41.))-.5));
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
  material.customProgramCacheKey=()=> 'vehicle-road-paint-5';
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
