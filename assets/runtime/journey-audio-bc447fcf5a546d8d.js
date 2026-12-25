// The online journey starts each phone/tablet scene in silence. No changes to
// desktop preferences, the archive's independent works or unattended playback.
(() => {
  "use strict";
  const ua = navigator.userAgent || "";
  const touch = navigator.maxTouchPoints > 0;
  const manual = !window.TIVenue?.role && (
    navigator.userAgentData?.mobile === true ||
    /Android|iPhone|iPod|iPad|Mobile|Tablet|Silk\//i.test(ua) ||
    (navigator.maxTouchPoints > 1 && /Macintosh|MacIntel/.test(ua + " " + navigator.platform)) ||
    (touch && window.matchMedia?.("(pointer: coarse)").matches)
  );

  // A new play request invalidates the previous fade, including rapid off/on taps.
  function createGate() {
    if (!manual) return null;
    let timer;
    function cancel() {
      clearTimeout(timer);
      timer = undefined;
    }
    function mute(context, delay = 300) {
      cancel();
      if (!context || context.state === "closed") return;
      timer = setTimeout(() => {
        timer = undefined;
        if (context.state !== "closed") context.suspend().catch(() => {});
      }, delay);
    }
    return { cancel, mute };
  }

  // A native button click also covers keyboard and assistive activation.
  // No pointer/keyboard handlers on the scene itself and no storage reads.
  function bindButton(audio, button) {
    let starting = null;
    button.addEventListener("click", () => {
      if (audio.enabled && (starting || audio.snapshot().context === "running")) {
        starting = null;
        audio.mute();
        return;
      }
      const task = Promise.resolve(audio.enable());
      starting = task;
      const done = () => {
        if (starting === task) starting = null;
      };
      task.then(done, done);
    });
  }

  window.TIJourneyAudio = Object.freeze({ manual: Boolean(manual), createGate, bindButton });
})();
