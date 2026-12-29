import * as THREE from 'three';
import { PictureLoader } from '../core/picture-loader.js';
import { leafLight } from './leaf-light.js';
import { treeViews } from './tree-views.js';

export const TREE_KINDS = ['neem', 'peepal', 'ashoka', 'eucalyptus', 'palm'];
const TEX = new URL('../../assets/tex/trees/', import.meta.url).href;

// Complementary screen-door coverage keeps the two representations from
// stacking at full brightness. Use the same stable pixel mask on both.
export function treeTransition(shader, far) {
  if (far) {
    shader.vertexShader = 'attribute float nearWeight; varying float vFade;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFade = nearWeight;');
  }
  shader.fragmentShader = 'varying float vFade;\n' + shader.fragmentShader
    .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      float treeNoise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      if (treeNoise ${far ? '<' : '>='} vFade) discard;`);
}

// The atlas holds plain leaf and bark colour and, in a second texture, the surface normals of the near trees, seen
// from 5 x 5 directions over the upper half sphere. No light is baked in: a far tree is lit by the same sun, sky and
// leaf shading as the near one, so nothing changes colour when one takes over from the other.
// `shadow` draws the card toward the light for the shadow map instead of toward the camera.
function treeCard(shader, shadow) {
  shader.uniforms.treeShape = { value: TREE_KINDS.map((k) => new THREE.Vector4(...treeViews[k].center, treeViews[k].side)) };
  shader.uniforms.treeGain = { value: GAIN };
  shader.uniforms.treeNormals = { value: textures().normals };
  const shared = 'varying vec2 vCard; varying vec2 vGrid; varying vec2 vTile; varying float vGain; varying mat3 vTreeN;\n';
  shader.vertexShader = shared + 'attribute float treeKind; uniform vec4 treeShape[5]; uniform float treeGain[5];\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      vec4 shape = treeShape[int(treeKind + .5)];
      vec3 treeCenter = shape.xyz;
      mat3 basis = mat3(instanceMatrix);
      vec3 axisScale = max(vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])),vec3(.000001));
      ${shadow ? 'vec3 viewRay = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);'
    : 'vec3 viewRay = cameraPosition - (instanceMatrix * vec4(treeCenter,1.)).xyz;'}
      vec3 ray = (viewRay * basis) / axisScale;
      ray.y = max(0.,ray.y);
      vec3 oct = ray / max(.00001,dot(abs(ray),vec3(1.)));
      vGrid = clamp((vec2(oct.x+oct.z, oct.x-oct.z)+1.)*2., 0., 4.);
      vec3 toEye = normalize(ray + vec3(0.,.00001,0.));
      vec3 right = toEye.y>.999 ? vec3(1.,0.,0.) : normalize(cross(vec3(0.,1.,0.),toEye));
      vec3 transformed = treeCenter + (right*position.x + cross(toEye,right)*position.y)*shape.w;
      vCard = uv; vGain = treeGain[int(treeKind + .5)];
      vTile = vec2(mod(treeKind + .5,3.) - .5,floor((treeKind + .5)/3.));
      vTreeN = mat3(viewMatrix) * mat3(basis[0]/axisScale.x, basis[1]/axisScale.y, basis[2]/axisScale.z);`);
  // Between two baked directions the card dissolves from one to the other over a few degrees instead of jumping.
  shader.fragmentShader = shared + 'uniform sampler2D treeNormals;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 turn = smoothstep(.34, .66, fract(vGrid));
      vec2 grain = fract(vec2(43.17, 61.73) * fract(vec2(dot(gl_FragCoord.xy, vec2(.0813, .0357)), dot(gl_FragCoord.xy, vec2(.0291, .0927)))));
      vec2 view = min(floor(vGrid) + step(grain + .0001, turn), 4.);
      vec2 toAtlas = .2 / vec2(3.,2.), at = (floor(vTile + .5) + (view + clamp(vCard,.004,.996))*.2)/vec2(3.,2.);
      vec2 gx = dFdx(vCard)*toAtlas, gy = dFdy(vCard)*toAtlas;
      vec4 leafTexel = textureGrad(map, at, gx, gy);
      { vec2 size = vec2(textureSize(map, 0)); float lod = .5*log2(max(dot(gx*size,gx*size), dot(gy*size,gy*size)));
        leafTexel.a = min(1., leafTexel.a * (1. + clamp(lod, 0., 4.) * .16));
        // Close by, a texel is wider than a leaf: break its soft edge into leaf-sized flecks fixed to the card.
        vec2 fleck = floor(vCard * vec2(560., 560.)) + view * 17.;
        leafTexel.a += (fract(52.98 * fract(dot(fleck, vec2(.0671, .1158)))) - .5) * .5 * (1. - smoothstep(-1.2, .4, lod)) * (1. - smoothstep(.42, .58, leafTexel.a)); }
      diffuseColor *= leafTexel;
      ${shadow ? '' : `vec4 coded = textureGrad(treeNormals, at, gx, gy);
      vec3 facing = coded.xyz * 2. - 1.;
      float treeLeaf = smoothstep(.6, .9, coded.a);   // bark is marked in alpha
      // One texel covers leaves that face many ways: its mean normal is short, and it catches that much less sun.
      float treeFacing = min(1., length(facing));
      vec3 treeNormal = normalize(vTreeN * facing);`}`);
}

// Ambient occlusion darkens the many small gaps of a near crown but finds nothing on a flat card. The card takes the
// same loss from the pass's current strength (scene.userData.ao, 0 when it is off), over the same 60-180 m fade.
const occlusion = { value: 0 };
const OCCLUDED = .87;
// What a flat card cannot show (leaf shading leaf, sky through thin sprays), measured against the near mesh at
// 34 m and 70 m, at 9:00, 12:00 and 16:30 from three sides: neem, peepal, ashoka, eucalyptus, palm.
const GAIN = [.88, .88, .91, 1.58, .8];
let shared = null, atlas = null;
function textures() {
  if (atlas) return atlas;
  const tl = new PictureLoader();
  atlas = { map: tl.load(TEX + 'oct-trees.webp'), normals: tl.load(TEX + 'oct-trees-n.webp') };
  atlas.map.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}
// { card, depth }: one material pair for every far tree in the game
export function treeImpostor() {
  if (shared) return shared;
  const { map } = textures();
  const card = new THREE.MeshStandardMaterial({ map, alphaTest: .36, alphaToCoverage: true, roughness: .9 });
  card.onBeforeCompile = (shader) => {
    leafLight(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('normal = normalize(vNormal);', 'normal = treeNormal;')
      .replace('float through = ', 'float through = treeLeaf * ')
      .replace('sun * .38', 'sun * .38 * treeLeaf')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= treeFacing;')
      .replace('#include <opaque_fragment>', `outgoingLight *= vGain * mix(1., ${OCCLUDED}, treeOcclusion * (1. - smoothstep(60., 180., length(vViewPosition))));
#include <opaque_fragment>`);
    shader.uniforms.treeOcclusion = occlusion;
    shader.fragmentShader = 'uniform float treeOcclusion;\n' + shader.fragmentShader;
    treeTransition(shader, true);
    treeCard(shader, false);
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);');
  };
  card.customProgramCacheKey = () => 'treeCard';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .36, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => { treeTransition(shader, true); treeCard(shader, true); };
  depth.customProgramCacheKey = () => 'treeCardDepth';
  shared = { card, depth };
  return shared;
}
// per-tile (or per-chunk) instanced far trees. rows: [[kind, Matrix4, Color]]
export function treeCards(rows, name) {
  const geometry = new THREE.PlaneGeometry();
  geometry.setAttribute('treeKind', new THREE.InstancedBufferAttribute(Float32Array.from(rows, (r) => r[0]), 1));
  geometry.setAttribute('nearWeight', new THREE.InstancedBufferAttribute(new Float32Array(rows.length), 1).setUsage(THREE.DynamicDrawUsage));
  // Cards turn around the baked model centre, which can be above or beside the tree's base.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 16);
  const { card, depth } = treeImpostor(), draw = new THREE.InstancedMesh(geometry, card, rows.length);
  draw.customDepthMaterial = depth;
  draw.onBeforeRender = (renderer, scene) => { occlusion.value = scene.userData?.ao ?? 0; };
  draw.name = name;
  rows.forEach(([, matrix, tint], i) => { draw.setMatrixAt(i, matrix); draw.setColorAt(i, tint); });
  draw.computeBoundingSphere();
  return draw;
}
