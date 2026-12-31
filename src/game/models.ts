import * as THREE from "three";
import modelsUrl from "../assets/world/models.bin?url";

/**
 * Reads the meshes baked by tools/build_models.py. A purpose-built format keeps this to a few lines and one
 * small download, instead of a glTF parser plus files several times the size.
 */
interface Entry {
  name: string;
  vertices: number;
  indices: number;
  min: [number, number, number];
  size: number;
  groups: { material: string; start: number; count: number }[];
}

export type ModelName = "ranger" | "habitat" | "engine" | "cargo" | "hub" | "rock";
export interface Model { geometry: THREE.BufferGeometry; groups: Entry["groups"] }
export type Models = Record<ModelName, Model>;

async function gunzip(response: Response) {
  if (typeof DecompressionStream !== "undefined" && response.body) {
    return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  const { gunzipSync } = await import("three/examples/jsm/libs/fflate.module.js");
  return gunzipSync(new Uint8Array(await response.arrayBuffer())).slice().buffer as ArrayBuffer;
}

export async function loadModels(): Promise<Models> {
  const response = await fetch(modelsUrl);
  if (!response.ok) throw new Error(`models: ${response.status}`);
  const data = await gunzip(response);
  const headerLength = new DataView(data).getUint32(0, true);
  const entries: Entry[] = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, headerLength)));
  const models = {} as Models;
  let at = 4 + headerLength;
  for (const entry of entries) {
    const { vertices: n, size, min } = entry;
    const deltas = new Int16Array(data, at, entry.indices);
    const packed = new Uint16Array(data, at + entry.indices * 2, n * 3);
    const normals = new Int8Array(data, at + entry.indices * 2 + n * 6, n * 3);
    const occlusion = new Uint8Array(data, at + entry.indices * 2 + n * 9, n);
    at += entry.indices * 2 + n * 10;
    at += (4 - (at % 4)) % 4;

    const index = new Uint16Array(entry.indices);
    for (let i = 0, value = 0; i < index.length; i++) index[i] = value += deltas[i];
    const position = new Float32Array(n * 3);
    const normal = new Int8Array(n * 4);
    const color = new Uint8Array(n * 4);
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = position[i * 3] = min[0] + packed[i] / 8191 * size;
      const y = position[i * 3 + 1] = min[1] + packed[n + i] / 8191 * size;
      const z = position[i * 3 + 2] = min[2] + packed[2 * n + i] / 8191 * size;
      const nx = normal[i * 4] = normals[i];
      const ny = normal[i * 4 + 1] = normals[n + i];
      const nz = normal[i * 4 + 2] = normals[2 * n + i];
      color[i * 4] = color[i * 4 + 1] = color[i * 4 + 2] = occlusion[i];
      color[i * 4 + 3] = 255;
      // Box projection: the tile map runs across whichever plane the surface faces.
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      uv[i * 2] = (ay >= ax || az >= ax ? x : z) * 2;
      uv[i * 2 + 1] = (ay >= ax && ay >= az ? z : y) * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 4, true));
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 4, true));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    entry.groups.forEach((group, i) => geometry.addGroup(group.start, group.count, i));
    models[entry.name as ModelName] = { geometry, groups: entry.groups };
  }
  return models;
}

/** The material list for a model, in the order its geometry groups expect. */
export function materialsFor(model: Model, palette: Record<string, THREE.Material>) {
  return model.groups.map((group) => palette[group.material]);
}
