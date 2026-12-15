import type { MusicMood, SoundCue } from "./cues";

/**
 * Recorded sound files, served from apps/web/public/audio/. None exist yet:
 * every cue without a file falls back to a small sound made in code, so the
 * game is never silent. To add a real sound, drop the file in public/audio and
 * list it here; several files for one cue are picked at random for variety.
 */
export const SOUND_FILES: Partial<Record<SoundCue, string[]>> = {
  // "step-grass": ["/audio/step-grass-1.ogg", "/audio/step-grass-2.ogg"],
};

/** Music loops per mood, crossfaded when the mood changes. */
export const MUSIC_FILES: Partial<Record<MusicMood, string>> = {
  // calm: "/audio/music-calm.ogg",
};
