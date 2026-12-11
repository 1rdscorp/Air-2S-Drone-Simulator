import { type Camera, type Scene, Vector4, type WebGLRenderer } from 'three';
import { METER_PX, meterPixels } from '../sky/exposure';

/**
 * Measures how bright the picture is: draws the view small into a corner of the canvas
 * and reads those pixels back. The real picture is drawn over it afterwards. It is drawn
 * into the canvas, not into a picture of its own, so that the renderer needs no second
 * set of shader programs.
 */
export class ExposureMeter {
  private readonly pixels = new Uint8Array(METER_PX.width * METER_PX.height * 4);
  private readonly whole = new Vector4();

  /** The mean brightness of the view at the renderer's present exposure, 0 to 1. */
  measure(renderer: WebGLRenderer, scene: Scene, camera: Camera): number {
    const { width, height } = METER_PX;
    const ratio = renderer.getPixelRatio();
    renderer.getViewport(this.whole);
    // The renderer counts in the page's pixels; the meter wants pixels of the canvas.
    renderer.setViewport(0, 0, width / ratio, height / ratio);
    renderer.setScissor(0, 0, width / ratio, height / ratio);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, this.pixels);
    renderer.setScissorTest(false);
    renderer.setViewport(this.whole);
    return meterPixels(this.pixels);
  }
}
