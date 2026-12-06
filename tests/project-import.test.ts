import assert from "node:assert/strict";
import test from "node:test";
import { blank } from "../src/model";
import { readProjectImports } from "../src/projectImport";

test("imports preserve intentional project names and create distinct copies", async () => {
  const names = [
    ["Wall · imported stock", "Wall · imported stock · imported"],
    ["Wall · imported", "Wall · imported"],
    ["Wall · imported · imported", "Wall · imported · imported"],
    ["W".repeat(109), "W".repeat(109) + " · imported"],
    ["W".repeat(120), "W".repeat(120)],
  ];
  for (const [name, expected] of names) {
    const original = blank(name);
    const { candidates, issues } = await readProjectImports([
      new File([JSON.stringify(original)], "project.json", { type: "application/json" }),
    ]);
    assert.deepEqual(issues, []);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].project.name, expected);
    assert.notEqual(candidates[0].project.id, original.id);
  }
});
