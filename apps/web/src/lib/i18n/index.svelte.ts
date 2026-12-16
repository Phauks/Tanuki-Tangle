/**
 * All words the player sees come from here, so another language is one more
 * folder beside `en`. English is complete and is the fallback: a language may
 * leave out any message and English fills the gap.
 *
 *   t("setup.start")                      -> "Start game"
 *   t("history.moves", { count: 3 })      -> "3 moves"
 *
 * A message is a string with {placeholders}, or a set of plural forms keyed by
 * Intl.PluralRules categories ("one", "other", ...) chosen by the `count` value.
 * Game data (card and set names) is translated under `cards.<card id>` (such as `cards.base/tiger`) and
 * `cardSets.<id>`; when a language has no entry, the name from the data is used.
 */
import en from "./en";

export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Message = string | Plural;
export interface MessageTree {
  [key: string]: Message | MessageTree;
}

type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends string ? string : T[K] extends Plural ? Plural : DeepPartial<T[K]>;
};

/** Dotted paths to every message in the English tree, for type-checked keys. */
type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string | Plural ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

export type MessageKey = Paths<typeof en>;
export type Messages = DeepPartial<typeof en>;

export interface Language {
  code: string;
  /** The language's own name for itself. */
  name: string;
  load: () => Promise<Messages>;
}

/** Add a language here: its code, its own name, and a loader for its folder. */
export const LANGUAGES: Language[] = [{ code: "en", name: "English", load: async () => en }];

const STORAGE_KEY = "game:language:v1";

const current = $state<{ code: string; messages: Messages }>({ code: "en", messages: en });

export function languageCode(): string {
  return current.code;
}

export async function setLanguage(code: string): Promise<void> {
  const language = LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
  if (!language) return;
  current.messages = await language.load();
  current.code = language.code;
  document.documentElement.lang = language.code;
  try {
    localStorage.setItem(STORAGE_KEY, language.code);
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
}

/** Picks the saved language, else the browser's, else English. */
export function initLanguage(): Promise<void> {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  const wanted =
    saved ??
    navigator.languages.map((l) => l.split("-")[0]).find((c) => LANGUAGES.some((l) => l.code === c)) ??
    "en";
  return setLanguage(wanted as string);
}

function lookup(tree: unknown, key: string): Message | undefined {
  let node = tree;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node === "string") return node;
  if (node && typeof node === "object" && typeof (node as Plural).other === "string") return node as Plural;
  return undefined;
}

function format(message: Message, params: Record<string, string | number>, code: string): string {
  let text: string;
  if (typeof message === "string") text = message;
  else {
    const count = Number(params.count ?? 0);
    const rule = new Intl.PluralRules(code).select(count);
    text = message[rule] ?? message.other;
  }
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === undefined) return match;
    return typeof value === "number" ? new Intl.NumberFormat(code).format(value) : value;
  });
}

/** The message for a key in the current language, with English as the fallback. */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  const message = lookup(current.messages, key) ?? lookup(en, key);
  return message === undefined ? key : format(message, params, current.code);
}

/** For keys built at run time, such as `rules.${id}.name`. */
export function tDynamic(
  key: string,
  params: Record<string, string | number> = {},
  fallback?: string,
): string {
  const message = lookup(current.messages, key) ?? lookup(en, key);
  if (message === undefined) return fallback ?? key;
  return format(message, params, current.code);
}

/** A card's name in the current language, or its printed name. */
export function cardName(card: { id: string; name: string } | undefined): string {
  if (!card) return t("game.aCard");
  return tDynamic(`cards.${card.id}`, {}, card.name);
}

/** A calendar day ("2026-12-15") in the current language, with no time. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(current.code, { dateStyle: "long" }).format(
    new Date(year ?? 0, (month ?? 1) - 1, date ?? 1),
  );
}

/** Dates and times in the current language. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(current.code, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso),
  );
}

/** A time of day in the current language, such as a chat line's. Takes milliseconds since 1970. */
export function formatTime(time: number): string {
  return new Intl.DateTimeFormat(current.code, { timeStyle: "short" }).format(new Date(time));
}

/** A clock time with seconds, for when moves were played. */
export function formatClock(time: number): string {
  return new Intl.DateTimeFormat(current.code, { timeStyle: "medium" }).format(new Date(time));
}
