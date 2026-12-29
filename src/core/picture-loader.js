import * as THREE from 'three';
import { startOrder } from './start-order.js';

// THREE.TextureLoader for pictures the city's builder only binds: at the start they are asked for behind the models it stands
// waiting for (start-order.js). The texture comes back at once and is filled in later, as from any TextureLoader.
export class PictureLoader extends THREE.TextureLoader {
  load(url, onLoad, onProgress, onError = console.error) {
    const texture = new THREE.Texture();
    startOrder.picture(new Promise((settled) => {
      startOrder.models.then(() => super.load(url, ({ image }) => {
        texture.image = image; texture.needsUpdate = true;
        settled(); onLoad?.(texture);
      }, onProgress, (error) => { settled(); onError(error); }));
    }));
    return texture;
  }
}
