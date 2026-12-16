import { describe, expect, it } from "vite-plus/test";
import {
  MAX_CLIENT_MESSAGE_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_PICTURE_LENGTH,
  PLAYER_COLORS,
  cleanLabel,
  isPlayerColor,
  isValidPicture,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  cleanName,
  cleanChatText,
  MAX_CHAT_LENGTH,
  makeRoomCode,
  normalizeRoomCode,
  parseClientMessage,
} from "../src/index";

describe("room codes", () => {
  it("are six characters from the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const code = makeRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch);
    }
  });

  it("skip bytes that would bias the alphabet", () => {
    // 255 is above the largest multiple of 31 below 256, so it must be skipped.
    let call = 0;
    const code = makeRoomCode((n) => {
      call++;
      return new Uint8Array(n).fill(call === 1 ? 255 : 0);
    });
    expect(code).toBe(ROOM_CODE_ALPHABET[0]!.repeat(ROOM_CODE_LENGTH));
  });

  it("normalize typed input", () => {
    expect(normalizeRoomCode(" abc-def ")).toBe("ABCDEF");
    expect(normalizeRoomCode("ABC12")).toBeNull();
    expect(normalizeRoomCode("ABCDE0")).toBeNull(); // zero is not in the alphabet
    expect(normalizeRoomCode("ABCDEFG")).toBeNull();
  });
});

describe("parseClientMessage", () => {
  it("reads a join", () => {
    expect(parseClientMessage('{"type":"join","token":"abc","name":"  Kit  "}')).toEqual({
      type: "join",
      token: "abc",
      name: "Kit",
    });
    expect(parseClientMessage('{"type":"join","spectate":true}')).toEqual({ type: "join", spectate: true });
  });

  it("reads undo requests and answers", () => {
    expect(parseClientMessage('{"type":"undo-request","moveNumber":4,"to":1}')).toEqual({
      type: "undo-request",
      moveNumber: 4,
      to: 1,
    });
    expect(parseClientMessage('{"type":"undo-reply","accept":false,"moveNumber":4}')).toEqual({
      type: "undo-reply",
      accept: false,
      moveNumber: 4,
    });
    for (const raw of [
      '{"type":"undo-request"}',
      '{"type":"undo-request","moveNumber":4}',
      '{"type":"undo-request","moveNumber":4,"to":4}',
      '{"type":"undo-request","moveNumber":4,"to":-1}',
      '{"type":"undo-reply","moveNumber":4}',
      '{"type":"undo-reply","accept":"yes","moveNumber":4}',
    ]) {
      expect(parseClientMessage(raw), raw).toBeNull();
    }
  });

  it("reads an action and leaves the action itself to the rules", () => {
    expect(parseClientMessage('{"type":"action","action":{"anything":1},"moveNumber":3}')).toEqual({
      type: "action",
      action: { anything: 1 },
      moveNumber: 3,
    });
  });

  it("refuses malformed messages", () => {
    for (const raw of [
      "not json",
      "[]",
      "null",
      '{"type":"dance"}',
      '{"type":"join","token":5}',
      '{"type":"join","name":{}}',
      '{"type":"action","moveNumber":1}',
      '{"type":"action","action":{},"moveNumber":-1}',
      '{"type":"action","action":{},"moveNumber":1.5}',
      '{"type":"action","action":{},"moveNumber":"1"}',
    ]) {
      expect(parseClientMessage(raw), raw).toBeNull();
    }
  });

  it("refuses messages over the size limit", () => {
    const big = JSON.stringify({ type: "join", name: "x".repeat(MAX_CLIENT_MESSAGE_LENGTH) });
    expect(parseClientMessage(big)).toBeNull();
  });
});

describe("cleanName", () => {
  it("trims, strips control characters and caps length", () => {
    expect(cleanName("  a\u0000b\nc  ")).toBe("abc");
    expect(cleanName("x".repeat(100))).toHaveLength(24);
  });
});

describe("pictures", () => {
  it("accepts small PNG, JPEG and WebP data URLs only", () => {
    expect(isValidPicture("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isValidPicture("data:image/jpeg;base64,/9j/4AAQ")).toBe(true);
    expect(isValidPicture("data:image/webp;base64,UklGRg==")).toBe(true);
    expect(isValidPicture("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isValidPicture("data:image/png;base64,<script>")).toBe(false);
    expect(isValidPicture("https://example.com/me.png")).toBe(false);
    expect(isValidPicture(`data:image/png;base64,${"A".repeat(MAX_PICTURE_LENGTH)}`)).toBe(false);
  });

  it("lets a join carry a picture and refuses a bad one", () => {
    const picture = "data:image/png;base64,iVBORw0KGgo=";
    expect(parseClientMessage(JSON.stringify({ type: "join", picture }))).toEqual({ type: "join", picture });
    expect(parseClientMessage(JSON.stringify({ type: "join", picture: "nope" }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "join", picture: 5 }))).toBeNull();
  });
});

describe("player colors", () => {
  it("keeps a known color on a join and drops anything else", () => {
    expect(parseClientMessage('{"type":"join","color":"teal"}')).toEqual({ type: "join", color: "teal" });
    expect(parseClientMessage('{"type":"join","color":"plaid"}')).toEqual({ type: "join" });
    expect(parseClientMessage('{"type":"join","color":5}')).toEqual({ type: "join" });
  });

  it("knows the eight colors", () => {
    expect(PLAYER_COLORS).toEqual(["red", "blue", "green", "gold", "purple", "teal", "pink", "black"]);
    expect(isPlayerColor("black")).toBe(true);
    expect(isPlayerColor("Black")).toBe(false);
  });
});

describe("cleanLabel", () => {
  it("trims and caps a room label, and drops an empty or missing one", () => {
    expect(cleanLabel("  Hex board ")).toBe("Hex board");
    expect(cleanLabel("x".repeat(200))).toHaveLength(MAX_LABEL_LENGTH);
    expect(cleanLabel("   ")).toBeNull();
    expect(cleanLabel(undefined)).toBeNull();
    expect(cleanLabel(42)).toBeNull();
  });
});

describe("chat", () => {
  it("reads typed text and ready-made phrases", () => {
    expect(parseClientMessage(JSON.stringify({ type: "chat", text: "  hi\nthere  " }))).toEqual({
      type: "chat",
      text: "hi there",
    });
    expect(parseClientMessage(JSON.stringify({ type: "chat", phrase: "good-game" }))).toEqual({
      type: "chat",
      phrase: "good-game",
    });
  });

  it("refuses empty text, unknown phrases and both at once", () => {
    expect(parseClientMessage(JSON.stringify({ type: "chat", text: " \u0007 " }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "chat", phrase: "shout" }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "chat", text: "hi", phrase: "hello" }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "chat", text: 5 }))).toBeNull();
  });

  it("caps the length without cutting an emoji in half", () => {
    expect(cleanChatText("a".repeat(500))).toHaveLength(MAX_CHAT_LENGTH);
    const emoji = "\u{1F43E}";
    const capped = cleanChatText(emoji.repeat(MAX_CHAT_LENGTH + 5));
    expect(Array.from(capped)).toHaveLength(MAX_CHAT_LENGTH);
    expect(capped.endsWith(emoji)).toBe(true);
  });
});
