/**
 * Canonical URL query persistence.
 *
 * Canonical forms (top page `/` is left untouched, never redirected):
 * - `?sfen=<canonical sfen>`: a starting position, with no trailing ply.
 * - `?kifu=<canonical kifu>&sfen=<canonical sfen>&lang=<lang>`: moves
 *   played from the starting position, in compact natural notation, e.g.
 *   `?kifu=S%2A22+K12+K32&sfen=2k%2F3%2FK2+b+SPsp&lang=en`. Whenever
 *   `kifu` is non-empty, both `sfen` (even for the default initial
 *   position) and `lang` (default `en`) are mandatory, in that order.
 * - Outside the top page, `lang` is mandatory too: a bare `sfen`
 *   permalink canonicalises to `sfen=<canonical sfen>&lang=<lang>`.
 * - The top page `/` has no query and no redirect; an explicit `?lang=ja`
 *   or `?lang=en` there is kept as-is without redirecting.
 *
 * Non-canonical spellings (trailing ply, `kif`/`moves` aliases, USI
 * coordinates, rank letters, hyphens/`=`, `%20` separators, bad `lang`
 * values, parameter order) are accepted and replaced with the canonical
 * query.
 */

import type { Position } from "./types";
import { Game } from "./game";
import { generateMoves } from "./moves";
import { encodeQueryValue, selectMove, urlKifuToken } from "./notation";
import { initialPosition } from "./position";
import { parseSfen, serializeSfen } from "./sfen";

export type Lang = "en" | "ja";

export interface QueryState {
  initial: Position;
  includeSfen: boolean;
  /** Raw accepted tokens, to be replayed through the legal move generator. */
  kifu: string[];
  lang: Lang;
  includeLang: boolean;
}

/**
 * Document title in the shogigod format: `<kifu> - <game name>`.
 * Japanese uses the Japanese kifu concatenation (`☗7六歩☖3四歩`);
 * English uses the canonical compact kifu tokens (`S*22 K-12`).
 */
export function pageTitle(
  kifu: readonly string[],
  japaneseKifu: readonly string[],
  lang: Lang,
  isDefaultSetup: boolean,
): string {
  // The default initial setup is the classic 3san-shogi subset; any other
  // starting position is a general 9-masu shogi position.
  const name =
    lang === "ja"
      ? isDefaultSetup
        ? "3三将棋"
        : "9マス将棋"
      : "3x3 Shogi";
  const text = lang === "ja" ? japaneseKifu.join("") : kifu.join(" ");
  return text ? `${text} - ${name}` : name;
}

function splitTokens(raw: string | null): string[] {
  return raw ? raw.trim().split(/[\s,、_/]+/).filter(Boolean) : [];
}

/** Build the canonical query string (without the leading `?`). */
export function stateToQuery(
  baseSfen: string,
  kifu: string[],
  includeSfen = false,
  lang: Lang = "en",
  includeLang = false,
): string {
  const parts: string[] = [];
  const hasKifu = kifu.length > 0;
  if (hasKifu) {
    parts.push(`kifu=${encodeQueryValue(kifu.map(urlKifuToken).join(" "))}`);
  }
  // Any position or kifu permalink pins its starting position and
  // language (default en), even when both are the defaults.
  if (includeSfen || hasKifu) parts.push(`sfen=${encodeQueryValue(baseSfen)}`);
  if (includeSfen || hasKifu || includeLang) parts.push(`lang=${lang}`);
  return parts.join("&");
}

export function stateFromQuery(query: string): QueryState {
  const params = new URLSearchParams(query);
  const sfen = params.get("sfen");
  const rawKifu = params.get("kifu") ?? params.get("kif") ?? params.get("moves");
  return {
    initial: sfen === null ? initialPosition() : parseSfen(sfen).position,
    includeSfen: sfen !== null,
    kifu: splitTokens(rawKifu),
    lang: params.get("lang") === "ja" ? "ja" : "en",
    includeLang: params.has("lang"),
  };
}

/** Rebuild a Game (including its undo history) and its canonical base SFEN. */
export function gameFromQuery(
  query: string,
  hasKings: (position: Position) => boolean,
): {
  game: Game;
  baseSfen: string;
  includeSfen: boolean;
  lang: Lang;
  includeLang: boolean;
} {
  let state: QueryState | null = null;
  try {
    state = stateFromQuery(query);
  } catch {
    state = null;
  }
  if (!state || !hasKings(state.initial)) {
    const position = initialPosition();
    return {
      game: new Game(position),
      baseSfen: serializeSfen(position),
      includeSfen: false,
      lang: "en",
      includeLang: false,
    };
  }
  // Capture the starting SFEN before Game mutates `position` in place.
  const baseSfen = serializeSfen(state.initial);
  const game = new Game(state.initial);
  for (const token of state.kifu) {
    if (game.outcome.result !== "in-progress") break;
    const move = selectMove(game.position, token, generateMoves(game.position));
    if (!move) continue;
    game.play(move);
  }
  return {
    game,
    baseSfen,
    includeSfen: state.includeSfen,
    lang: state.lang,
    includeLang: state.includeLang,
  };
}
