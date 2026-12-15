<script lang="ts">
  /**
   * A room code typed into six boxes, one letter each, like a game console's
   * code entry. Typing moves to the next box, Backspace to the one before, and
   * pasting a whole code (or a room link) fills every box.
   */
  import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "@game/protocol";
  import { t } from "../i18n/index.svelte";

  interface Props {
    /** The code so far, without separators. */
    value: string;
    /** Called when all six boxes are filled. */
    oncomplete?: (code: string) => void;
  }

  let { value = $bindable(), oncomplete }: Props = $props();

  let boxes = $state<HTMLInputElement[]>([]);
  const letters = $derived(Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => value[i] ?? ""));

  /** Keeps only characters a room code can have, as capitals (codes never use 0, O, 1, I or L). */
  function clean(text: string): string {
    return text
      .toUpperCase()
      .split("")
      .filter((c) => ROOM_CODE_ALPHABET.includes(c))
      .join("");
  }

  function setFrom(index: number, text: string) {
    const typed = clean(text.includes("/") ? (text.split("/").filter(Boolean).pop() ?? "") : text);
    if (!typed) return;
    const next = (value.slice(0, index) + typed).slice(0, ROOM_CODE_LENGTH);
    value = next;
    const focus = Math.min(next.length, ROOM_CODE_LENGTH - 1);
    boxes[focus]?.focus();
    if (next.length === ROOM_CODE_LENGTH) oncomplete?.(next);
  }

  function oninput(index: number, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const text = input.value;
    input.value = letters[index] ?? "";
    setFrom(index, text.slice(-ROOM_CODE_LENGTH));
  }

  function onkeydown(index: number, e: KeyboardEvent) {
    if (e.key === "Backspace") {
      e.preventDefault();
      const cut = letters[index] ? index : Math.max(0, index - 1);
      value = value.slice(0, cut);
      boxes[cut]?.focus();
    } else if (e.key === "ArrowLeft") boxes[Math.max(0, index - 1)]?.focus();
    else if (e.key === "ArrowRight") boxes[Math.min(value.length, ROOM_CODE_LENGTH - 1)]?.focus();
  }

  function onpaste(index: number, e: ClipboardEvent) {
    e.preventDefault();
    setFrom(index, e.clipboardData?.getData("text") ?? "");
  }
</script>

<div class="code" role="group" aria-label={t("online.join.code")}>
  {#each letters as letter, i (i)}
    <input
      bind:this={boxes[i]}
      class="box"
      value={letter}
      inputmode="text"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      aria-label={t("online.join.codeLetter", { n: i + 1, total: ROOM_CODE_LENGTH })}
      onfocus={(e) => (e.currentTarget as HTMLInputElement).select()}
      oninput={(e) => oninput(i, e)}
      onkeydown={(e) => onkeydown(i, e)}
      onpaste={(e) => onpaste(i, e)}
    />
  {/each}
</div>

<style>
  /* Six boxes that share the menu's width, never wider than it. */
  .code {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, calc(1.3 * var(--tap-size))));
    gap: var(--space-2);
  }
  .box {
    width: 100%;
    min-width: 0;
    height: calc(1.6 * var(--tap-size));
    padding: 0;
    border: var(--keyline) solid var(--ink);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-print);
    font-size: var(--text-title-small);
    font-weight: 700;
    text-align: center;
    text-transform: uppercase;
    caret-color: var(--accent);
  }
  .box:focus {
    outline: none;
    background: var(--highlight);
    border-color: var(--accent);
  }
</style>
