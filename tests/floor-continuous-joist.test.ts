import assert from "node:assert/strict";
import { test } from "node:test";
import { continuousJoistDemand, continuousJoistPatterns, floorJoistDemand } from "../src/floorJoistLoads";
import { addPartitionReactions, elasticPointLoadEffects, joistMemberDemand, type JoistBearingStations } from "../src/floorJoistElastic";
import { continuousBeamEffects } from "../src/floorContinuousBeam";
import { floorBeamLiveDeflection, receiverEffectsNeedUplift, receiverPointLoadEffects } from "../src/floorBeamAnalysis";

const loading = { livePsf: 12, deadPsf: 0, widthIn: 12, basis: "Unit line load on loaded spans" };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8,
  `Expected ${expected}, received ${actual}`);

test("a simple beam preserves the signed extrema of a ranged incoming uplift reaction", () => {
  const effects = receiverPointLoadEffects(0, 10, [{ station: 3, stationRange: [2, 4], force: -20, minimumForce: -50 }]);
  near(effects.nearForce, -12);
  near(effects.farForce, -4);
  near(effects.bounds!.nearMin, -40);
  near(effects.bounds!.farMin, -20);
  near(effects.peakShear, 40);
  near(effects.peakMoment, 10);
  assert.equal(receiverEffectsNeedUplift(effects), true);
  const deflection = floorBeamLiveDeflection(0, 120, [{ station: 60, force: -20, minimumForce: -50 }], 1e8);
  near(deflection, 50 * 120 ** 3 / (48 * 1e8));
});

test("equal continuous spans reproduce the closed-form uniform and one-sided load cases", () => {
  const [dead, both, start, far] = continuousJoistPatterns(240, [0, 120, 240], loading);
  dead.reactions.forEach((reaction) => near(reaction, 0));
  both.reactions.forEach((reaction, index) => near(reaction, [45, 150, 45][index]));
  start.reactions.forEach((reaction, index) => near(reaction, [52.5, 75, -7.5][index]));
  far.reactions.forEach((reaction, index) => near(reaction, [-7.5, 75, 52.5][index]));
  near(both.middleMoment, -150);
  near(both.peakMoment, 150);
  near(start.middleMoment, -75);
  near(start.peakMoment, 52.5 ** 2 / 24);
});

test("unequal spans satisfy the three-moment equation and split the uniform load at the interior seat", () => {
  const [, both] = continuousJoistPatterns(200, [0, 80, 200], loading);
  const middleMoment = -(80 ** 3 + 120 ** 3) / (8 * (80 + 120));
  const start = 80 / 2 + middleMoment / 80;
  const far = 120 / 2 + middleMoment / 120;
  near(both.middleMoment * 12, middleMoment);
  both.reactions.forEach((reaction, index) => near(reaction, [start, 200 - start - far, far][index]));
});

test("each live-load pattern balances force and moment with unequal spans and seat offsets", () => {
  const length = 190;
  const stations = [0.75, 64, 188.5] as [number, number, number];
  const loads = [[0.5, 0.5], [1.5, 1.5], [1.5, 0.5], [0.5, 1.5]];
  const patterns = continuousJoistPatterns(length, stations, { ...loading, deadPsf: 6 });
  patterns.forEach(({ reactions }, index) => {
    const [left, right] = loads[index];
    const a = left * stations[1], b = right * (length - stations[1]);
    near(reactions.reduce((sum, reaction) => sum + reaction, 0), a + b);
    near(reactions.reduce((sum, reaction, i) => sum + reaction * stations[i], 0),
      a * stations[1] / 2 + b * (stations[1] + length) / 2);
    const [start, center, end] = stations;
    const mirror = continuousJoistPatterns(length, [length - end, length - center, length - start], { ...loading, deadPsf: 6 });
    reactions.forEach((reaction, i) => near(reaction, mirror[[0, 1, 3, 2][index]].reactions[2 - i]));
  });
});

test("elastic joist response matches the simply supported uniform-load solution", () => {
  const length = 120;
  const response = joistMemberDemand(length, [0, length], loading);
  near(response.positive.value, length ** 2 / 8);
  near(response.negative.value, 0);
  near(response.shear.value, length / 2);
  near(response.liveDeflection[0].value, 5 * length ** 4 / 384);
  assert.equal(joistMemberDemand(length, [0, length], { ...loading, deadPsf: 12, livePsf: 0 }).liveDeflection.length, 0);
});

test("continuous response checks sagging, hogging and both patterned live-deflection spans independently", () => {
  const length = 120;
  const response = joistMemberDemand(2 * length, [0, length, 2 * length], loading);
  near(response.positive.value, (7 * length / 16) ** 2 / 2);
  assert.match(response.positive.pattern, /Dead plus live on (start|far) span/);
  near(response.negative.value, length ** 2 / 8);
  near(response.shear.value, 5 * length / 8);
  // The loaded span's closed-form slope has its interior root at 21t² - 16t³ - 3 = 0.
  let low = 0, high = 0.6;
  for (let i = 0; i < 55; i++) {
    const t = (low + high) / 2;
    if (21 * t ** 2 - 16 * t ** 3 < 3) low = t;
    else high = t;
  }
  const t = (low + high) / 2;
  const expected = length ** 4 * (t / 32 - 7 * t ** 3 / 96 + t ** 4 / 24);
  near(response.liveDeflection[0].value, expected);
  near(response.liveDeflection[1].value, expected);
  assert.deepEqual(response.liveDeflection.map(({ pattern }) => pattern), ["Live on start span", "Live on far span"]);
});

test("bearing wall point loads give the simple-span center-load solution for strength and deflection", () => {
  const result = joistMemberDemand(120, [0, 120], { ...loading, deadPsf: 0, livePsf: 0 },
    [{ wallId: "wall", station: 60, deadLbf: 0, liveLbf: 240 }]);
  near(result.positive.value, 240 * 120 / 4);
  near(result.shear.value, 120);
  near(result.liveDeflection[0].value, 240 * 120 ** 3 / 48);
});

test("a continuous joist under an off-center wall load matches the three-moment solution", () => {
  const result = joistMemberDemand(200, [0, 100, 200], { ...loading, deadPsf: 0, livePsf: 0 },
    [{ wallId: "wall", station: 50, deadLbf: 320, liveLbf: 0 }]);
  near(result.positive.value, 6500);
  near(result.negative.value, 3000);
  near(result.shear.value, 190);
});

test("coincident opposite backing live forces still produce their individual extreme bending and deflection", () => {
  const result = joistMemberDemand(96, [0, 96], { ...loading, livePsf: 0 }, [
    { backingBlockId: "down", station: 48, deadLbf: 0, liveLbf: 120 },
    { backingBlockId: "up", station: 48, deadLbf: 0, liveLbf: -120 },
  ]);
  near(result.positive.value, 120 * 96 / 4);
  near(result.negative.value, 120 * 96 / 4);
  near(result.shear.value, 60);
  near(result.liveDeflection[0].value, 120 * 96 ** 3 / 48);
  assert.match(result.positive.pattern, /backing live on 1 of 2 blocks/);
});

test("many independent blocks at one station yield the signed sum rather than exponential combinations", () => {
  const result = joistMemberDemand(96, [0, 96], { ...loading, livePsf: 0 },
    Array.from({ length: 64 }, (_, i) => ({ backingBlockId: String(i), station: 48, deadLbf: 0, liveLbf: i % 2 ? -1 : 1 })));
  near(result.positive.value, 32 * 96 / 4);
  near(result.negative.value, 32 * 96 / 4);
  near(result.liveDeflection[0].value, 32 * 96 ** 3 / 48);
  assert.match(result.positive.pattern, /backing live on 32 of 64 blocks/);
});

test("governing backing patterns match an exhaustive independent-block search on one and two spans", () => {
  const load = { ...loading, deadPsf: 7, livePsf: 0 };
  const points = [
    { backingBlockId: "a", station: 14, deadLbf: 12, liveLbf: 120 },
    { backingBlockId: "a", station: 103, deadLbf: 3, liveLbf: -180 },
    { backingBlockId: "b", station: 44, deadLbf: 8, liveLbf: -105 },
    { backingBlockId: "c", station: 66, deadLbf: 0, liveLbf: 92 },
    { backingBlockId: "d", station: 119.5, deadLbf: 0, liveLbf: -67 },
    { backingBlockId: "e", station: 0.5, deadLbf: 6, liveLbf: 24 },
  ];
  const blockIds = [...new Set(points.map(({ backingBlockId }) => backingBlockId))];
  const seatOptions: JoistBearingStations[] = [[1.75, 118], [1.75, 41, 118]];
  const seat = (station: number) => ({ kind: "wood-seat" as const, station, supportId: String(station), area: 6 });
  for (const seats of seatOptions) {
    const model = seats.length === 2 ? floorJoistDemand(120, seat(seats[0]), seat(seats[1]), load)
      : continuousJoistDemand(120, [seat(seats[0]), seat(seats[1]), seat(seats[2])], load);
    const reactions = addPartitionReactions(120, model, load, points);
    const demand = joistMemberDemand(120, seats, load, points);
    const trials = Array.from({ length: 2 ** blockIds.length }, (_, mask) => {
      const live = points.map(({ backingBlockId, station, liveLbf }) => ({
        station, force: mask & (1 << blockIds.indexOf(backingBlockId)) ? liveLbf : 0,
      }));
      const strength = elasticPointLoadEffects(120, seats, live.map((point, i) => ({ ...point, force: point.force + points[i].deadLbf })),
        load.deadPsf * load.widthIn / 144);
      return { strength, deflections: elasticPointLoadEffects(120, seats, live, 0).deflections };
    });
    for (const key of ["positive", "negative", "shear"] as const) {
      near(demand[key].value, Math.max(...trials.map(({ strength }) => strength[key])));
    }
    demand.liveDeflection.forEach(({ value }, i) => near(value, Math.max(...trials.map(({ deflections }) => deflections[i]))));
    reactions.ends.forEach(({ force, minimumForce }, i) => {
      const forces = trials.map(({ strength }) => strength.reactions[i]);
      near(force, Math.max(...forces));
      near(minimumForce!, Math.min(...forces));
      near(reactions.ends[i].deadForce!, forces[0]);
    });
  }
});

test("a partial-length line load gives the symmetric simple-span bending and deflection solution", () => {
  const result = joistMemberDemand(120, [0, 120], { ...loading, livePsf: 0, deadPsf: 0 }, [],
    [{ wallId: "wall", start: 30, end: 90, deadPlf: 0, livePlf: 24 }]);
  near(result.shear.value, 60);
  near(result.positive.value, 2700);
  const driftAt120 = 60 * 120 ** 3 / 6 - 2 * (90 ** 4 - 30 ** 4) / 24;
  const driftAt60 = 60 * 60 ** 3 / 6 - 2 * 30 ** 4 / 24;
  near(result.liveDeflection[0].value, Math.abs(driftAt60 - driftAt120 / 2));
});

test("a full-length wall line load on two spans reproduces the closed-form continuous solution", () => {
  const result = joistMemberDemand(240, [0, 120, 240], { ...loading, livePsf: 0, deadPsf: 0 }, [],
    [{ wallId: "wall", start: 0, end: 240, deadPlf: 12, livePlf: 0 }]);
  near(result.positive.value, 45 ** 2 / 2);
  near(result.negative.value, 1800);
  near(result.shear.value, 75);
});

test("a receiving beam transfers point loads and member self-weight across both spans", () => {
  const seats = [0, 100, 200] as [number, number, number];
  const onlyPoint = continuousBeamEffects(200, seats, [{ station: 50, force: 320 }]);
  onlyPoint.reactions.forEach(({ force, minimumForce }, i) => {
    near(force, [130, 220, -30][i]);
    near(minimumForce, force);
  });
  near(onlyPoint.positive, 6500);
  near(onlyPoint.negative, 3000);
  near(onlyPoint.shear, 190);
  const both = continuousBeamEffects(200, seats, [{ station: 50, force: 320 }, { station: 150, force: 320 }], 12);
  both.reactions.forEach(({ force }, i) => near(force, [137.5, 565, 137.5][i]));
  near(both.negative, 7250);
  near(both.deflections[0], both.deflections[1]);
});

test("continuous receiving beam bounds include moving and varying reactions across its seats", () => {
  const seats = [8, 61, 151] as [number, number, number];
  const fixed = { station: 108, force: 140, minimumForce: 30 };
  const moving = { station: 50, stationRange: [0, 100] as [number, number], force: 180, minimumForce: 60 };
  const bounds = continuousBeamEffects(163, seats, [fixed, moving], 16);
  assert.ok(bounds.bounded);
  for (let station = 0; station <= 100; station += 2) {
    for (const force of [60, 120, 180]) for (const other of [30, 140]) {
      const actual = continuousBeamEffects(163, seats, [{ station, force }, { station: fixed.station, force: other }], 16);
      actual.reactions.forEach(({ force: load }, index) => {
        assert.ok(load <= bounds.reactions[index].force + 1e-8);
        assert.ok(load >= bounds.reactions[index].minimumForce - 1e-8);
      });
      for (const metric of ["positive", "negative", "shear"] as const)
        assert.ok(actual[metric] <= bounds[metric] + 1e-8);
      actual.deflections.forEach((value, index) => assert.ok(value <= bounds.deflections[index] + 1e-8));
    }
  }
});
