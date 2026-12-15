import { loadSoundSettings } from "../storage";
import { SoundDirector } from "./director";

/** The one sound director the whole app shares. */
export const sound = new SoundDirector(loadSoundSettings());
export { cuesForEvents, moodFor } from "./cues";
export type { MusicMood, SoundCue } from "./cues";
