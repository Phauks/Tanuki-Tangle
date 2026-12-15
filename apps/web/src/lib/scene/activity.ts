/**
 * Counts scene animations still playing, so other parts of the game can wait
 * for the board to go quiet: the computer opponent waits for your move to
 * finish hopping before it answers.
 */
let playing = 0;
const waiters: Array<() => void> = [];

/** Marks an animation as started. Call the returned function once it has finished. */
export function animationStarted(): () => void {
  playing++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    playing = Math.max(0, playing - 1);
    if (playing === 0) for (const wake of waiters.splice(0)) wake();
  };
}

/**
 * Resolves once no scene animation is playing. Waits one frame first, so an
 * animation the page is about to start is counted, and never longer than
 * `limitMs`, so a scene that stops drawing can't hold the game up.
 */
export function sceneQuiet(limitMs = 8000): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, limitMs);
    const finish = () => {
      clearTimeout(timer);
      resolve();
    };
    const check = () => (playing === 0 ? finish() : waiters.push(finish));
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(check);
    else check();
  });
}
