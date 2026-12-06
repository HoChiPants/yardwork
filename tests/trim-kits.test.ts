import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { baseAssemblyStages } from "../src/assemblyStages";
import { cutInstructions } from "../src/cutInstructions";
import { bom } from "../src/engine";
import { homeDepotShoppingList } from "../src/handoff";
import { blank, part, projectSchema, uid, type Project } from "../src/model";
import { retailerCatalog } from "../src/retailerCatalog";
import { transformSection } from "../src/sections";
import { pieceOverlap } from "../src/solidCollision";
import { trimKitProducts } from "../src/trimKitReference";
import type { TrimKitInput } from "../src/trimKitSchema";
import { previewTrimKit, trimKitFitIssue, trimKitTargets } from "../src/trimKits";

function panel(width = 30): { project: Project; input: TrimKitInput } {
  const project = blank("Trim test");
  const piece = part("Face panel", "plywood", [width, 22, 0.75], [0, 15, 0], project.steps[0].id, "Cabinet");
  const sectionId = uid();
  project.pieces = [piece];
  project.sections = [{ id: sectionId, name: "Cabinet", pieceIds: [piece.id], origin: [0, 0, 0],
    rotation: [0, 0, 0], generator: null, recipe: null }];
  return { project, input: { kind: "panel-moulding", target: { kind: "section", id: sectionId },
    face: "front", edge: "top", inset: 2, endInset: 0, material: "hd-primed-screen-mould-3274-8" } };
}

test("mitered trim packs its measured parts and follows a rotated assembly into the final guide step", () => {
  const { project, input } = panel();
  const draft = previewTrimKit(project, input);
  assert.equal(project.pieces.length, 1);
  assert.equal(draft.pieces.length, 4);
  assert.deepEqual(draft.warnings, []);
  assert.deepEqual(draft.pieces.map(({ size }) => size[2]), [18, 18, 26, 26]);
  for (const [index, piece] of draft.pieces.entries()) {
    const cuts = cutInstructions(piece).faces;
    assert.deepEqual(cuts.map(({ angleFromSquare }) => Math.round(angleFromSquare)), [45, 45]);
    assert.deepEqual(cuts.map(({ side }) => side), ["start", "end"]);
    for (const other of draft.pieces.slice(index + 1)) assert.equal(pieceOverlap(piece, other), false);
  }
  assert.equal(bom(draft.project).find(({ id }) => id === input.material)?.quantity, 1);
  const moved = transformSection(draft.project, project.sections[0].id, [10, 0, 10], [0, Math.PI / 3, 0]);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(moved)));
  const kit = reopened.sections.find(({ id }) => id === draft.section.id)!;
  const members = reopened.pieces.filter(({ id }) => kit.pieceIds.includes(id));
  assert.deepEqual(kit.origin, [10, 0, 10]);
  assert.equal(trimKitFitIssue(reopened, kit, members), undefined);
  const stages = baseAssemblyStages(reopened);
  assert.equal(stages.at(-1)?.key, "fit-finish-trim");
  assert.match(stages.at(-1)!.notes, /45° miters/);
  const host = reopened.pieces.find(({ id }) => id === project.pieces[0].id)!;
  host.size = [28, 22, 0.75];
  assert.match(trimKitFitIssue(reopened, kit, members) ?? "", /has changed/);
});

test("stock length, unsupported edges and interfering trim fail before an apply", () => {
  const { project, input } = panel(108);
  const run = { ...input, kind: "base-trim", edge: "bottom", inset: 0, material: "hd-primelinx-trim-1x4-8" } as const;
  assert.throws(() => previewTrimKit(project, run), /exceeds the 8 ft board/);
  const long = { ...run, material: "hd-primed-pine-trim-1x4-12" } as const;
  const trimmed = previewTrimKit(project, long);
  assert.equal(trimmed.pieces[0].size[2], 108);
  assert.throws(() => previewTrimKit(trimmed.project, long), /intersects Base trim/);
  assert.throws(() => previewTrimKit(project, { ...long, inset: 24 }), /face is too small/);
  assert.equal(project.pieces.length, 1);
});

test("trim catalog records have exact stock dimensions and Home Depot listings", () => {
  for (const stock of trimKitProducts) {
    const product = retailerCatalog.find(({ id }) => id === stock.id)!;
    const offer = product.offers.find(({ retailer }) => retailer === "home-depot")!;
    assert.equal(offer.url, stock.listing);
    assert.equal(offer.retailerModel, stock.model);
    assert.equal(offer.retailerItemNumber, stock.sku);
    assert.ok(product.sources.some(({ url }) => url === stock.listing));
  }
});

test("a whole bookcase takes a face frame and sends its exact stock to the Home Depot handoff", () => {
  const project = projectSchema.parse(JSON.parse(readFileSync(new URL(
    "../public/examples/builds/shelves.yardwork.json", import.meta.url,
  ), "utf8")));
  const target = trimKitTargets(project).builds[0];
  assert.ok(target.name);
  const draft = previewTrimKit(project, { kind: "face-frame", target: { kind: "build", id: target.id },
    face: "front", edge: "top", inset: 0, endInset: 0, material: "hd-primed-pine-trim-1x2-8" });
  assert.deepEqual(draft.pieces.map(({ size }) => size[2]), [72, 72, 44.75, 44.75]);
  const handoff = homeDepotShoppingList(draft.project).items.find(({ productId }) => productId === "202085978");
  assert.equal(handoff?.quantity, 3);
});
