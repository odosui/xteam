// LOOKING FOR WORK
//
// Anything that might have made a task startable — one was assigned, one
// was sent back, a run ended, a teammate came up — says so here, and the
// hub looks. What looking means is start.ts's business; this file only
// carries the word, so that whoever says it need not know.

let look: () => void = () => {}

/** Say what happens when the hub is woken. */
export function whenWoken(work: () => void) {
  look = work
}

let waking: NodeJS.Timeout | null = null

/** Look for work to start, now. */
export function wake() {
  waking ??= setTimeout(() => {
    waking = null
    look()
  }, 50)
}
