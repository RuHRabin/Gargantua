import * as THREE from "three";

/** Small radial sprite used for every glow in the game (shared, so it uploads once). */
export function makeGlowTexture(inner: string, outer: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, outer);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeDecalTexture(title: string, sub: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = "rgba(22,25,28,.92)";
  g.font = "700 44px Arial, sans-serif";
  g.textAlign = "center";
  g.fillText(title, 256, 53);
  g.fillStyle = "rgba(118,64,42,.9)";
  g.fillRect(70, 67, 372, 7);
  g.fillStyle = "rgba(28,31,34,.75)";
  g.font = "24px monospace";
  g.fillText(sub, 256, 108);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
