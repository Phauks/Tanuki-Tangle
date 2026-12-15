import { describe, expect, it } from "vite-plus/test";
import {
  MAX_CLIENT_MESSAGE_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  cleanName,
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
