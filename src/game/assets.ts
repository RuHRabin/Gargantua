import * as THREE from "three";
import skyUrl from "../assets/world/milkyway.webp";
import hullUrl from "../assets/world/hull.webp";
import millerUrl from "../assets/world/miller.webp";
import mannUrl from "../assets/world/mann.webp";
import edmundsUrl from "../assets/world/edmunds.webp";
import { loadModels, type Models } from "./models";

export interface Assets {
  sky: THREE.Texture;
  hull: THREE.Texture;
  models: Models;
}

const PLANET_URLS = { MILLER: millerUrl, MANN: mannUrl, EDMUNDS: edmundsUrl };
export type PlanetName = keyof typeof PLANET_URLS;

/** Decoded off the main thread where the browser can, so a large map never stalls a frame. */
async function loadTexture(url: string, prepare: (texture: THREE.Texture) => void) {
  let texture: THREE.Texture;
  if (typeof createImageBitmap === "function") {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    // Bitmaps ignore the flip-on-upload flag, so flip while decoding.
    texture = new THREE.Texture(await createImageBitmap(await response.blob(), { imageOrientation: "flipY", colorSpaceConversion: "none" }) as unknown as HTMLImageElement);
    texture.flipY = false;
  } else texture = await new THREE.TextureLoader().loadAsync(url);
  prepare(texture);
  texture.needsUpdate = true;
  return texture;
}

let pending: Promise<Assets> | null = null;

/** Everything the first frame needs, downloaded together. */
export function loadAssets() {
  pending ??= Promise.all([
    loadTexture(skyUrl, (t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
    }),
    loadTexture(hullUrl, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
    }),
    loadModels(),
  ]).then(([sky, hull, models]) => ({ sky, hull, models }));
  pending.catch(() => { pending = null; });
  return pending;
}

/** The planets are small in the first shot, so their maps can arrive after the title screen is up. */
export function loadPlanet(name: PlanetName) {
  return loadTexture(PLANET_URLS[name], (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
  });
}
