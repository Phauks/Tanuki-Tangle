/**
 * English, the complete language and the fallback for every other one.
 * Another language copies this folder (say `ja/`), translates the strings,
 * and adds one line to LANGUAGES in ../index.svelte.ts.
 */
import assist from "./assist";
import changelog from "./changelog";
import data from "./data";
import game from "./game";
import guide from "./guide";
import history from "./history";
import install from "./install";
import makers from "./makers";
import menu from "./menu";
import myGames from "./my-games";
import online from "./online";
import opponent from "./opponent";
import review from "./review";
import scene from "./scene";
import setup from "./setup";
import share from "./share";
import undo from "./undo";

export default {
  ...setup,
  ...assist,
  ...changelog,
  ...data,
  ...game,
  ...guide,
  ...makers,
  ...menu,
  ...myGames,
  ...history,
  ...install,
  ...online,
  ...opponent,
  ...review,
  ...scene,
  ...share,
  ...undo,
};
