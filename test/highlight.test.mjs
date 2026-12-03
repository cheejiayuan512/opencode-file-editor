import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_HIGHLIGHT_CHARS,
  MAX_TOKENS,
  detectLanguage,
  highlight,
  highlightWindow,
  tokenize,
  windowRange,
} from "./.build/highlight.mjs";

const texts = [
  "",
  "const x = 1;\n",
  "// a comment\nlet y = 'quote'; /* block */\n",
  'if (a < b) { return "x\\"y"; }\n',
  "def f(x):\n    return x  # note\n",
  "select * from t where a = 'x' -- note\n",
  "key = \"value\" # comment\nurl: http://x.y/#anchor\n",
  "#include <stdio.h>\nint main(void) { return 0; }\n",
  "const re = /a[/*]b/g;\n", // a regex that looks like a comment
  "/* unterminated\ncomment",
  "'unterminated string\nnext line",
];

test("tokens reproduce the input exactly", () => {
  // The one invariant a highlighter cannot break: drop a character and the
  // overlay no longer matches the textarea's own metrics.
  for (const language of ["js", "ts", "py", "sql", "yaml", "sh", "json", "plain"]) {
    for (const text of texts) {
      const joined = tokenize(text, language)
        .map((token) => token.text)
        .join("");
      assert.equal(joined, text, `${language}: ${JSON.stringify(text)}`);
    }
  }
});

test("no token is empty", () => {
  for (const token of tokenize("a // b\nc", "js"))
    assert.ok(token.text.length > 0, "empty token");
});

test("keywords are whole words only", () => {
  const kinds = (text, language) =>
    tokenize(text, language).map((token) => [token.text, token.kind]);
  assert.deepEqual(kinds("return", "js"), [["return", "keyword"]]);
  assert.deepEqual(kinds("returnValue", "js"), [["returnValue", "plain"]]);
  assert.deepEqual(kinds("my_return", "js"), [["my_return", "plain"]]);
});

test("SQL keywords are case-insensitive, C keywords are not", () => {
  assert.deepEqual(tokenize("SELECT", "sql"), [{ text: "SELECT", kind: "keyword" }]);
  assert.deepEqual(tokenize("Select", "sql"), [{ text: "Select", kind: "keyword" }]);
  assert.deepEqual(tokenize("SELECT", "c"), [{ text: "SELECT", kind: "plain" }]);
});

test("an unterminated quote on a line stays plain", () => {
  // JSX prose is full of apostrophes; colouring the rest of the line as a
  // string was the most visible wrong answer the tokenizer gave.
  assert.deepEqual(tokenize("<p>don't</p>", "js"), [
    { text: "<p>don't</p>", kind: "plain" },
  ]);
  assert.deepEqual(tokenize("'broken\nnext", "js"), [
    { text: "'broken\nnext", kind: "plain" },
  ]);

  // A template string does cross lines, and is closed to the end when it is not.
  assert.deepEqual(tokenize("`a\nb`", "js"), [{ text: "`a\nb`", kind: "string" }]);
});

test("Python's triple-quoted docstring is one string", () => {
  const tokens = tokenize('x = 1\n"""a\nb # not a comment\n"""\ny = 2', "py");
  const strings = tokens.filter((token) => token.kind === "string");
  assert.deepEqual(strings, [{ text: '"""a\nb # not a comment\n"""', kind: "string" }]);
  // The # inside the docstring is not a comment.
  assert.deepEqual(
    tokens.filter((token) => token.kind === "comment"),
    [],
  );
});

test("an escaped quote stays inside the string", () => {
  assert.deepEqual(tokenize('"a\\"b"', "js"), [
    { text: '"a\\"b"', kind: "string" },
  ]);
});

test("comments run to the end of the line, or to the terminator", () => {
  assert.deepEqual(tokenize("// all of it\ncode", "js"), [
    { text: "// all of it", kind: "comment" },
    { text: "\ncode", kind: "plain" },
  ]);
  const block = tokenize("/* a\nb */x", "js");
  assert.deepEqual(block[0], { text: "/* a\nb */", kind: "comment" });
  assert.deepEqual(block[1], { text: "x", kind: "plain" });
});

test("an unterminated comment is a comment to the end", () => {
  assert.deepEqual(tokenize("/* open", "js"), [
    { text: "/* open", kind: "comment" },
  ]);
});

test("a hash is a comment only where the format says so", () => {
  // YAML: after space, or at the start.
  assert.equal(tokenize("a # yes", "yaml")[1].kind, "comment");
  assert.equal(tokenize("# yes", "yaml")[0].kind, "comment");
  // A URL fragment stays text.
  const url = tokenize("http://x/#anchor", "yaml");
  assert.equal(url.every((token) => token.kind !== "comment"), true);
});

test("JSON has no // comment", () => {
  const tokens = tokenize("{\n // nope\n \"a\": 1\n}", "json");
  assert.equal(tokens.some((token) => token.kind === "comment"), false);
  assert.equal(
    tokens.find((token) => token.text === '"a"')?.kind,
    "string",
  );
});

test("numbers cover integers, decimals and exponents", () => {
  const digits = (text) =>
    tokenize(text, "js").filter((token) => token.kind === "number").map((t) => t.text);
  assert.deepEqual(digits("1 2.5 1e10 1.5e-3 1_000"), [
    "1",
    "2.5",
    "1e10",
    "1.5e-3",
    "1_000",
  ]);
  // A dot that is not part of a number is not swallowed.
  assert.deepEqual(digits("a.b"), []);
});

test("literals are separated from keywords", () => {
  assert.equal(tokenize("true", "js")[0].kind, "literal");
  assert.equal(tokenize("True", "py")[0].kind, "literal");
  assert.equal(tokenize("None", "py")[0].kind, "literal");
});

test("detectLanguage maps the extensions that matter", () => {
  assert.equal(detectLanguage("a.tsx"), "ts");
  assert.equal(detectLanguage("a.js"), "js");
  assert.equal(detectLanguage("a.json"), "json");
  assert.equal(detectLanguage("a.py"), "py");
  assert.equal(detectLanguage("a.yml"), "yaml");
  assert.equal(detectLanguage("a.rs"), "rust");
  assert.equal(detectLanguage("a.bsl"), "bsl");
  assert.equal(detectLanguage("script.os"), "bsl");
  assert.equal(detectLanguage("C:\\repo\\a.go"), "go");
  assert.equal(detectLanguage("a.md"), "plain");
  assert.equal(detectLanguage("Dockerfile"), "plain");
  assert.equal(detectLanguage("a.unknownext"), "plain");
});

test("BSL keywords are case-insensitive in Russian and English", () => {
  assert.deepEqual(tokenize("Процедура", "bsl"), [{ text: "Процедура", kind: "keyword" }]);
  assert.deepEqual(tokenize("процедура", "bsl"), [{ text: "процедура", kind: "keyword" }]);
  assert.deepEqual(tokenize("EndProcedure", "bsl"), [{ text: "EndProcedure", kind: "keyword" }]);
  // A keyword stops at the word boundary: an identifier keeps its colour.
  assert.deepEqual(tokenize("ПроцедураОбработки", "bsl"), [
    { text: "ПроцедураОбработки", kind: "plain" },
  ]);
});

test("BSL literals read as keywords", () => {
  assert.deepEqual(tokenize("Истина Ложь Неопределено", "bsl"), [
    { text: "Истина", kind: "literal" },
    { text: " ", kind: "plain" },
    { text: "Ложь", kind: "literal" },
    { text: " ", kind: "plain" },
    { text: "Неопределено", kind: "literal" },
  ]);
});

test("BSL comments, strings and escaped quotes", () => {
  assert.deepEqual(tokenize("// комментарий\nКод", "bsl"), [
    { text: "// комментарий", kind: "comment" },
    { text: "\nКод", kind: "plain" },
  ]);
  // `""` inside the string is an escaped quote, so the string runs on.
  assert.deepEqual(tokenize('"Нет ""товара"" на складе"', "bsl"), [
    { text: '"Нет ""товара"" на складе"', kind: "string" },
  ]);
  // An empty string is still a string.
  assert.deepEqual(tokenize('""', "bsl"), [{ text: '""', kind: "string" }]);
  // An unterminated quote stays plain, like in every other language.
  assert.deepEqual(tokenize('"незакрытая\nСтрока"', "bsl"), [
    { text: '"незакрытая\nСтрока"', kind: "plain" },
  ]);
});

test("BSL string continuation lines keep the string colour", () => {
  const tokens = tokenize('"Первая"\n|вторая\nКод = 1', "bsl");
  assert.deepEqual(tokens[0], { text: '"Первая"', kind: "string" });
  assert.deepEqual(tokens[1], { text: "\n", kind: "plain" });
  assert.deepEqual(tokens[2], { text: "|вторая", kind: "string" });
  assert.deepEqual(tokens[3], { text: "\nКод ", kind: "plain" });
  assert.deepEqual(tokens[4], { text: "=", kind: "keyword" });
});

test("BSL directives and preprocessor words are meta", () => {
  const tokens = tokenize("&НаСервере\n#Область ОбработкаПроведения", "bsl");
  assert.deepEqual(tokens[0], { text: "&НаСервере", kind: "meta" });
  assert.deepEqual(tokens[1], { text: "\n", kind: "plain" });
  assert.deepEqual(tokens[2], { text: "#Область", kind: "meta" });
  // A bare & or # without a word after it is not meta.
  assert.deepEqual(tokenize("a & b # c", "bsl"), [
    { text: "a & b # c", kind: "plain" },
  ]);
});

test("BSL operators are painted like keywords, dates like strings", () => {
  assert.deepEqual(tokenize("Отказ = Истина;", "bsl"), [
    { text: "Отказ ", kind: "plain" },
    { text: "=", kind: "keyword" },
    { text: " ", kind: "plain" },
    { text: "Истина", kind: "literal" },
    { text: ";", kind: "keyword" },
  ]);
  assert.deepEqual(tokenize("'20261126'", "bsl"), [
    { text: "'20261126'", kind: "string" },
  ]);
});

test("highlight skips a language it cannot colour, and huge files", () => {
  assert.equal(highlight("text", "plain"), undefined);
  assert.ok(highlight("const x = 1;", "js"));

  const huge = "x".repeat(MAX_HIGHLIGHT_CHARS + 1);
  assert.equal(highlight(huge, "js"), undefined);
  // Exactly at the cap is still coloured.
  assert.ok(highlight("x".repeat(MAX_HIGHLIGHT_CHARS), "js"));
});

test("highlight returns undefined when a file has too many tokens", () => {
  // Past the display cap a dense file falls back to plain text; the cap comes
  // from the source, so raising it moves this test with it.
  const dense = '"a" '.repeat(Math.ceil(MAX_TOKENS / 2) + 1);
  assert.equal(highlight(dense, "js"), undefined);
});

test("a window covers whole lines around the requested scroll", () => {
  const text = Array.from({ length: 100 }, (_, i) => `// строка ${i}`).join("\n");
  // A window at the start includes the first line and stops after the margin.
  const top = windowRange(text, 0, 0.05, 10);
  assert.equal(top.start, 0);
  assert.ok(top.end > 0);
  // Every boundary lands right after a newline, never mid-line.
  for (const ratio of [0, 0.25, 0.5, 0.9, 1]) {
    const range = windowRange(text, ratio, ratio + 0.05, 20);
    assert.ok(range.start === 0 || text.charAt(range.start - 1) === "\n", "start is a line start");
    assert.ok(range.end === text.length || text.charAt(range.end - 1) === "\n", "end is a line end");
    assert.ok(range.start <= range.end);
  }
  // Out-of-range and non-finite ratios are clamped instead of throwing.
  const clamped = windowRange(text, -5, Number.NaN, 0);
  assert.equal(clamped.start, 0);
  assert.ok(clamped.end >= 0 && clamped.end <= text.length);
});

test("a window keeps the text outside it plain", () => {
  const text = 'a = 1;\nb = 2;\nc = 3;\n';
  const range = { start: 7, end: 13 };
  const win = highlightWindow(text, "js", range.start, range.end);
  assert.equal(win.before + win.tokens.map((token) => token.text).join("") + win.after, text);
  assert.equal(win.before, "a = 1;\n");
  // The numbers outside the window are not tokens.
  assert.ok(win.tokens.some((token) => token.kind === "number"));
  assert.equal(highlightWindow(text, "plain", 0, 3), undefined);
});
