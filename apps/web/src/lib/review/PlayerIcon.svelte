<script lang="ts">
  /** The replay player's button pictures, drawn as simple filled shapes. */
  type Name = "first" | "previousKey" | "previous" | "play" | "pause" | "next" | "nextKey" | "last";
  let { name }: { name: Name } = $props();

  const PATHS: Record<Name, string> = {
    first: "M5 5h3v14H5z M19 5v14L9 12z",
    previousKey: "M12 5v14L3 12z M21 5v14l-9-7z",
    previous: "M17 5v14L7 12z",
    play: "M7 4.5v15L20 12z",
    pause: "M6 5h4.5v14H6z M13.5 5H18v14h-4.5z",
    next: "M7 5v14l10-7z",
    nextKey: "M3 5v14l9-7z M12 5v14l9-7z",
    last: "M16 5h3v14h-3z M5 5v14l10-7z",
  };
</script>

<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={PATHS[name]} /></svg>

<style>
  svg {
    width: 55%;
    height: 55%;
    fill: currentColor;
    display: block;
  }
</style>
