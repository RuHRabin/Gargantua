import * as THREE from "three";
import { bloomDownFragment, bloomUpFragment, diskBakeFragment, quadVertex } from "./blackHoleShader";

/** Draws full-screen shader passes: the baked disk once, the lens glow every frame. */
export class PostFx {
  /** Half-float targets keep the disk's real brightness range; the rare GPU without them falls back to 8 bits. */
  readonly type: THREE.TextureDataType;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private levels: THREE.WebGLRenderTarget[] = [];
  readonly down: THREE.ShaderMaterial;
  readonly up: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer) {
    const ext = renderer.extensions;
    this.type = ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float") ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const pass = (fragmentShader: string, extra: Record<string, THREE.IUniform>, additive = false) => new THREE.ShaderMaterial({
      vertexShader: quadVertex, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
      blending: additive ? THREE.CustomBlending : THREE.NoBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uTex: { value: null }, uTexel: { value: new THREE.Vector2() }, ...extra },
    });
    this.down = pass(bloomDownFragment, { uFirst: { value: 0 } });
    this.up = pass(bloomUpFragment, { uGain: { value: 1 } }, true);
    for (let i = 0; i < 5; i++) {
      this.levels.push(new THREE.WebGLRenderTarget(2, 2, {
        type: this.type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      }));
    }
  }

  get glow() { return this.levels[0].texture; }

  /** What the glow pass needs compiled before the first frame. */
  async compile() {
    for (const material of [this.down, this.up]) {
      this.quad.material = material;
      await this.renderer.compileAsync(this.scene, this.camera);
    }
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  setSize(width: number, height: number) {
    this.levels.forEach((level, i) => {
      const k = 4 << i;
      level.setSize(Math.max(2, Math.round(width / k)), Math.max(2, Math.round(height / k)));
    });
  }

  renderGlow(source: THREE.WebGLRenderTarget) {
    let from = source;
    this.levels.forEach((level, i) => {
      this.down.uniforms.uTex.value = from.texture;
      // The first step shrinks by four, so its taps reach twice as far.
      this.down.uniforms.uTexel.value.set(1 / from.width, 1 / from.height).multiplyScalar(i === 0 ? 1.5 : 1);
      this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.draw(this.down, level);
      from = level;
    });
    for (let i = this.levels.length - 1; i > 0; i--) {
      this.up.uniforms.uTex.value = this.levels[i].texture;
      this.up.uniforms.uTexel.value.set(1 / this.levels[i].width, 1 / this.levels[i].height);
      this.up.uniforms.uGain.value = 0.8;
      this.draw(this.up, this.levels[i - 1]);
    }
    this.renderer.setRenderTarget(null);
  }

  /** Paint the disk's turbulence on the GPU. It takes one frame and needs no download. */
  bakeDisk() {
    const target = new THREE.WebGLRenderTarget(1024, 512, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
    });
    const material = new THREE.ShaderMaterial({ vertexShader: quadVertex, fragmentShader: diskBakeFragment, depthTest: false, depthWrite: false, toneMapped: false });
    this.draw(material, target);
    this.renderer.setRenderTarget(null);
    material.dispose();
    return target;
  }

  dispose() {
    this.levels.forEach((level) => level.dispose());
    this.down.dispose();
    this.up.dispose();
    this.quad.geometry.dispose();
  }
}
