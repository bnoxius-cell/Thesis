import { describe, expect, it } from "vitest";
import { findHashToken, removeHashToken } from "../../client/src/features/people/chat/attach/hashToken.js";

const atEnd = (text) => findHashToken(text, text.length);

describe("findHashToken", () => {
  it("finds a # at the start or after a space", () => {
    expect(atEnd("#rev")).toEqual({ start: 0, end: 4, query: "rev" });
    expect(atEnd("see #rev")).toEqual({ start: 4, end: 8, query: "rev" });
    expect(atEnd("line\n#")).toEqual({ start: 5, end: 6, query: "" });
  });

  it("takes the whole word when the caret is inside it", () => {
    expect(findHashToken("#review now", 3)).toEqual({ start: 0, end: 7, query: "review" });
  });

  it("ignores a # inside a word, a finished token and a caret before the #", () => {
    expect(atEnd("I use C#")).toBeNull();
    expect(atEnd("ab#cd")).toBeNull();
    expect(atEnd("##")).toBeNull();
    expect(atEnd("#rev ")).toBeNull();
    expect(findHashToken("#rev", 0)).toBeNull();
  });
});

describe("removeHashToken", () => {
  const remove = (text, caret = text.length) => removeHashToken(text, findHashToken(text, caret));

  it("drops the token and leaves the caret where it was", () => {
    expect(remove("#rev")).toEqual({ text: "", caret: 0 });
    expect(remove("see #rev")).toEqual({ text: "see ", caret: 4 });
  });

  it("does not leave two spaces behind", () => {
    expect(remove("see #rev today", 8)).toEqual({ text: "see today", caret: 4 });
    expect(remove("#rev today", 4)).toEqual({ text: "today", caret: 0 });
  });
});
