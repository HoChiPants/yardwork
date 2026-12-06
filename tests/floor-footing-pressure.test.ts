import assert from "node:assert/strict";
import { test } from "node:test";
import { rectangularFootingPressure } from "../src/floorFootingPressure";

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7 * Math.max(1, Math.abs(expected)),
  `Expected ${expected}, received ${actual}`);

test("signed biaxial moments produce the gross full-contact corner pressures on a rectangle", () => {
  const result = rectangularFootingPressure(24, 48, 4400, 2640, -10560);
  assert.equal(result.status, "full-contact");
  if (result.status !== "full-contact") return;
  assert.equal(result.contactFraction, 1);
  assert.deepEqual(result.eccentricityIn, [0.6, -2.4]);
  [632.5, 797.5, 467.5, 302.5].forEach((expected, index) => close(result.cornerPsf[index], expected));
  close(result.peakPsf, 797.5);
  const atKern = rectangularFootingPressure(24, 24, 3600, 14400, 0);
  assert.equal(atKern.status, "full-contact");
  if (atKern.status === "full-contact") close(atKern.cornerPsf[0], 0);
});

test("uniaxial contact loss produces the classical triangular pressure block", () => {
  const result = rectangularFootingPressure(24, 48, 3600, -21600, 0);
  assert.equal(result.status, "partial-contact");
  if (result.status !== "partial-contact") return;
  close(result.contactFraction, 3 / 4);
  close(result.peakPsf, 1200);
  [1200, 0, 0, 1200].forEach((expected, index) => close(result.cornerPsf[index], expected));
});

test("biaxial contact loss recovers the area and pressure of a triangular corner wedge", () => {
  // In normalized coordinates the loaded wedge has side lengths 1 and 1/2.
  // Its pressure-weighted centroid is one quarter of each side from the high corner.
  const result = rectangularFootingPressure(24, 48, 3600, 32400, -75600);
  assert.equal(result.status, "partial-contact");
  if (result.status !== "partial-contact") return;
  close(result.contactFraction, 1 / 16);
  close(result.peakPsf, 21600);
  [0, 21600, 0, 0].forEach((expected, index) => close(result.cornerPsf[index], expected));
});

test("biaxial contact loss recovers a trapezoid and a five-corner contact patch", () => {
  // For p = x + y/2, integrate x from -y/2 to 1, then y from -1 to 1.
  const trapezoid = rectangularFootingPressure(24, 24, 975, 7200, 3600);
  assert.equal(trapezoid.status, "partial-contact");
  if (trapezoid.status !== "partial-contact") return;
  close(trapezoid.contactFraction, 1 / 2);
  [0, 450, 1350, 0].forEach((expected, index) => close(trapezoid.cornerPsf[index], expected));

  // For p = 1 + x + y, removing the negative corner wedge adds 1/6 to
  // the signed force integral and subtracts 1/8 from each signed moment integral.
  const pentagon = rectangularFootingPressure(24, 24, 750, 2610, 2610);
  assert.equal(pentagon.status, "partial-contact");
  if (pentagon.status !== "partial-contact") return;
  close(pentagon.contactFraction, 7 / 8);
  [0, 180, 540, 180].forEach((expected, index) => close(pentagon.cornerPsf[index], expected));
});

test("a compression-only soil reaction cannot balance a resultant at or beyond the edge", () => {
  assert.equal(rectangularFootingPressure(24, 48, 3600, 43200, 0).status, "outside-footprint");
  assert.equal(rectangularFootingPressure(24, 48, 3600, 0, -86401).status, "outside-footprint");
  assert.equal(rectangularFootingPressure(24, 48, 0, 0, 0).status, "unresolved");
});
