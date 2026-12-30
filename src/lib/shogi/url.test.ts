/**
 * Canonical URL query fixtures: ply-free SFEN, natural compact `kifu`,
 * redirect of every non-canonical spelling, and full undo restoration.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { Game } from "./game";
import { generateMoves } from "./moves";
import { initialPosition, isSanSanSetup } from "./position";
import { parseSfen, serializeSfen } from "./sfen";
import type { Position } from "./types";
import { gameFromQuery, pageTitle, stateToQuery } from "./url";

const hasKings = (position: Position): boolean => {
  const count = (color: "sente" | "gote") =>
    position.board
      .flat()
      .filter((piece) => piece && piece.type === "K" && piece.color === color).length;
  return count("sente") === 1 && count("gote") === 1;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Canonical query for the state restored from `search` (with leading `?`). */
function canonicalOf(search: string): string {
  const restored = gameFromQuery(search, hasKings);
  return stateToQuery(
    restored.baseSfen,
    restored.game.moveRecords(),
    restored.includeSfen,
    restored.lang,
    restored.includeLang,
  );
}

describe("canonical url query", () => {
  it("leaves the top page untouched (no query, no redirect)", () => {
    expect(canonicalOf("")).toBe("");
    const restored = gameFromQuery("", hasKings);
    expect(restored.game.position).toEqual(initialPosition());
    expect(restored.game.undo()).toBe(false);
  });

  it("takes the natural kifu notation as canonical, pinning sfen and lang", () => {
    const canonical =
      "kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=en";
    const restored = gameFromQuery(`?${canonical}`, hasKings);
    expect(restored.game.moveRecords()).toEqual(["S*22", "K-12", "K-32"]);
    expect(restored.game.moveCount).toBe(4);
    expect(canonicalOf(`?${canonical}`)).toBe(canonical);
    // Bare kifu (implicit default initial position) redirects to the
    // explicit sfen + lang form.
    expect(canonicalOf("?kifu=S%2A22+K12+K32")).toBe(canonical);
  });

  it("canonicalises ply-bearing SFEN by dropping the trailing ply and forcing lang", () => {
    const target = "sfen=2k%2F3%2FK2+b+SPsp&lang=en";
    expect(canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp+1")).toBe(target);
    expect(canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp+17")).toBe(target);
    expect(canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp")).toBe(target);
    expect(canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp&lang=ja")).toBe(
      "sfen=2k%2F3%2FK2+b+SPsp&lang=ja",
    );
  });

  it("redirects legacy kif, USI coordinates, rank letters, and %20 spaces", () => {
    const target = "kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=en";
    for (const search of [
      "?kif=S*22+K12+K32",
      "?moves=S*22+K12+K32",
      "?kifu=S*22%20K12%20K32",
      "?kifu=S*2b+K1a1b+K3c3b",
      "?kifu=S*2b+K1112+K3332",
      "?kifu=S*22+K11-12+K33-32",
      "?kifu=S*22,K12,K32",
    ]) {
      expect(canonicalOf(search), search).toBe(target);
    }
  });

  it("canonicalises non-canonical SFEN spellings and parameter order", () => {
    expect(canonicalOf("?sfen=2k%2F3%2FK2+b+PsSp")).toBe(
      "sfen=2k%2F3%2FK2+b+SPsp&lang=en",
    );
    expect(
      canonicalOf("?kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp"),
    ).toBe("kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=en");
    // kifu always precedes sfen, and sfen + lang are forced even when
    // the kifu starts from the default position.
    expect(
      canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp&kifu=S%2A22+K12+K32"),
    ).toBe("kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=en");
    expect(
      canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp&kifu=S%2A22+K12+K32&lang=ja"),
    ).toBe("kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=ja");
  });

  it("falls back to the top page for an invalid SFEN", () => {
    expect(canonicalOf("?sfen=not-a-position")).toBe("");
    expect(canonicalOf("?sfen=2k%2F3%2FK2+b+SPsp+0")).toBe("");
  });

  it("restores the full undo history from sfen + kifu", () => {
    const game = new Game();
    for (const token of ["S*22", "K-12", "P*22"]) {
      const move = generateMoves(game.position).find((m) =>
        m.kind === "drop" &&
        `${m.pieceType}*${m.to.file}${m.to.rank}` === token,
      );
      if (move) game.play(move);
    }
    const baseSfen = serializeSfen(initialPosition());
    const kifu = game.moveRecords();
    expect(kifu.length).toBeGreaterThan(0);

    const query = stateToQuery(baseSfen, kifu, true);
    const restored = gameFromQuery(`?${query}`, hasKings);
    expect(restored.baseSfen).toBe(baseSfen);
    expect(restored.game.position).toEqual(game.position);
    expect(restored.game.moveRecords()).toEqual(kifu);
    for (let i = 0; i < kifu.length; i += 1) {
      expect(restored.game.undo()).toBe(true);
    }
    expect(restored.game.position).toEqual(initialPosition());
    expect(restored.game.undo()).toBe(false);
  });

  it("roundtrips random playouts through canonical queries with undo restoration", () => {
    const property = fc.property(
      fc.integer({ min: 1, max: 100000 }),
      fc.integer({ min: 1, max: 10 }),
      (seed, plies) => {
        const game = new Game();
        const random = mulberry32(seed);
        for (let ply = 0; ply < plies; ply += 1) {
          if (game.outcome.result !== "in-progress") break;
          const moves = generateMoves(game.position);
          if (moves.length === 0) break;
          game.play(moves[Math.floor(random() * moves.length)]);
        }
        const baseSfen = serializeSfen(initialPosition());
        const kifu = game.moveRecords();
        const query = stateToQuery(baseSfen, kifu);
        const restored = gameFromQuery(query === "" ? "" : `?${query}`, hasKings);
        expect(restored.game.position).toEqual(game.position);
        expect(restored.game.moveRecords()).toEqual(kifu);
        expect(
          stateToQuery(
            restored.baseSfen,
            restored.game.moveRecords(),
            restored.includeSfen,
            restored.lang,
            restored.includeLang,
          ),
        ).toBe(query);
        for (let i = 0; i < kifu.length; i += 1) {
          expect(restored.game.undo()).toBe(true);
        }
        expect(restored.game.position).toEqual(initialPosition());
      },
    );
    fc.assert(property, { numRuns: 100 });
  });

  it("skips unparseable kifu entries and redirects to the played prefix", () => {
    const restored = gameFromQuery("?kifu=9999zz+S*22", hasKings);
    expect(restored.game.moveRecords()).toEqual(["S*22"]);
    expect(restored.game.undo()).toBe(true);
    expect(canonicalOf("?kifu=9999zz+S*22")).toBe(
      "kifu=S%2A22&sfen=2k%2F3%2FK2+b+SPsp&lang=en",
    );
  });

  it("keeps explicit lang=ja / lang=en last and canonicalises other values", () => {
    expect(canonicalOf("?lang=ja")).toBe("lang=ja");
    expect(canonicalOf("?lang=en")).toBe("lang=en");
    expect(canonicalOf("?lang=fr")).toBe("lang=en");
    expect(canonicalOf("?kifu=S%2A22+K12+K32&lang=ja")).toBe(
      "kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=ja",
    );
    expect(canonicalOf("?lang=ja&kifu=S*22+K12+K32")).toBe(
      "kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=ja",
    );
    expect(canonicalOf("?kifu=S%2A22+K12+K32&lang=fr")).toBe(
      "kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=en",
    );
  });

  it("detects the SSPP inventory regardless of placement, captures or promotion", () => {
    expect(isSanSanSetup(initialPosition())).toBe(true);
    const samePiecesOtherPlacement = parseSfen("3/1S1/1kK w Psp").position;
    expect(isSanSanSetup(samePiecesOtherPlacement)).toBe(true);
    const extraGold = parseSfen("2k/3/K2 b SPGsp").position;
    expect(isSanSanSetup(extraGold)).toBe(false);
    const extraPawn = parseSfen("2k/3/K2 b 2Psp").position;
    expect(isSanSanSetup(extraPawn)).toBe(false);
  });

  it("titles follow the shogigod format and name the default setup 3三将棋", () => {
    expect(pageTitle([], [], "en", true)).toBe("3x3 Shogi");
    expect(pageTitle([], [], "ja", true)).toBe("3三将棋");
    expect(pageTitle([], [], "ja", false)).toBe("9マス将棋");
    expect(
      pageTitle(["S*22", "K-12", "K-32"], ["☗2二銀", "☖1二玉", "☗3二玉"], "en", true),
    ).toBe("S*22 K-12 K-32 - 3x3 Shogi");
    expect(
      pageTitle(["S*22", "K-12", "K-32"], ["☗2二銀", "☖1二玉", "☗3二玉"], "ja", true),
    ).toBe("☗2二銀☖1二玉☗3二玉 - 3三将棋");
    expect(
      pageTitle(["S*22"], ["☗2二銀"], "ja", false),
    ).toBe("☗2二銀 - 9マス将棋");
  });
});
