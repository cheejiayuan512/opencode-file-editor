import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import {
  MAX_HIGHLIGHT_CHARS,
  detectLanguage,
  highlight,
  highlightWindow,
  tokenize,
  windowRange,
} from "./.build/highlight.mjs";
import { FUZZ } from "./fixtures/fuzz.mjs";

// The token layer paints under the textarea. If its text stops matching the
// textarea, the user sees one thing and edits another, so round-tripping is the
// property that matters most.

const LANGUAGES = [
  "js",
  "ts",
  "json",
  "css",
  "py",
  "sh",
  "rb",
  "sql",
  "yaml",
  "toml",
  "c",
  "go",
  "rust",
  "lua",
  "bsl",
];

test("tokens reproduce the input for every language", () => {
  fc.assert(
    fc.property(
      fc.string({ maxLength: 120 }),
      fc.constantFrom(...LANGUAGES),
      (text, language) => {
        const tokens = tokenize(text, language);
        assert.equal(tokens.map((token) => token.text).join(""), text);
        assert.ok(tokens.every((token) => token.text.length > 0));
      },
    ),
    FUZZ,
  );
});

test("highlight returns undefined only for plain or oversized input", () => {
  fc.assert(
    fc.property(
      fc.string({ maxLength: 120 }),
      fc.constantFrom(...LANGUAGES),
      (text, language) => {
        const tokens = highlight(text, language);
        if (text.length > MAX_HIGHLIGHT_CHARS) {
          assert.equal(tokens, undefined);
          return;
        }
        if (!tokens) return;
        assert.equal(tokens.map((token) => token.text).join(""), text);
      },
    ),
    FUZZ,
  );
});

test("a window reproduces the text and never crosses its lines", () => {
  fc.assert(
    fc.property(
      fc.string({ maxLength: 200 }),
      fc.constantFrom(...LANGUAGES),
      fc.double({ min: -0.5, max: 1.5, noNaN: true }),
      fc.double({ min: -0.5, max: 1.5, noNaN: true }),
      fc.nat({ max: 50 }),
      (text, language, a, b, margin) => {
        const range = windowRange(text, a, b, margin);
        assert.ok(range.start >= 0 && range.start <= range.end);
        assert.ok(range.end <= text.length);
        assert.ok(
          range.start === 0 || text.charAt(range.start - 1) === "\n",
          "window starts at a line start",
        );
        assert.ok(
          range.end === text.length || text.charAt(range.end - 1) === "\n",
          "window ends at a line end",
        );

        const win = highlightWindow(text, language, range.start, range.end);
        if (language === "plain") {
          assert.equal(win, undefined);
          return;
        }
        assert.ok(win);
        // The overlay only stays aligned because the three parts spell the file.
        assert.equal(
          win.before + win.tokens.map((token) => token.text).join("") + win.after,
          text,
        );
        assert.ok(win.tokens.every((token) => token.text.length > 0));
      },
    ),
    FUZZ,
  );
});

test("detectLanguage never invents a language for an unknown extension", () => {
  assert.equal(detectLanguage("notes.unknown"), "plain");
  assert.equal(detectLanguage("Makefile"), "plain");
  assert.equal(detectLanguage("A.TSX"), "ts");
});
