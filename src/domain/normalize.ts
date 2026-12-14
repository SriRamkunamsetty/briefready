/**
 * Text normalisation with an offset map, so a match found in normalised text can be
 * mapped back to exact character positions in the original request.
 */

export interface Span {
  /** Inclusive start offset in the original text. */
  start: number;
  /** Exclusive end offset in the original text. */
  end: number;
}

export interface NormalizedText {
  /** Normalised characters: folded quotes and dashes, collapsed whitespace, lower case. */
  text: string;
  /** starts[i] is the original start offset of normalised character i. */
  starts: number[];
  /** ends[i] is the original exclusive end offset of normalised character i. */
  ends: number[];
}

const SINGLE_QUOTES = /[‘’‚‛′´`]/u;
const DOUBLE_QUOTES = /[“”„‟″«»]/u;
const DASHES = /[‐-―−]/u;
const INVISIBLES = /[​-‍⁠﻿­]/u;
const WHITESPACE = /\s/u;

/** Canonical form shown in the UI and used for every offset: NFC, LF line ends, no control chars. */
export function canonicalize(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function foldChar(char: string): string {
  if (SINGLE_QUOTES.test(char)) return "'";
  if (DOUBLE_QUOTES.test(char)) return '"';
  if (DASHES.test(char)) return '-';
  if (char === '…') return '...';
  return char.toLowerCase();
}

export function normalizeWithMap(original: string): NormalizedText {
  const out: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let index = 0;
  let pendingSpace: { start: number; end: number } | null = null;

  const flushSpace = () => {
    if (pendingSpace && out.length > 0) {
      out.push(' ');
      starts.push(pendingSpace.start);
      ends.push(pendingSpace.end);
    }
    pendingSpace = null;
  };

  for (const char of original) {
    const start = index;
    const end = index + char.length;
    index = end;
    if (INVISIBLES.test(char)) continue;
    if (WHITESPACE.test(char)) {
      pendingSpace = pendingSpace ? { start: pendingSpace.start, end } : { start, end };
      continue;
    }
    flushSpace();
    for (const folded of foldChar(char)) {
      out.push(folded);
      starts.push(start);
      ends.push(end);
    }
  }
  return { text: out.join(''), starts, ends };
}
