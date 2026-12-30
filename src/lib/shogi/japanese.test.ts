/**
 * Japanese kifu for the document title under lang=ja, following the
 * shogigod conventions (☗/☖ markers, 同, 成/不成/打, natural
 * disambiguation). The URL kifu stays in English compact notation.
 */

import { describe, expect, it } from "vitest";
import { Game, usiMove } from "./game";
import { japaneseNotation } from "./japanese";
import { generateMoves } from "./moves";
import { selectMove } from "./notation";
import { parseSfen } from "./sfen";

function moveFor(sfen: string, usi: string, turn?: "sente" | "gote") {
  const parsed = parseSfen(sfen).position;
  const position = turn ? { ...parsed, turn } : parsed;
  const legal = generateMoves(position);
  const move = legal.find((candidate) => usiMove(candidate) === usi);
  if (!move) throw new Error(`legal move not found: ${usi}`);
  return { position, legal, move };
}

describe("japanese kifu", () => {
  it("renders a replayed kifu with ☗/☖ markers", () => {
    const game = new Game();
    for (const token of ["S*22", "K-12", "K-32"]) {
      const move = selectMove(game.position, token, generateMoves(game.position));
      if (!move) throw new Error(`token not found: ${token}`);
      game.play(move);
    }
    expect(game.moveRecords()).toEqual(["S*22", "K-12", "K-32"]);
    expect(game.japaneseRecords()).toEqual(["☗2二銀", "☖1二玉", "☗3二玉"]);
  });

  it("uses 同 when a move lands on the previous destination", () => {
    const { position, legal, move } = moveFor("2k/1p1/KR1 b -", "2c2b");
    expect(japaneseNotation(position, move, legal, "sente", { file: 2, rank: 2 })).toBe(
      "☗同飛",
    );
    expect(japaneseNotation(position, move, legal, "sente", null)).toBe("☗2二飛");
  });

  it("marks 成, 不成, and 打 where required", () => {
    const promote = moveFor("k2/1S1/2K b -", "2b1a+");
    expect(
      japaneseNotation(promote.position, promote.move, promote.legal, "sente", null),
    ).toBe("☗1一銀成");
    const decline = moveFor("k2/1S1/2K b -", "2b1a");
    expect(
      japaneseNotation(decline.position, decline.move, decline.legal, "sente", null),
    ).toBe("☗1一銀不成");
    const drop = moveFor("k2/1S1/2K b S", "001aS");
    expect(japaneseNotation(drop.position, drop.move, drop.legal, "sente", null)).toBe(
      "☗1一銀打",
    );
  });

  it("disambiguates with natural movement suffixes", () => {
    const side = moveFor("k2/2R/KR1 b -", "1b2b");
    expect(japaneseNotation(side.position, side.move, side.legal, "sente", null)).toBe(
      "☗2二飛寄",
    );
    const forward = moveFor("k2/2R/KR1 b -", "2c2b");
    expect(
      japaneseNotation(forward.position, forward.move, forward.legal, "sente", null),
    ).toBe("☗2二飛上");
  });
});
