import { addFastenerLocation, makeFastenerPlan, saveFastenerPlan } from "../../src/fastenings";
import { captureFastenerReference } from "../../src/fastenerReferences";
import type { FastenerPlan } from "../../src/fasteningSchema";
import { blank, part, type V3 } from "../../src/model";
import { ensurePartLabels } from "../../src/partLabels";
import { saveSdwsStrength } from "../../src/sdwsStrength";
import type { SdwsStrengthInput } from "../../src/sdwsStrengthSchema";

export const staggeredSdwsPoints: [number, number][] = [
  [-3, -1.625], [0, -1.625], [-3, 0.5], [0, 0.5], [-2.5625, 0.9375], [0.4375, 0.9375],
];

export function sdwsStrengthFixture(productId: FastenerPlan["productId"] = "simpson-sdws16300qr150", sideIn = 1.5, crossGrain = false) {
  const empty = blank("SDWS face joint");
  const head = { ...part("Side member", sideIn === 2 ? "post" : "two-six", [24, sideIn === 2 ? 3.5 : 5.5, sideIn],
    [0, 4, 0], empty.steps[0].id, "Joint"), stockLengthAxis: 0 as const };
  const receiver = { ...part("Main member", "two-six", [24, 5.5, 1.5], [0, 4, -(sideIn + 1.5) / 2], empty.steps[0].id, "Joint"),
    stockLengthAxis: 0 as const, rotation: [0, 0, crossGrain ? Math.PI / 2 : 0] as V3 };
  const project = ensurePartLabels({ ...empty, pieces: [head, receiver] });
  const plan = addFastenerLocation(makeFastenerPlan(project, head.id, receiver.id, { productId }));
  plan.locations[0].entranceLocal = [0, 0, sideIn / 2];
  plan.locations[0].driveLocal = [0, 0, -1];
  plan.measurements = { surfaceToTipDepth: productId === "simpson-sdws16212qr50" ? 2.4 : 2.9,
    pilotDiameter: null, pilotDepth: null, basis: "Synthetic flush seated tip for the software checks", measuredAt: "2026-11-20T08:00:00Z" };
  const input: SdwsStrengthInput = { woodGroup: "DFL", wetService: true, lateralFactor: 1, withdrawalFactor: 1, threadPenetrationIn: 1.1,
    cases: [{ name: "Concurrent service case", lateralDirection: "parallel", lateralLbf: 60, withdrawalLbf: 40 }],
    source: "Synthetic wood, seating and loads for the software comparison" };
  return { project: saveFastenerPlan(project, plan), head, receiver, plan, input };
}

export function sdwsGroupFixture(points: [number, number][] = [[-2, -0.75], [2, -0.75], [-2, 0.75], [2, 0.75]], crossGrain = false) {
  const fixture = sdwsStrengthFixture("simpson-sdws16300qr150", 1.5, crossGrain);
  let plan = fixture.plan;
  for (const _point of points.slice(1)) plan = addFastenerLocation(plan);
  plan = { ...plan, locations: plan.locations.map((location, i) => ({
    ...location, entranceLocal: [...points[i], 0.75], driveLocal: [0, 0, -1],
  })) };
  const input: SdwsStrengthInput = { ...fixture.input,
    group: { distribution: "equal", source: "Synthetic centered load and local wood stress design" },
    cases: [{ ...fixture.input.cases[0], lateralLbf: 240, withdrawalLbf: 160, woodAllowableLbf: 300 }],
  };
  return { ...fixture, project: saveFastenerPlan(fixture.project, plan), plan, input };
}

export function sdwsPryingAnchorFixture(anchorCount = 1) {
  const seed = sdwsGroupFixture([[4, -1], [8, -1], [4, 1], [8, 1]]);
  const receiver = { ...seed.receiver, size: [12, 5.5, 1.5] as V3, position: [6, 4, -1.5] as V3 };
  const support = { ...part("Tension anchor support", "two-six", [10, 5.5, 1.5], [-6, 4, -1.5], seed.project.steps[0].id, "Joint"), stockLengthAxis: 0 as const };
  const assembly = ensurePartLabels({ ...seed.project, pieces: [seed.head, receiver, support], fastenerPlans: [] });
  const plan = { ...seed.plan, receiver: captureFastenerReference(assembly, receiver) };
  const base = saveFastenerPlan(assembly, plan);
  let anchor = makeFastenerPlan(base, seed.head.id, support.id, { productId: plan.productId });
  const stations = anchorCount === 1 ? [-6] : [-7.25, -4.75];
  for (const x of stations) {
    anchor = addFastenerLocation(anchor);
    anchor.locations[anchor.locations.length - 1].entranceLocal = [x, 0, 0.75];
    anchor.locations[anchor.locations.length - 1].driveLocal = [0, 0, -1];
  }
  anchor = { ...anchor, measurements: plan.measurements };
  const name = "Independent axial tie";
  const anchorInput: SdwsStrengthInput = { ...seed.input, group: anchorCount > 1 ? seed.input.group : undefined,
    cases: [{ name, lateralLbf: 0, withdrawalLbf: 12, lateralDirection: "parallel", ...(anchorCount > 1 && { woodAllowableLbf: 120 }) }],
    source: "Synthetic axial anchor installation and projected load line" };
  const project = saveSdwsStrength(saveFastenerPlan(base, anchor), anchor.id, anchorInput);
  return { ...seed, project, plan, receiver, support, anchor, anchorInput, name };
}

export function sdwsSharedAnchorFixture() {
  const seed = sdwsPryingAnchorFixture(2);
  const head = { ...seed.head, size: [60, 5.5, 1.5] as V3 };
  const sideSupport = { ...part("Second shear support", "two-six", [12, 5.5, 1.5], [20, 4, -1.5], seed.project.steps[0].id, "Joint"),
    stockLengthAxis: 0 as const };
  const assembly = ensurePartLabels({ ...seed.project, pieces: [head, seed.receiver, seed.support, sideSupport], fastenerPlans: [] });
  const headRef = captureFastenerReference(assembly, head);
  const plan = { ...seed.plan, head: headRef };
  const anchor = { ...seed.anchor, head: headRef };
  const base = saveFastenerPlan(saveFastenerPlan(assembly, plan), anchor);
  const anchorInput = { ...seed.anchorInput, cases: [{ ...seed.anchorInput.cases[0], woodAllowableLbf: 35 }] };
  const tied = saveSdwsStrength(base, anchor.id, anchorInput);
  let other = makeFastenerPlan(tied, head.id, sideSupport.id, { productId: plan.productId });
  for (const [x, y] of [[18, -1], [22, -1], [18, 1], [22, 1]]) {
    other = addFastenerLocation(other);
    const mark = other.locations[other.locations.length - 1];
    mark.entranceLocal = [x, y, 0.75];
    mark.driveLocal = [0, 0, -1];
  }
  other = { ...other, measurements: plan.measurements };
  const ownerCase: SdwsStrengthInput["cases"][number] = {
    ...seed.input.cases[0], name: "Primary joint", lateralLbf: 80, withdrawalLbf: 0,
    eccentric: { offsetIn: [0, 0, 2], loadSense: "positive", inPlaneMomentAllowableLbfIn: 0,
      independentMomentAllowableLbfIn: 0, source: "Synthetic force line",
      pryingCouple: { tensionPoint: [-6, 4, -0.75], compressionPoint: [2, 4, -0.75], tensionAllowableLbf: 50, compressionAllowableLbf: 50,
        source: "Synthetic shared anchor and local bearing", tensionAnchor: { planId: anchor.id, caseName: seed.name } } },
  };
  const otherCase: SdwsStrengthInput["cases"][number] = {
    ...ownerCase, name: "Second joint", eccentric: { ...ownerCase.eccentric!, offsetIn: [0, 0, 5.5],
      pryingCouple: { ...ownerCase.eccentric!.pryingCouple!, compressionPoint: [16, 4, -0.75] } },
  };
  const project = saveSdwsStrength(saveFastenerPlan(tied, other), other.id, { ...seed.input, cases: [otherCase] });
  return { ...seed, project, head, plan, anchor, anchorInput, other, ownerCase, otherCase, sideSupport };
}

export function sdwsSharedBearingFixture() {
  const seed = sdwsSharedAnchorFixture();
  const head = { ...seed.head, size: [64, 5.5, 1.5] as V3 };
  const stop = { ...part("Shared compression stop", "two-six", [4, 2, 1.5], [29, 4, -1.5], seed.project.steps[0].id, "Joint"),
    stockLengthAxis: 0 as const };
  const assembly = ensurePartLabels({ ...seed.project, pieces: [head, seed.receiver, seed.sideSupport, stop], fastenerPlans: [] });
  const headRef = captureFastenerReference(assembly, head);
  const plan = { ...seed.plan, head: headRef };
  const other = { ...seed.other, head: headRef };
  const base = saveFastenerPlan(saveFastenerPlan(assembly, plan), other);
  const makeCase = (action: SdwsStrengthInput["cases"][number], x: number, force: number, supportPsi = 4.5) => ({
    ...action,
    eccentric: { ...action.eccentric!, offsetIn: [0, 0, (x + 6) * force / action.lateralLbf] as V3,
      pryingCouple: { ...action.eccentric!.pryingCouple!, tensionAnchor: undefined, compressionPoint: [x, 4, -0.75] as V3,
        compressionBearing: { supportId: stop.id, loadedPsi: 100, supportPsi }, source: "Synthetic shared compression stop design" } },
  });
  const ownerCase = makeCase(seed.ownerCase, 28.6, 20);
  const otherCase = makeCase(seed.otherCase, 29.4, 20);
  const project = saveSdwsStrength(base, other.id, { ...seed.input, cases: [otherCase] });
  return { ...seed, project, plan, other, head, stop, ownerCase, otherCase, makeCase };
}

export function sdwsReviewedSharedBearingFixture() {
  const fixture = sdwsSharedBearingFixture();
  const { project, plan, other, input, makeCase, ownerCase, otherCase } = fixture;
  const peer = saveSdwsStrength(project, other.id, { ...input, cases: [makeCase(otherCase, 29.4, 20, 6)] });
  return { ...fixture, project: saveSdwsStrength(peer, plan.id, { ...input, cases: [makeCase(ownerCase, 28.6, 20, 6)] }) };
}
