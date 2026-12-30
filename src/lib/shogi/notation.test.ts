/**
 * Canonical compact kifu notation: display form, URL form, and parsing of
 * non-canonical spellings back to the exact legal move.
 */

import { describe, expect, it } from "vitest";
import { usiMove } from "./game";
import { generateMoves } from "./moves";
import { canonicalKifuToken, encodeQueryValue, selectMove, urlKifuToken } from "./notation";
import { parseSfen } from "./sfen";

function tokenFor(sfen: string, usi: string, turn?: "sente" | "gote"): string {
  const parsed = parseSfen(sfen).position;
  const position = turn ? { ...parsed, turn } : parsed;
  const legal = generateMoves(position);
  const move = legal.find((candidate) => usiMove(candidate) === usi);
  if (!move) throw new Error(`legal move not found: ${usi}`);
  return canonicalKifuToken(position, move, legal);
}

describe("canonical kifu notation", () => {
  it("uses piece+destination for unambiguous moves and * for drops", () => {
    expect(tokenFor("2k/3/K2 b SPsp", "002bS")).toBe("S*22");
    expect(tokenFor("2k/3/K2 b SPsp", "1a1b", "gote")).toBe("K-12");
    expect(tokenFor("2k/3/K2 b SPsp", "3c3b")).toBe("K-32");
    expect([urlKifuToken("S*22"), urlKifuToken("K-12"), urlKifuToken("K-32")]).toEqual([
      "S*22",
      "K12",
      "K32",
    ]);
    expect(encodeQueryValue("S*22 K12 K32")).toBe("S%2A22+K12+K32");
  });

  it("marks captures with x and promotion choices with + or =", () => {
    expect(tokenFor("2k/1p1/KR1 b -", "2c2b")).toBe("Rx22");
    // Pawn promotion on the far rank is forced.
    expect(tokenFor("2k/1P1/2K b -", "2b2a+")).toBe("P-21+");
    // Silver promotion is optional: both choices have distinct canonical tokens.
    expect(tokenFor("k2/1S1/2K b -", "2b1a+")).toBe("S-11+");
    expect(tokenFor("k2/1S1/2K b -", "2b1a")).toBe("S-11=");
    expect(urlKifuToken("S-11+")).toBe("S11+");
    expect(urlKifuToken("S-11=")).toBe("S11");
    expect(encodeQueryValue(urlKifuToken("S-11+"))).toBe("S11%2B");
  });

  it("writes out the origin only where two pieces could reach the same token", () => {
    const sfen = "k2/2R/KR1 b -";
    expect(tokenFor(sfen, "1b2b")).toBe("R12-22");
    expect(tokenFor(sfen, "2c2b")).toBe("R23-22");
    const position = parseSfen(sfen).position;
    expect(usiMove(selectMove(position, "R1222", generateMoves(position))!)).toBe("1b2b");
    expect(usiMove(selectMove(position, "R2322", generateMoves(position))!)).toBe("2c2b");
    // A redundant origin redirects to the origin-free canonical form.
    const initial = parseSfen("2k/3/K2 b SPsp").position;
    expect(usiMove(selectMove(initial, "K33-32", generateMoves(initial))!)).toBe("3c3b");
  });

  it("accepts USI, rank letters, hyphens, and explicit decline marks", () => {
    const initial = parseSfen("2k/3/K2 b SPsp").position;
    const legal = () => generateMoves(initial);
    expect(usiMove(selectMove(initial, "S*2b", legal())!)).toBe("002bS");
    expect(usiMove(selectMove(initial, "002bS", legal())!)).toBe("002bS");
    expect(usiMove(selectMove(initial, "S*23", legal())!)).toBe("002cS");

    const silver = parseSfen("k2/1S1/2K b -").position;
    const silverLegal = () => generateMoves(silver);
    expect(usiMove(selectMove(silver, "S-11=", silverLegal())!)).toBe("2b1a");
    expect(usiMove(selectMove(silver, "S11", silverLegal())!)).toBe("2b1a");
    expect(usiMove(selectMove(silver, "S11+", silverLegal())!)).toBe("2b1a+");
    expect(usiMove(selectMove(silver, "S11=", silverLegal())!)).toBe("2b1a");
  });
});
