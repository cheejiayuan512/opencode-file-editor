import assert from "node:assert/strict";
import test from "node:test";
import {
  isTaskLine,
  taskLineNumbers,
  toggleTaskAt,
} from "./.build/tasks.mjs";

test("isTaskLine accepts the item forms a task list can use", () => {
  assert.equal(isTaskLine("- [ ] milk"), true);
  assert.equal(isTaskLine("* [x] bread"), true);
  assert.equal(isTaskLine("+ [X] eggs"), true);
  assert.equal(isTaskLine("1. [ ] first"), true);
  assert.equal(isTaskLine("2) [x] second"), true);
  assert.equal(isTaskLine("   - [ ] nested"), true);
  assert.equal(isTaskLine("- [ ] "), true);
  assert.equal(isTaskLine("- [ ]"), false);
});

test("isTaskLine ignores lines that are not tasks", () => {
  assert.equal(isTaskLine("plain text"), false);
  assert.equal(isTaskLine("- [x]bread"), false);
  assert.equal(isTaskLine("- [] missing space"), false);
  assert.equal(isTaskLine("- [-] cancelled"), false);
  assert.equal(isTaskLine("-[ ] glued"), false);
  assert.equal(isTaskLine("# - [ ] heading"), false);
});

test("taskLineNumbers returns document order, not the checkbox order", () => {
  const text = ["intro", "- [ ] a", "more", "  * [x] b", "- [ ] c", ""].join("\n");
  assert.deepEqual(taskLineNumbers(text), [1, 3, 4]);
  assert.deepEqual(taskLineNumbers("no tasks\nhere"), []);
  assert.deepEqual(taskLineNumbers(""), []);
});

test("toggleTaskAt flips unchecked to checked and back", () => {
  const text = "intro\n- [ ] a\n- [x] b\n";

  const first = toggleTaskAt(text, 1);
  assert.equal(first, "intro\n- [x] a\n- [x] b\n");

  const second = toggleTaskAt(first, 2);
  assert.equal(second, "intro\n- [x] a\n- [ ] b\n");
});

test("toggleTaskAt keeps the bullet, indentation and the rest of the line", () => {
  const text = "  2) [ ] buy milk and bread";
  assert.equal(toggleTaskAt(text, 0), "  2) [x] buy milk and bread");
});

test("toggleTaskAt upper-case X unchecks too", () => {
  assert.equal(toggleTaskAt("- [X] done", 0), "- [ ] done");
});

test("toggleTaskAt leaves anything else untouched", () => {
  const text = "a\n- [ ] b\nc";
  assert.equal(toggleTaskAt(text, 0), text);
  assert.equal(toggleTaskAt(text, 99), text);
  assert.equal(toggleTaskAt(text, -1), text);
  assert.equal(toggleTaskAt("", 0), "");
});

test("toggleTaskAt does not touch other lines or the trailing newline", () => {
  const text = "# title\n\n- [ ] one\n\n- [x] two\n";
  assert.equal(toggleTaskAt(text, 2), "# title\n\n- [x] one\n\n- [x] two\n");
});

test("toggling is stable when applied twice", () => {
  const text = "- [ ] one\n- [x] two";
  assert.equal(toggleTaskAt(toggleTaskAt(text, 0), 0), text);
});
