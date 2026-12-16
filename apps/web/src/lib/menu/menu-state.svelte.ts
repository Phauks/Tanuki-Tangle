/**
 * Where the main menu is, kept outside the menu component so it survives a
 * trip to a design page or a replay: coming back lands on the same submenu
 * and the same right-hand panel.
 */
export type MenuPage = "main" | "new" | "local" | "cpu" | "online" | "join" | "design";
/** What the right side of the menu shows: the next game's settings, or one of these. */
export type MenuSide = "game" | "games" | "rules" | "history" | "changelog" | "settings";

export const menuState = $state<{ stack: MenuPage[]; side: MenuSide }>({ stack: ["main"], side: "game" });
