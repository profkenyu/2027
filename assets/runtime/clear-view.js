/*
 * 보이는 곳만 그리기 · 휴대폰과 태블릿 (LOW)
 *
 * 화면 위아래의 검은 띠는 불투명해서 그 뒤에 그린 그림은 관객에게 닿지 않습니다. LOW에서는 띠 뒤를 그리지
 * 않고, 아낀 GPU 시간을 보이는 그림을 다듬는 데 씁니다.
 *
 *   planet-engine.js   행성 1~3. createArea, clearWhole. 띠 뒤의 픽셀을 그림에 돌려주고 선명하게 합니다.
 *   planet-04.html     행성 4. create. 기체 윤곽의 계단을 다듬습니다.
 *
 * 띠의 높이는 실제 요소에서 재므로 가로 화면, 주소창, 바닥글 줄바꿈에도 맞습니다. 띠가 없으면 원래대로 그립니다.
 * 기록 사진은 띠 뒤까지 담으므로, 사진을 남기는 순간에는 화면 전체를 한 번 다시 그립니다 (canvas.wholeFrame).
 */
(() => {
  "use strict";

  const BARS = ".bar.t,.bar.b,.matte.top,.matte.bottom,.frame.top,.frame.bottom",
    TUCK = 6, // CSS px drawn under each bar: the opening shakes the picture, smoothing reads neighbours
    MOST = 1.35; // the picture never gets more than this many times its usual density

  /*
   * The part of the canvas between the opaque bars. Sizes are read only after a bar or the canvas
   * has changed, never during a camera move.
   */
  function createArea(canvas) {
    const area = { top: 0, bottom: 0, width: 0, height: 0, gain: 1 };
    let stale = true,
      watching = false,
      size = "";
    const watcher =
      typeof ResizeObserver === "function" ? new ResizeObserver(() => (stale = true)) : null;

    // Returns true when the density of the picture has to change.
    area.measure = () => {
      if (!watcher || (!stale && size === canvas.style.width + canvas.style.height)) return false;
      const bars = document.querySelectorAll(BARS);
      if (!watching) {
        watching = true;
        for (const element of [canvas, ...bars]) watcher.observe(element);
      }
      stale = false;
      size = canvas.style.width + canvas.style.height; // a turned phone, one frame before the observer
      const width = canvas.clientWidth,
        height = canvas.clientHeight,
        start = canvas.offsetTop;
      if (!width || !height) return false;
      let top = 0,
        bottom = 0;
      for (const bar of bars) {
        const r = bar.getBoundingClientRect();
        if (r.height < 1 || r.width < width) continue;
        const from = r.top - start,
          to = r.bottom - start;
        if (from <= 1) top = Math.max(top, to);
        else if (to >= height - 1) bottom = Math.max(bottom, height - from);
      }
      top = Math.max(0, Math.floor(top) - TUCK);
      bottom = Math.max(0, Math.floor(bottom) - TUCK);
      const seen = height - top - bottom;
      const gain = seen > 0 ? Math.min(MOST, Math.sqrt(height / seen)) : 1;
      const changed = Math.abs(gain - area.gain) > 0.004;
      Object.assign(area, { top, bottom, width, height, gain });
      return changed;
    };
    return area;
  }

  /*
   * A phone GPU clears a whole picture for free, but has to fetch and repaint it to clear a part.
   * So the clear goes over the whole picture and only the drawing stops at the bars.
   */
  function clearWhole(target, scissor, cropped = () => target.getScissorTest()) {
    const clear = target.clear;
    target.clear = (...buffers) => {
      const crop = cropped();
      if (crop) scissor(false);
      clear.apply(target, buffers);
      if (crop) scissor(true);
    };
  }

  // finish: (renderer) => last pass over the finished picture.
  function create({ renderer, finish }) {
    const canvas = renderer.domElement,
      area = createArea(canvas);
    let last = null;
    clearWhole(renderer, (on) => renderer.setScissorTest(on));
    const paint = (whole) => {
      const { top, bottom, width, height } = area,
        crop = !whole && top + bottom > 0;
      if (crop) renderer.setScissor(0, bottom, width, height - top - bottom);
      renderer.setScissorTest(crop);
      renderer.render(...last);
      finish(renderer);
      renderer.setScissorTest(false);
    };
    canvas.wholeFrame = () => last && paint(true);
    return {
      draw(scene, camera) {
        area.measure();
        last = [scene, camera];
        paint(false);
      },
    };
  }

  globalThis.BTKClearView = { createArea, clearWhole, create };
})();
