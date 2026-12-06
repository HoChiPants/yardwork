import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewAssemblyOrder } from "../src/assemblyOrder";
import { guideMarkdown, projectPricingCoverage, shoppingCsv, validate } from "../src/engine";
import { generateBuildGuide, guideIsCurrent } from "../src/guide";
import { retailerHandoff } from "../src/handoff";
import { blank, part, projectSchema, type Project } from "../src/model";
import { modeledPaintArea, paintPurchaseSummary, paintReviews, savePaintPlan } from "../src/painting";
import { homeDepotPaintCoat } from "../src/homeDepotPaint";
import type { PaintInput } from "../src/paintPlanSchema";

const paint: PaintInput = {
  name: "Cabinet finish",
  surface: { kind: "measured", gross: 100 },
  excluded: 0,
  allowance: 10,
  topcoat: { product: "Blue cabinet enamel", coats: 2, coverage: 400, canGallons: 1, recoatHours: 4 },
  primer: { product: "Bonding primer", coats: 1, coverage: 300, canGallons: 0.25 },
  notes: "Mask hardware and mating surfaces.",
};

test("saved catalog paint uses a verified container and the lower published coverage", () => {
  const url = "https://www.homedepot.com/p/204229819";
  const reference = {
    internetNumber: "204229819", name: "Exterior semi-gloss Alamosa Green", url,
    product: {
      internetNumber: "204229819", name: "Exterior semi-gloss Alamosa Green", url,
      sources: [{ provider: "Fixture technical data sheet", url, observedAt: "2026-12-02T23:00:00Z" }],
      specifications: [
        { group: "Paint technical data", name: "Published coverage per gallon", value: "250–400 sq ft/gal" },
        { group: "Paint technical data", name: "Recoat interval", value: "3 hr at 77°F and 50% RH" },
        { group: "Retailer container", name: "Nominal container size", value: "1 qt" },
      ],
    },
  };
  const coat = homeDepotPaintCoat(reference);
  assert.ok(coat);
  assert.equal(coat.coverage, 250);
  assert.equal(coat.canGallons, 0.25);
  assert.equal(coat.recoatHours, 3);
  assert.equal(coat.publishedCoverage, "250–400 sq ft/gal");
  assert.equal(coat.publishedRecoat, "3 hr at 77°F and 50% RH");
  assert.equal(coat.technicalSheetUrl, url);
  assert.match(coat.product, /#204229819$/);
  const [coverage, ...other] = reference.product.specifications;
  for (const value of ["400–250 sq ft/gal", "00–400 sq ft/gal", "Up to 9000 sq ft/gal"]) {
    assert.equal(homeDepotPaintCoat({ ...reference, product: {
      ...reference.product, specifications: [{ ...coverage, value }, ...other],
    } }), undefined);
  }
  const [recoat, container] = other;
  for (const value of ["Up to 400 sq ft/gal", "Approximately 400 sq ft/gal"]) {
    const maximumOnly = homeDepotPaintCoat({ ...reference, product: {
      ...reference.product, specifications: [{ ...coverage, value }, { ...recoat, value: "2–4 hr at 77°F and 50% RH" }, container],
    } });
    assert.equal(maximumOnly?.coverage, undefined);
    assert.equal(maximumOnly?.canGallons, 0.25);
    assert.equal(maximumOnly?.recoatHours, 4);
  }
});

test("paint plans persist and aggregate matching containers only after area, coats and allowance are applied", () => {
  let project = savePaintPlan(blank("Paint only"), { ...paint, excluded: 20 });
  project = savePaintPlan(project, { ...paint, name: "Trim", surface: { kind: "measured", gross: 40 } });
  project = generateBuildGuide(project);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(reopened.paintPlans, project.paintPlans);
  assert.equal(guideIsCurrent(reopened), true);
  const step = reopened.steps.findIndex(({ generated }) => generated?.kind === "painting");
  assert.ok(step >= 0 && step < reopened.steps.findIndex(({ generated }) => generated?.kind === "project-finish"));
  const reviews = paintReviews(reopened);
  assert.equal(reviews[0].estimate?.sqFt, 80);
  assert.ok(Math.abs(reviews[0].estimate!.topcoat.gallons - 0.44) < 1e-10);
  assert.deepEqual(paintPurchaseSummary(reviews).map(({ containers }) => containers), [2, 1]);
  assert.match(guideMarkdown(reopened), /Recorded recoat interval 4 hr/);
  assert.match(shoppingCsv(reopened), /"Topcoat · Blue cabinet enamel","","1","1 gal container"/);
  assert.match(retailerHandoff(reopened), /Topcoat · Blue cabinet enamel · 1 × 1 gal/);
  assert.equal(projectPricingCoverage(reopened).status, "partial");
});

test("selected faces deduct openings, retain their area when moved, and hold stale estimates after a shape edit", () => {
  const initial = blank();
  const panel = {
    ...part("Panel", "plywood", [48, 0.75, 36], [0, 10, 0], initial.steps[0].id, ""),
    rectangularOpenings: [{ axis: 1 as const, center: [0, 0] as [number, number], spans: [12, 12] as [number, number] }],
  };
  const sources: PaintInput["surface"] = { kind: "modeled", partIds: [panel.id], faces: ["+Y"] };
  assert.equal(modeledPaintArea([panel], ["+Y"]), 11);
  assert.equal(modeledPaintArea([panel], ["cut edges"]), 0.25);
  const project = savePaintPlan({ ...initial, pieces: [panel] }, { ...paint, surface: sources });
  const guide = generateBuildGuide(project);
  const painting = guide.steps.find(({ generated }) => generated?.kind === "painting")!;
  const reordered = { ...guide, steps: [painting, ...guide.steps.filter(({ id }) => id !== painting.id)] };
  assert.ok(reviewAssemblyOrder(reordered).some(({ current }) => current.step.id === painting.id));
  const moved: Project = { ...project, pieces: [{ ...panel, position: [15, 20, 5], rotation: [0, 0, 0.25] }] };
  assert.equal(paintReviews(moved)[0].estimate?.sqFt, 11);
  const resized: Project = { ...moved, pieces: [{ ...panel, size: [48, 0.75, 30] }] };
  assert.match(paintReviews(resized)[0].issue ?? "", /geometry changed/i);
  assert.equal(paintPurchaseSummary(paintReviews(resized)).length, 0);
  assert.ok(validate(resized).some(({ id }) => id.startsWith("paint-")));
  assert.match(guideMarkdown(generateBuildGuide(resized)), /Quantity on hold/);
  assert.equal(paintReviews(savePaintPlan(resized, { ...paint, surface: sources }, project.paintPlans![0].id))[0].estimate?.sqFt, 9);
  assert.match(paintReviews({ ...project, pieces: [] })[0].issue ?? "", /missing/i);
  assert.throws(() => savePaintPlan(project, { ...paint, surface: sources }), /already includes/);
  assert.throws(() => savePaintPlan(project, { ...paint, excluded: 100 }), /Excluded area/);
});
