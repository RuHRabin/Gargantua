import * as THREE from "three";

/**
 * Light paths around a Schwarzschild black hole (rs = 1), solved once per frame instead of once per pixel.
 *
 * Every ray leaving the camera obeys u'' = 1.5 u² − u, where u = 1/r and the derivative is taken along the
 * angle φ swept around the hole. All pixels share the camera's distance, so the only thing that separates one
 * ray from another is the angle δ it makes with the direction to the hole: a single family of curves. This
 * table holds u(δ, φ) for that family, and the shader finds where a ray meets the disk with one lookup per
 * crossing. That replaces 110 to 280 integration steps in every pixel, and it is more accurate too.
 */
const ROWS = 256;
const COLS = 160;
/** Enough to follow a ray one and a half times around: the direct image, the arch, and the photon ring. */
export const PHI_MAX = Math.PI * 3;
/** Rays with a smaller impact parameter than this are captured. */
const CRITICAL_IMPACT = 1.5 * Math.sqrt(3);
const FLOOR = -0.25;
const CEIL = 1.25;

export class GeodesicTable {
  /**
   * Per ray: u along the path, and how much further round it goes than a straight line would before escaping.
   * Storing only that extra bend keeps it small, so half floats still place distant stars to a fraction of a pixel.
   */
  readonly u = new Float32Array(ROWS * COLS);
  readonly bend = new Float32Array(ROWS);
  readonly texture: THREE.DataTexture;
  criticalAngle = 0;
  private half = new Uint16Array(ROWS * COLS * 2);
  private solvedFor = -1;

  constructor() {
    this.texture = new THREE.DataTexture(this.half, COLS, ROWS, THREE.RGFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }

  /** Re-solve for a camera at radius r. Returns immediately if the camera has not moved in or out. */
  solve(r: number) {
    const u0 = Math.min(0.97, 1 / r);
    if (Math.abs(u0 - this.solvedFor) < u0 * 2e-5) return;
    this.solvedFor = u0;
    const redshift = Math.sqrt(1 - u0);
    const grazing = Math.asin(Math.min(1, CRITICAL_IMPACT * u0 * redshift));
    const critical = u0 < 2 / 3 ? grazing : Math.PI - grazing;
    this.criticalAngle = critical;

    const h = PHI_MAX / (COLS - 1);
    const toHalf = THREE.DataUtils.toHalfFloat;
    const floorHalf = toHalf(FLOOR);
    const ceilHalf = toHalf(CEIL);
    for (let row = 0; row < ROWS; row++) {
      // Rows crowd quadratically towards the critical angle, where neighbouring rays part company.
      const x = (2 * row + 1) / ROWS - 1;
      const delta = critical + (x < 0 ? -x * x * critical : x * x * (Math.PI - critical));
      let u = u0;
      let v = u0 * redshift * Math.cos(delta) / Math.max(1e-4, Math.sin(delta));
      let sweep = -1;
      const start = row * COLS;
      let col = 0;
      for (; col < COLS; col++) {
        this.u[start + col] = u;
        this.half[(start + col) * 2] = toHalf(u);
        if (sweep < 0 && u + v * h < 0.01) {
          // Close to escape the path is all but straight, so step to u = 0 with a short Taylor series.
          const a = 1.5 * u * u - u;
          let s = v < 0 ? -u / v : h;
          for (let i = 0; i < 3; i++) s -= (u + v * s + 0.5 * a * s * s) / (v + a * s);
          if (s >= 0 && s <= h * 1.5) sweep = col * h + s;
        }
        // Fourth-order Runge-Kutta.
        const a1 = 1.5 * u * u - u;
        const u2 = u + 0.5 * h * v, v2 = v + 0.5 * h * a1, a2 = 1.5 * u2 * u2 - u2;
        const u3 = u + 0.5 * h * v2, v3 = v + 0.5 * h * a2, a3 = 1.5 * u3 * u3 - u3;
        const u4 = u + h * v3, v4 = v + h * a3, a4 = 1.5 * u4 * u4 - u4;
        u += (h / 6) * (v + 2 * v2 + 2 * v3 + v4);
        v += (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
        if (u < FLOOR || u > CEIL) { col++; break; }
      }
      const rest = u > 0.5 ? CEIL : FLOOR;
      const restHalf = u > 0.5 ? ceilHalf : floorHalf;
      for (; col < COLS; col++) {
        this.u[start + col] = rest;
        this.half[(start + col) * 2] = restHalf;
      }
      this.bend[row] = (sweep < 0 ? PHI_MAX : sweep) - (Math.PI - delta);
      const bendHalf = toHalf(this.bend[row]);
      for (let c = 0; c < COLS; c++) this.half[(start + c) * 2 + 1] = bendHalf;
    }
    this.texture.needsUpdate = true;
  }

  dispose() { this.texture.dispose(); }
}

export const TABLE_SIZE = { rows: ROWS, cols: COLS };
