import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBuildQuestion, buildQuestion } from "../src/buildQuestions";
import {
  addElectricalFieldReview, electricalDeviceAnchor, electricalMaterialRows,
  previewElectricalLayout, reviewElectricalLayout,
} from "../src/electricalRoughIn";
import type { ElectricalRoughIn } from "../src/electricalRoughInSchema";
import { guideMarkdown, shoppingCsv, validate } from "../src/engine";
import { generateBuildGuide, guideIsCurrent } from "../src/guide";
import { blank, part, projectSchema, uid } from "../src/model";
import { reviewRoughIn, type RoughInRecord } from "../src/roughIn";
import { projectRoughInRecords } from "../src/roughInRecords";
import { assessUnsupportedIntent } from "../src/unsupportedIntent";

function fixture() {
  const base = blank("Kitchenette rough-in");
  const step = base.steps[0].id;
  const left = part("Left stud", "stud", [1.5, 96, 3.5], [-16, 48, 0], step, "Wall");
  const mid = part("Center stud", "stud", [1.5, 96, 3.5], [0, 48, 0], step, "Wall");
  const right = part("Right stud", "stud", [1.5, 96, 3.5], [16, 48, 0], step, "Wall");
  const project = projectSchema.parse({ ...base, pieces: [left, mid, right] });
  const layout: ElectricalRoughIn = {
    devices: [
      { id: uid(), label: "West outlet", kind: "receptacle", position: [-12, 24, 0] },
      { id: uid(), label: "East switch", kind: "switch", position: [12, 24, 0] },
    ],
    circuits: [{ id: uid(), name: "Kitchen counter" }], fieldReviews: [], routes: [],
  };
  layout.routes = [{
    id: uid(), label: "Counter feed", circuitId: layout.circuits[0].id,
    endpoints: layout.devices.map(({ id, position }) => ({ deviceId: id, position })) as ElectricalRoughIn["routes"][number]["endpoints"],
    waypoints: [], cable: "User-entered cable", allowance: 5, diameter: 0.25,
  }];
  return { project, layout, left, mid, right };
}

test("reviews retained framing and modeled openings, then measures a revised cable and hands it off", () => {
  const { project, layout, mid } = fixture();
  const blocked = reviewElectricalLayout(project, previewElectricalLayout(project, layout));
  assert.equal(project.electricalRoughIn, undefined);
  assert.equal(blocked.routes[0].length, 24);
  const hit = blocked.routes[0].record.findings.find(({ severity }) => severity === "conflict");
  assert.deepEqual(hit?.partIds, [mid.id]);
  const through = {
    ...project,
    pieces: project.pieces.map((piece) => piece.id === mid.id ? {
      ...piece, roundOpenings: [{ axis: 0 as const, center: [-24, 0] as [number, number], diameter: 0.75 }],
    } : piece),
  };
  const open = reviewElectricalLayout(projectSchema.parse(through), layout).routes[0].record.findings;
  assert(open.some(({ id, severity }) => id === `opening-${mid.id}` && severity === "info"));
  assert(!open.some(({ severity }) => severity === "conflict"));

  layout.routes[0].waypoints = [[-12, 24, 5], [12, 24, 5]];
  const saved = projectSchema.parse({ ...project, electricalRoughIn: previewElectricalLayout(project, layout) });
  const review = reviewElectricalLayout(saved);
  assert.equal(review.routes[0].length, 34);
  assert.deepEqual(review.routes[0].record.findings.map(({ id }) => id), ["site"]);
  assert.deepEqual(electricalMaterialRows(saved).map(({ quantity }) => quantity), [1, 1, 39]);
  assert.match(shoppingCsv(saved), /"User-entered cable cable","","39","in","UNPRICED"/);
  assert.match(guideMarkdown(saved), /Kitchen counter \/ Counter feed · 2′ 10″ drawn · 5″ allowance/);
  assert.match(guideMarkdown(saved), /Pre-concealment field review/);
  const guide = generateBuildGuide(saved);
  assert(guideIsCurrent(guide));
  assert(guide.steps.some(({ generated }) => generated?.kind === "electrical-rough-in-review"));
  assert(!guideIsCurrent({ ...guide, electricalRoughIn: { ...layout, routes: [] } }));
  assert.deepEqual(projectSchema.parse(JSON.parse(JSON.stringify(saved))).electricalRoughIn, saved.electricalRoughIn);
  assert.equal(projectSchema.safeParse({ ...project, electricalRoughIn: { ...layout, routes: [{ ...layout.routes[0], allowance: -1 }] } }).success, false);
});

test("recomputes conflicts, anchors and connectivity, preserving observations after geometry changes", () => {
  const { project, layout, left, mid } = fixture();
  layout.devices[0].anchor = electricalDeviceAnchor(project, "part", left.id, layout.devices[0].position);
  layout.routes[0].waypoints = [[-12, 24, 5], [12, 24, 5]];
  const draft = previewElectricalLayout(project, layout);
  const reviewed = addElectricalFieldReview(project, draft, draft.routes[0].id, "Measured before wall moved.", true);
  const saved = projectSchema.parse({ ...project, electricalRoughIn: reviewed });
  assert.equal(reviewElectricalLayout(saved).routes[0].record.findings.length, 0);
  const moved = projectSchema.parse({ ...saved, pieces: saved.pieces.map((piece) =>
    piece.id === mid.id ? { ...piece, position: [0, 48, 5] }
      : piece.id === left.id ? { ...piece, position: [-17, 48, 0] } : piece) });
  const stale = reviewElectricalLayout(moved).routes[0];
  assert.deepEqual(stale.points[0], [-13, 24, 0]);
  assert(stale.record.findings.some(({ id }) => id === "end-0-anchor"));
  assert(stale.record.findings.some(({ id }) => id === "site"));
  assert(validate(moved).some(({ pieceId, roughInFocus }) => pieceId === mid.id && roughInFocus?.routeKeys[0] === `electrical:${draft.routes[0].id}`));
  const broken = projectSchema.parse({ ...moved, electricalRoughIn: { ...reviewed, devices: reviewed.devices.slice(0, 1) } });
  assert(reviewElectricalLayout(broken).routes[0].record.findings.some(({ id }) => id === "end-1"));
  assert(guideMarkdown(broken).includes("Measured before wall moved."));
  assert.equal(broken.electricalRoughIn?.fieldReviews[0].length, 34);
  const removed = { ...broken, pieces: broken.pieces.filter(({ id }) => id !== left.id) };
  assert(reviewElectricalLayout(removed).routes[0].record.findings.some(({ title }) => /missing anchor/.test(title)));
  const unmodeled = { ...saved, pieces: [] };
  assert(reviewElectricalLayout(unmodeled).routes[0].record.findings.some(({ id }) => id === "site"));
});

test("shared review crosses trade envelopes and names both routes, while clearance-only hits stay unresolved", () => {
  const { project, layout } = fixture();
  const electrical = projectRoughInRecords({ ...project, electricalRoughIn: layout });
  const pipe: RoughInRecord = {
    id: "supply", trade: "plumbing", label: "Cold PEX", partIds: [], sectionIds: [], findings: [],
    geometry: [{ kind: "centerline", points: [[3, 24, -5], [3, 24, 5]], diameter: 0.5 }],
  };
  const duct: RoughInRecord = {
    id: "branch", trade: "hvac", label: "Supply branch", partIds: [], sectionIds: [], findings: [],
    geometry: [{ kind: "box", center: [3, 24, 4], size: [4, 4, 4], role: "clearance" }],
  };
  const findings = reviewRoughIn([...electrical, pipe, duct]).filter(({ routeKeys }) => routeKeys.length > 1);
  assert(findings.some(({ title, severity, routeKeys }) =>
    title === "Counter feed / Cold PEX" && severity === "conflict" && routeKeys.includes("plumbing:supply")));
  assert(findings.some(({ title, severity }) => title === "Cold PEX / Supply branch" && severity === "unresolved"));
  const moved = { ...pipe, geometry: [{ kind: "centerline", points: [[3, 32, -5], [3, 32, 5]], diameter: 0.5 }] } satisfies RoughInRecord;
  assert(!reviewRoughIn([...electrical, moved, duct]).some(({ routeKeys }) => routeKeys.length > 1));
});

test("Workshop commands open markers and named route review while system requests stay outside layout", () => {
  const { project, layout } = fixture();
  const outlet = buildQuestion("Please place an outlet on the wall.");
  assert.equal(assessUnsupportedIntent("Please place an outlet on the wall."), null);
  assert(outlet);
  assert.deepEqual(answerBuildQuestion(project, outlet, []).link?.action, { kind: "electrical-rough-in", placeOutlet: true });
  const route = buildQuestion('Review cable route "Counter feed"');
  assert(route);
  const answer = answerBuildQuestion({ ...project, electricalRoughIn: layout }, route, []);
  assert.deepEqual(answer.link?.action, { kind: "electrical-rough-in", routeId: layout.routes[0].id });
  assert(answer.rows?.some(({ title }) => /penetration/.test(title)));
  assert(assessUnsupportedIntent("Place an outlet and size the circuit breaker.")?.primary);
  assert(assessUnsupportedIntent("Plan electrical service wiring.")?.primary);
  assert.equal(buildQuestion('Review cable route "Counter feed" and size the breaker'), null);
});
