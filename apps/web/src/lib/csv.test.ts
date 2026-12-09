import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("joins rows with CRLF and cells with commas", () => {
    expect(toCsv([["a", 1], ["b", 2]])).toBe("a,1\r\nb,2");
  });

  it("quotes cells that contain commas, quotes or newlines", () => {
    expect(toCsv([['Jl. Kemang, No. 1', 'say "hi"', "a\nb"]])).toBe('"Jl. Kemang, No. 1","say ""hi""","a\nb"');
  });

  it("writes empty cells for null and undefined", () => {
    expect(toCsv([[null, undefined, "x"]])).toBe(",,x");
  });

  it("defuses text that spreadsheets would run as a formula, but not numbers", () => {
    expect(toCsv([["=SUM(A1)", "+62812", "-5", -5]])).toBe("'=SUM(A1),'+62812,'-5,-5");
  });
});
