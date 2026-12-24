export function createTimer({ duration = 30, onTick, onEnd }) {
  let remaining = duration;
  let handle = null;
  let running = false;

  function tick() {
    if (!running) return;
    remaining -= 1;
    onTick?.(remaining);
    if (remaining <= 0) {
      stop();
      onEnd?.();
    }
  }

  function start() {
    if (running) return;
    running = true;
    onTick?.(remaining);
    handle = setInterval(tick, 1000);
  }

  function stop() {
    running = false;
    if (handle) clearInterval(handle);
    handle = null;
  }

  function reset(newDuration = duration) {
    stop();
    duration = newDuration;
    remaining = newDuration;
    onTick?.(remaining);
  }

  return {
    start,
    stop,
    reset,
    getRemaining: () => remaining,
    isRunning: () => running,
  };
}
