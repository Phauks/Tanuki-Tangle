/**
 * What the screen around the game needs to know about the game in progress.
 * The table registers a concede action while the player may resign, so the
 * settings menu can offer it.
 */
export const session = $state<{ concede: (() => void) | null }>({ concede: null });
