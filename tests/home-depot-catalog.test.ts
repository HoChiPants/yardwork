import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openHomeDepotCatalog } from "../server/homeDepotCatalogDb";
import { browseHomeDepotInStorePurchases, browseHomeDepotStore, compareHomeDepotStoreChecks, productDetailsWriter, purchasePolicyWriter, readHomeDepotCatalogCoverage, searchHomeDepotCatalog, storeObservationWriter, storeProductWriter } from "../server/homeDepotCatalog";
import { homeDepotStoreLocationWriter, searchHomeDepotStores } from "../server/homeDepotStoreDirectory";
import { importSitemapShard, openSitemapRun, productSitemapShards } from "../server/homeDepotSitemap";
import { homeDepotProductDetails, homeDepotPurchasePolicy, homeDepotStockObservation, homeDepotStoreLocation, homeDepotStoreProduct } from "../src/homeDepotCatalogSchema";
import { homeDepotReferencesMarkdown } from "../src/homeDepotReferences";
import { concreteBagCount } from "../src/HomeDepotConcreteBagEstimate";
import { homeDepotTitleDetails } from "../src/homeDepotTitleDetails";
import { homeDepotCaseCoverage } from "../src/homeDepotCaseCoverage";
import { homeDepotPackSize } from "../src/HomeDepotPackEstimate";
import { wholePurchaseUnits } from "../src/wholePurchaseUnits";
import { homeDepotShutterSize } from "../src/HomeDepotShutterComparison";
import { homeDepotRugFit, homeDepotRugSize } from "../src/HomeDepotRugFit";
import { compareBarnDoorCoverage, homeDepotBarnDoorSize } from "../src/HomeDepotBarnDoorFit";
import { homeDepotWindowTreatmentWidths } from "../src/HomeDepotWindowTreatmentFit";
import { homeDepotBeamLength } from "../src/HomeDepotBeamLength";
import { compareMillworkSize, homeDepotGableDimensions, homeDepotHomeRootsClearance, homeDepotMedallionDimensions, homeDepotMedallionFootprint,
  homeDepotMillworkClearance, homeDepotVanitySize, homeDepotWallAccessoryDimensions } from "../src/HomeDepotMillworkSizing";
import { savedHomeDepotDoorOpening } from "../src/homeDepotDoorOpening";
import { savedHomeDepotDrainPipe } from "../src/homeDepotDrainPipe";
import { compareShowerOpening, homeDepotShowerOpening } from "../src/HomeDepotShowerOpening";
import { compareClosetWallWidth, homeDepotClosetWallSpan } from "../src/HomeDepotClosetWidth";
import { estimateFenceScreenPanels, homeDepotFenceScreenLength } from "../src/HomeDepotFenceScreenEstimate";
import { homeDepotFilterActualSize } from "../src/HomeDepotFilterSizing";
import { compareFaucetMounting, homeDepotFaucetMounting } from "../src/HomeDepotFaucetMounting";
import { comparePocketDoorFrame, homeDepotPocketDoorFrame } from "../src/HomeDepotPocketDoorFit";
import { blank, projectSchema } from "../src/model";

const shard = "https://www.homedepot.com/sitemap/P/PIPs/PIP/PIP-0.xml";
const productUrl = "https://www.homedepot.com/p/white-panel/123456789";
const evidence = { provider: "Fixture", url: productUrl, observedAt: "2026-11-28T20:00:00.000Z" };
const product = {
  internetNumber: "123456789", url: productUrl, name: "White panel", storeSku: "001234", model: "WP-66",
  upc: "026508309100",
  specifications: [{ group: "Dimensions", name: "Actual thickness", value: "0.71 in" }],
  sources: [evidence],
};

test("millwork comparisons use distinct sourced frame, rough opening and canopy dimensions", () => {
  const group = "Gable vent sizing";
  const dimensions = [
    { group, name: "Overall frame width", value: "27 in." },
    { group, name: "Overall frame height", value: "39 in." },
    { group, name: "Published rough opening width", value: "22 in." },
    { group, name: "Published rough opening height", value: "34 in." },
  ];
  const vent = { ...product, brand: "Ekena Millwork", specifications: dimensions };
  const expectedFrame = { width: 27, height: 39 };
  assert.deepEqual(homeDepotGableDimensions(vent),
    { frame: expectedFrame, roughOpening: { width: 22, height: 34 } });
  assert.deepEqual(homeDepotGableDimensions({ ...vent, specifications: dimensions.slice(0, 2) }),
    { frame: expectedFrame, roughOpening: undefined });
  assert.deepEqual(homeDepotGableDimensions({ ...vent, specifications: [...dimensions, { ...dimensions[2], value: "25 in." }] }),
    { frame: expectedFrame, roughOpening: undefined });
  assert.equal(compareMillworkSize(22, 22), "matches");
  assert.equal(compareMillworkSize(33.5, 34), "0.5 in. smaller");
  assert.equal(compareMillworkSize(27.375, 27), "0.375 in. larger");
  assert.equal(compareMillworkSize(0, 27), undefined);
  const medallionSize = [
    { group: "Ceiling medallion sizing", name: "Listed canopy diameter", value: "8.25 in." },
    { group: "Ceiling medallion sizing", name: "Inside diameter", value: "4 in." },
  ];
  assert.deepEqual(homeDepotMedallionDimensions({ ...vent, specifications: medallionSize }), { canopy: 8.25, bore: 4 });
  assert.equal(homeDepotMedallionDimensions({ ...vent, specifications: medallionSize.slice(1) }), undefined);
});

test("pack estimates use matching retailer title and specification counts for a single item", () => {
  const source = { ...evidence, provider: "Home Depot product specification table", url: `${productUrl}?variant=black` };
  const quantity = { group: "Details", name: "Package Quantity", value: "25" };
  const screws = { ...product, name: "Black exterior lag screw (25-Pack)", sources: [source], specifications: [quantity] };
  assert.deepEqual(homeDepotPackSize(screws), { pieces: 25, source });
  assert.equal(homeDepotPackSize({ ...screws, name: "Fastener assortment (25-Pack)" }), undefined);
  assert.equal(homeDepotPackSize({ ...screws, name: "Black exterior lag screw (15-Pack)" }), undefined);
  assert.equal(homeDepotPackSize({ ...screws, name: "Black exterior lag screw" }), undefined);
  assert.equal(homeDepotPackSize({ ...screws, specifications: [] }), undefined);
  assert.equal(homeDepotPackSize({ ...screws, specifications: [quantity, { ...quantity, value: "50" }] }), undefined);
  assert.equal(homeDepotPackSize({ ...screws, sources: [{ ...source, url: "https://www.homedepot.com/p/123456788" }] }), undefined);
});

test("gravity drain uses the verified outside diameter of the exact saved DWV pipe", () => {
  const group = "Verified pipe dimensions";
  const specifications = [
    { group, name: "Pipe service", value: "DWV" },
    { group, name: "Nominal pipe size", value: "3 in." },
    { group, name: "Pipe outside diameter", value: "3.5 in." },
  ];
  const reference = { internetNumber: product.internetNumber, name: product.name, url: product.url,
    product: { ...product, brand: "Charlotte Pipe", specifications } };
  assert.deepEqual(savedHomeDepotDrainPipe(reference), {
    internetNumber: product.internetNumber, name: product.name, url: product.url,
    size: "3 in. PVC Schedule 40", outsideDiameter: 3.5,
  });
  for (const rejected of [
    specifications.slice(0, 2),
    [{ ...specifications[0], value: "Pressure" }, ...specifications.slice(1)],
    [...specifications, { ...specifications[2], group: "Retailer specification table", value: "3 in." }],
  ]) {
    assert.equal(savedHomeDepotDrainPipe({ ...reference, product: { ...reference.product, specifications: rejected } }), undefined);
  }
});

test("shower measurements use the documented opening range and both threshold sources", () => {
  const group = "Finished opening";
  const specifications = [
    { group, name: "Width check", value: "Sliding range" },
    { group, name: "Minimum opening width", value: "48 in." },
    { group, name: "Maximum opening width", value: "52 in." },
    { group, name: "Product-page minimum threshold width", value: "2.125 in." },
    { group, name: "Installation manual minimum threshold width", value: "2 in." },
  ];
  const slider = homeDepotShowerOpening({ ...product, brand: "Glass Warehouse", specifications });
  assert.deepEqual(slider, { kind: "sliding", minimum: 48, maximum: 52, threshold: 2.125 });
  assert.ok(slider);
  assert.match(compareShowerOpening(slider, [48, 50, 52], 2) ?? "", /within.*0\.125 in\. narrower/);
  assert.match(compareShowerOpening(slider, [53, 50, 50], 2.125) ?? "", /outside.*meets/);
  assert.equal(compareShowerOpening(slider, [0, 50, 52], 2.125), undefined);
  assert.equal(homeDepotShowerOpening({ ...product, brand: "Glass Warehouse", specifications: [
    ...specifications, { ...specifications[1], group: "Conflicting retail listing", value: "49 in." },
  ] }), undefined);
});

test("shower opening estimates distinguish fixed-panel clearance from a hinge kit order width", () => {
  assert.match(compareShowerOpening({ kind: "fixed", width: 34, walkthrough: 24 }, [58, 57, 59], NaN) ?? "", /23 in\..*recommends at least 24/);
  assert.match(compareShowerOpening({ kind: "hinged", width: 60 }, [60, 60.25, 60.5], NaN) ?? "", /matches the narrowest/);
  assert.match(compareShowerOpening({ kind: "hinged", width: 60 }, [60, 59.75, 60], NaN) ?? "", /exceeds the narrowest opening by 0.25/);
  assert.match(compareShowerOpening({ kind: "hinged", width: 60 }, [60.5, 60.75, 61], NaN) ?? "", /Confirm this model's adjustment range/);
});

test("Aston opening checks use published width and threshold evidence", () => {
  const group = "Finished opening";
  const widths = [
    { group, name: "Minimum opening width", value: "56 in." },
    { group, name: "Maximum opening width", value: "60 in." },
  ];
  const slidingType = { group, name: "Width check", value: "Sliding width and flat threshold" };
  const curb = { group, name: "Published minimum flat threshold width", value: "3.0625 in." };
  const aston = { ...product, brand: "Aston" };
  const slider = homeDepotShowerOpening({ ...aston, specifications: [...widths, slidingType, curb] });
  assert.deepEqual(slider, { kind: "sliding", minimum: 56, maximum: 60, threshold: 3.0625 });
  assert.ok(slider);
  assert.match(compareShowerOpening(slider, [56, 59, 60], 3) ?? "", /within.*0\.0625 in\. narrower/);
  assert.equal(homeDepotShowerOpening({ ...aston, specifications: [...widths, slidingType] }), undefined);
  assert.equal(homeDepotShowerOpening({ ...aston, specifications: widths }), undefined);
  assert.equal(homeDepotShowerOpening({ ...aston, specifications: [...widths, slidingType, curb, { ...widths[1], value: "64 in." }] }), undefined);
  const hinged = homeDepotShowerOpening({ ...aston, specifications: [
    ...widths, { group, name: "Width check", value: "Hinged width range" },
  ] });
  assert.ok(hinged);
  assert.match(compareShowerOpening(hinged, [56, 60.25, 60], NaN) ?? "", /outside the published 56 in\. to 60 in\. range/);
});

test("DreamLine uses corroborated finished widths for a hinged door", () => {
  const dreamLine = { ...product, brand: "DreamLine", model: "D12306572-06" };
  const specifications = [
    { group: "Manufacturer drawing", name: "Walk-in opening width", value: "22 in." },
    { group: "Dimensions", name: "Listed minimum width", value: "35.5 in." },
    { group: "Dimensions", name: "Listed maximum width", value: "36 in." },
  ];
  assert.equal(homeDepotShowerOpening({ ...dreamLine, specifications }), undefined);
  const group = "Finished opening";
  const opening = homeDepotShowerOpening({ ...dreamLine, specifications: [
    ...specifications, { group, name: "Width check", value: "Hinged width range" },
    { group, name: "Minimum opening width", value: "35.5 in." },
    { group, name: "Maximum opening width", value: "36 in." },
  ] });
  assert.deepEqual(opening, { kind: "hinged-range", minimum: 35.5, maximum: 36 });
  assert.ok(opening);
  assert.match(compareShowerOpening(opening, [35.5, 35.75, 36], NaN) ?? "", /All three widths are within/);
  assert.match(compareShowerOpening(opening, [35.5, 36.0625, 36], NaN) ?? "", /outside the published/);
});

test("closet wall comparisons require an unambiguous straight layout and span", () => {
  const layout = { group: "Details", name: "Listed layout", value: "Tower unit" };
  const span = { group: "Closet wall comparison", name: "Listed straight wall span", value: "31.5 in." };
  const reviewedDepth = { group: "Retailer specification table", name: "Product depth", value: "15 in." };
  const closet = { ...product, brand: "VIA Closets", model: "VIA-1427-79X", specifications: [layout, span, reviewedDepth] };
  assert.equal(homeDepotClosetWallSpan(closet), 31.5);
  assert.equal(compareClosetWallWidth(31.5, "31.25"), "The wall is 0.25 in. narrower than the listed closet width.");
  assert.equal(compareClosetWallWidth(31.5, "31.5"), "The measured wall matches the listed closet width.");
  assert.equal(compareClosetWallWidth(31.5, "32"), "The measured wall is 0.5 in. wider than the listed closet width.");
  assert.equal(compareClosetWallWidth(31.5, ""), undefined);
  assert.equal(homeDepotClosetWallSpan({ ...closet, specifications: [{ ...layout, value: "L-shaped" }, span] }), undefined);
  assert.equal(homeDepotClosetWallSpan({ ...closet, specifications: [layout, span, { ...span, value: "32 in." }] }), undefined);
});

test("fence screen estimates use the listed length and charge overlap once per joint", () => {
  const type = { group: "Details", name: "Product type", value: "Fence privacy screen" };
  const length = { group: "Listed dimensions", name: "Listed screen length", value: "50 ft." };
  const specs = [type, length, { group: "Manufacturer dimensions", name: "Implied fabric height", value: "45 in." }];
  assert.equal(homeDepotFenceScreenLength({ ...product, specifications: specs }), 50);
  assert.equal(homeDepotFenceScreenLength({ ...product, specifications: [{ ...type, value: "Fence screen kit or trellis" }, length] }), undefined);
  assert.equal(homeDepotFenceScreenLength({ ...product, specifications: [type, length, { ...length, value: "49 ft." }] }), undefined);
  assert.equal(estimateFenceScreenPanels(99, 50, 0), 2);
  assert.equal(estimateFenceScreenPanels(99, 50, 12), 2);
  assert.equal(estimateFenceScreenPanels(99, 50, 18), 3);
  assert.equal(estimateFenceScreenPanels(50, 50, 18), 1);
  assert.equal(estimateFenceScreenPanels(0, 50, 0), undefined);
  assert.equal(estimateFenceScreenPanels(99, 50, 600), undefined);
});

test("HomeRoots rug comparisons keep nominal and published measurements distinct", () => {
  const type = { group: "Details", name: "Flooring Product Type", value: "Area Rug" };
  const nominal = [
    { group: "Retailer listed dimensions", name: "Listed rug width", value: "60 in." },
    { group: "Retailer listed dimensions", name: "Listed rug length", value: "96 in." },
  ];
  const rug = { ...product, brand: "HomeRoots", specifications: [type, ...nominal] };
  assert.deepEqual(homeDepotRugSize(rug), { width: 60, length: 96, nominal: true });
  assert.deepEqual(homeDepotRugSize({ ...rug, specifications: [type, ...nominal,
    { group: "Dimensions", name: "Product Width (in.)", value: "90 in." },
    { group: "Dimensions", name: "Product Length (in.)", value: "59.5 in." },
  ] }), { width: 90, length: 59.5 });
  assert.equal(homeDepotRugSize({ ...rug, specifications: [type, ...nominal,
    { group: "Manufacturer description", name: "Reported rug dimensions", value: "32 in. × 94 in." },
  ] }), undefined);
});

test("HomeRoots furniture comparisons use exact manufacturer axes", () => {
  const type = { group: "Details", name: "Product type", value: "Furniture" };
  const group = "Furniture dimensions";
  const sizes = [
    { group, name: "Published product width", value: "18.8 in." },
    { group, name: "Published product height", value: "24 in." },
    { group, name: "Published product depth", value: "15.8 in." },
  ];
  const furniture = { ...product, brand: "HomeRoots", specifications: [type, ...sizes] };
  assert.deepEqual(homeDepotHomeRootsClearance(furniture), {
    type: "Furniture", dimensions: { width: 18.8, height: 24, projection: 15.8 },
  });
  assert.equal(homeDepotHomeRootsClearance({ ...furniture, specifications: [type, ...sizes.slice(0, 2)] }), undefined);
  assert.equal(homeDepotHomeRootsClearance({ ...furniture, specifications: [type, ...sizes.map((size) => ({
    ...size, group: "Manufacturer description",
  }))] }), undefined);
});

test("faucet checks compare verified hole counts and mounting centers independently", () => {
  const group = "Faucet mounting";
  const specifications = [
    { group, name: "Mounting surface", value: "Deck" },
    { group, name: "Mounting hole counts", value: "3" },
    { group, name: "Minimum mounting-center spacing", value: "8 in." },
    { group, name: "Maximum mounting-center spacing", value: "16 in." },
  ];
  const faucet = { ...product, brand: "Kingston Brass" };
  const layout = homeDepotFaucetMounting({ ...faucet, specifications });
  assert.deepEqual(layout, { surface: "Deck", holeCounts: [3], spacing: { minimum: 8, maximum: 16 } });
  assert.ok(layout);
  assert.deepEqual(compareFaucetMounting(layout, "3", "16"), { holeCountMatches: true, difference: 0 });
  assert.deepEqual(compareFaucetMounting(layout, "0", "7.5"), { holeCountMatches: false, difference: -0.5 });
  assert.deepEqual(compareFaucetMounting(layout, "", "16.125"), { holeCountMatches: undefined, difference: 0.125 });
  assert.equal(homeDepotFaucetMounting({ ...faucet, specifications: [...specifications, { ...specifications[1], value: "4" }] }), undefined);
  const alternate = homeDepotFaucetMounting({ ...faucet, specifications: [
    specifications[0], { ...specifications[1], value: "1 or 3" }, ...specifications.slice(2),
  ] });
  assert.deepEqual(alternate, { surface: "Deck", holeCounts: [1, 3] });
  assert.ok(alternate);
  assert.deepEqual(compareFaucetMounting(alternate, "1", ""), { holeCountMatches: true });
});

test("wall accessory checks use drawing axes and preserve the difference between span and projection", () => {
  const group = "Verified wall accessory dimensions";
  const specifications = [
    { group: "Manufacturer dimensions table", name: "Table depth", value: "20.5 in." },
    { group, name: "Accessory wall projection", value: "5.02 in." },
    { group, name: "Accessory overall height", value: "35.2 in." },
    { group, name: "Horizontal accessory mounting centers", value: "30 in." },
  ];
  const accessory = { ...product, brand: "Allied Brass", specifications };
  assert.deepEqual(homeDepotWallAccessoryDimensions(accessory), { height: 35.2, projection: 5.02, horizontalCenters: 30 });
  assert.equal(homeDepotWallAccessoryDimensions({ ...accessory, specifications: specifications.slice(0, 1) }), undefined);
  assert.equal(homeDepotWallAccessoryDimensions({ ...accessory, brand: "Other brand" }), undefined);
  assert.deepEqual(homeDepotWallAccessoryDimensions({ ...accessory, specifications: [
    ...specifications, { ...specifications[1], group: "Retailer table", value: "4 in." },
  ] }), { height: 35.2, horizontalCenters: 30 });
});

test("pocket frame check uses one corroborated opening and independently checks wall thickness", () => {
  const group = "Verified pocket door frame";
  const specifications = [
    { group, name: "Pocket configuration", value: "Double" },
    { group, name: "Rough opening width", value: "114.5 in." },
    { group, name: "Rough opening height", value: "84.5 in." },
    { group, name: "Minimum wall thickness", value: "3.5 in." },
  ];
  const door = { ...product, brand: "ARK DESIGN" };
  const frame = homeDepotPocketDoorFrame({ ...door, specifications });
  assert.deepEqual(frame, { configuration: "Double", width: 114.5, height: 84.5, minimumWall: 3.5 });
  assert.ok(frame);
  assert.deepEqual(comparePocketDoorFrame(frame, "114", "84.5", "3.25"), { width: -0.5, height: 0, wall: -0.25 });
  assert.deepEqual(comparePocketDoorFrame(frame, "", "85", "4"), { width: undefined, height: 0.5, wall: 0.5 });
  assert.equal(homeDepotPocketDoorFrame({ ...door, specifications: specifications.slice(0, 3) }), undefined);
  assert.equal(homeDepotPocketDoorFrame({ ...door, specifications: [
    ...specifications, { ...specifications[1], group: "Retailer highlights", value: "114.25 in." },
  ] }), undefined);
});

test("doorway framing requires a published rectangular opening for the saved interior door", () => {
  const details = "Details";
  const group = "Verified retailer dimensions";
  const specifications = [
    { group: details, name: "Door installation", value: "Prehung interior" },
    { group, name: "Rough opening shape", value: "Rectangular" },
    { group, name: "Rough opening width", value: "38 in." },
    { group, name: "Rough opening height", value: "82 in." },
    { group: "Dimensions", name: "Listed nominal width", value: "36 in." },
  ];
  const reference = { internetNumber: product.internetNumber, name: product.name, url: product.url,
    product: { ...product, specifications } };
  assert.deepEqual(savedHomeDepotDoorOpening(reference), {
    width: 38, height: 82, internetNumber: product.internetNumber, url: product.url, label: product.model,
  });
  for (const rejected of [
    specifications.slice(3),
    specifications.filter((row) => row.name !== "Rough opening shape"),
    [{ ...specifications[0], value: "Prehung exterior" }, ...specifications.slice(1)],
    [...specifications, { ...specifications[2], group: "Retailer highlights", value: "38.375 in." }],
  ]) {
    assert.equal(savedHomeDepotDoorOpening({ ...reference, product: { ...product, specifications: rejected } }), null);
  }
});

test("decorative beam comparison uses the nominal length for an identified hollow profile", () => {
  const specifications = [
    { group: "Manufacturer family", name: "Profile", value: "Two-sided L-shaped cover" },
    { group: "Retailer variant", name: "Nominal length", value: "144 in." },
  ];
  assert.equal(homeDepotBeamLength({ ...product, specifications }), 144);
  assert.equal(homeDepotBeamLength({ ...product, specifications: [specifications[1]] }), undefined);
  assert.equal(homeDepotBeamLength({ ...product, specifications: [
    ...specifications, { ...specifications[1], value: "96 in." },
  ] }), undefined);
});

test("blind width comparison requires separate, unambiguous order and finished dimensions", () => {
  const specifications = [
    { group: "Details", name: "Window treatment type", value: "Cellular shade" },
    { group: "Dimensions", name: "Order width", value: "32.25 in." },
    { group: "Dimensions", name: "Finished treatment width", value: "32 in." },
  ];
  assert.deepEqual(homeDepotWindowTreatmentWidths({ ...product, specifications }), { orderWidth: 32.25, finishedWidth: 32 });
  assert.deepEqual(homeDepotWindowTreatmentWidths({ ...product, specifications: [
    ...specifications.slice(0, 2), { ...specifications[2], value: "32.25 in." },
  ] }), { orderWidth: 32.25, finishedWidth: 32.25 });
  assert.equal(homeDepotWindowTreatmentWidths({ ...product, specifications: specifications.slice(0, 2) }), undefined);
  assert.equal(homeDepotWindowTreatmentWidths({ ...product, specifications: [
    ...specifications, { ...specifications[2], value: "31.875 in." },
  ] }), undefined);
});

test("shade comparison reads sourced mount depths and accepts roller shades", () => {
  const specifications = [
    { group: "Details", name: "Window treatment type", value: "Roller shade" },
    { group: "Dimensions", name: "Order width", value: "32.25 in." },
    { group: "Dimensions", name: "Finished treatment width", value: "31.875 in." },
    { group: "Dimensions", name: "Minimum inside mount depth", value: "1.5 in." },
    { group: "Dimensions", name: "Listed flush mount depth", value: "2 in." },
  ];
  const widths = { orderWidth: 32.25, finishedWidth: 31.875 };
  assert.deepEqual(homeDepotWindowTreatmentWidths({ ...product, specifications }), {
    ...widths, mountDepth: { minimum: 1.5, flush: 2 },
  });
  assert.deepEqual(homeDepotWindowTreatmentWidths({ ...product, specifications: [
    ...specifications, { ...specifications[3], value: "1 in." },
  ] }), widths);
  assert.deepEqual(homeDepotWindowTreatmentWidths({ ...product, specifications: [
    ...specifications.slice(0, -1), { ...specifications[4], value: "1 in." },
  ] }), { ...widths, mountDepth: { minimum: 1.5 } });
});

test("medallion footprint keeps outside measurements separate from fixture canopy and center hole", () => {
  const group = "Ceiling medallion sizing";
  const spec = (name: string, value: string) => ({ group, name, value });
  const round = { ...product, brand: "Ekena Millwork", specifications: [
    spec("Outside diameter", "24 in."), spec("Projection", "1.25 in."),
    spec("Inside diameter", "3.625 in."), spec("Listed canopy diameter", "6.25 in."),
  ] };
  assert.deepEqual(homeDepotMedallionFootprint(round), { width: 24, height: 24, projection: 1.25 });
  assert.deepEqual(homeDepotMedallionDimensions(round), { canopy: 6.25, bore: 3.625 });
  const oblong = { ...round, specifications: [spec("Overall width", "25.25 in."),
    spec("Overall height", "17.25 in."), spec("Projection", "1.75 in.")] };
  assert.deepEqual(homeDepotMedallionFootprint(oblong), { width: 25.25, height: 17.25, projection: 1.75 });
  assert.equal(homeDepotMedallionFootprint({ ...oblong,
    specifications: [...oblong.specifications, spec("Outside diameter", "20 in.")] }), undefined);
  assert.equal(homeDepotMedallionFootprint({ ...round,
    specifications: [...round.specifications, spec("Overall width", "24 in.")] }), undefined);
  assert.equal(homeDepotMedallionFootprint({ ...round,
    specifications: round.specifications.filter((field) => field.name !== "Outside diameter") }), undefined);
});

test("air filter comparisons use the physical measurements and keep the nominal size for reference", () => {
  const group = "Air filter actual dimensions";
  const specifications = [
    { group, name: "Actual short side", value: "15.5 in." },
    { group, name: "Actual long side", value: "24.5 in." },
    { group, name: "Actual thickness", value: "3.625 in." },
    { group: "Dimensions", name: "Nominal filter size", value: "16 × 25 × 4 in." },
  ];
  const filter = { ...product, brand: "Filterbuy", specifications };
  assert.deepEqual(homeDepotFilterActualSize(filter), {
    nominal: "16 × 25 × 4 in.", actual: { short: 15.5, long: 24.5, thickness: 3.625 },
  });
  assert.equal(homeDepotFilterActualSize({ ...filter, specifications: specifications.slice(3) }), undefined);
  assert.equal(homeDepotFilterActualSize({ ...filter, specifications: [...specifications,
    { group: "Retailer title dimensions", name: "Actual thickness", value: "4 in." }] }), undefined);
});

test("vanity fit uses the published dimensions for the purchased configuration", () => {
  const fields = [
    { group: "Vanity configuration", name: "Type", value: "Vanity with countertop" },
    { group: "Vanity clearance", name: "Width", value: "60 in." },
    { group: "Vanity clearance", name: "Height", value: "35 in." },
    { group: "Vanity clearance", name: "Depth", value: "22 in." },
    { group: "Manufacturer dimensional specifications", name: "Cabinet Dimensions", value: '21-1/2"D x 59"W x 34-1/4"H' },
    { group: "Manufacturer dimensional specifications", name: "Mirror Dimensions", value: '1"D x 58"W x 33"H' },
  ];
  const vanity = { ...product, brand: "Wyndham Collection", specifications: fields };
  assert.deepEqual(homeDepotVanitySize(vanity), { width: 60, height: 35, depth: 22, type: "Vanity with countertop" });
  assert.equal(homeDepotVanitySize({ ...vanity, specifications: fields.filter((field) => field.name !== "Width") }), undefined);
  assert.equal(homeDepotVanitySize({ ...vanity, specifications: [...fields,
    { group: "Retailer title dimensions", name: "Width", value: "59 in." }] }), undefined);
});

test("millwork clearance requires distinct sourced width, height and projection dimensions", () => {
  const specifications = [
    { group: "Details", name: "Millwork profile", value: "Outlooker" },
    { group: "Millwork clearance", name: "Listed width", value: "8 in." },
    { group: "Millwork clearance", name: "Listed height", value: "24 in." },
    { group: "Millwork clearance", name: "Listed projection", value: "20 in." },
  ];
  const hardware = { ...product, brand: "Ekena Millwork" };
  assert.deepEqual(homeDepotMillworkClearance({ ...hardware, specifications }), {
    width: 8, height: 24, projection: 20,
  });
  assert.equal(homeDepotMillworkClearance({ ...hardware, specifications: specifications.slice(0, 3) }), undefined);
  assert.equal(homeDepotMillworkClearance({ ...hardware, specifications: [
    ...specifications, { ...specifications[3], value: "24 in." },
  ] }), undefined);
});

test("decorative eave checks use rafter length and the pediment's documented roof pitch", () => {
  const dimensions = [
    { group: "Millwork clearance", name: "Listed width", value: "36 in." },
    { group: "Millwork clearance", name: "Listed height", value: "10.5 in." },
    { group: "Millwork clearance", name: "Listed projection", value: "1 in." },
  ];
  const pitch = { group: "Millwork clearance", name: "Listed roof pitch", value: "7/12" };
  const base = { ...product, brand: "Ekena Millwork" };
  const pediment = { ...base, specifications: [
    { group: "Details", name: "Millwork profile", value: "Gable pediment" },
    ...dimensions,
    pitch,
  ] };
  assert.deepEqual(homeDepotMillworkClearance(pediment), {
    profile: "Gable pediment", width: 36, height: 10.5, projection: 1, roofPitch: 7,
  });
  assert.equal(homeDepotMillworkClearance({
    ...pediment, specifications: [...pediment.specifications, { ...pitch, value: "8/12" }],
  }), undefined);

  const rafter = { ...base, specifications: [
    { group: "Details", name: "Millwork profile", value: "Rafter tail" },
    { group: "Manufacturer family", name: "Use", value: "Decorative only" },
    { ...dimensions[0], value: "4 in." },
    { ...dimensions[1], value: "6 in." },
    { ...dimensions[2], name: "Listed length", value: "30 in." },
  ] };
  assert.deepEqual(homeDepotMillworkClearance(rafter), {
    profile: "Rafter tail", width: 4, height: 6, projection: 30,
  });
  assert.equal(homeDepotMillworkClearance({ ...rafter, specifications: rafter.specifications.slice(1) }), undefined);
});

test("single barn door coverage reads the leaf dimensions and compares the clear side wall", () => {
  const specifications = [
    { group: "Details", name: "Door installation", value: "Single sliding barn door kit" },
    { group: "Dimensions", name: "Nominal door width", value: "30 in." },
    { group: "Dimensions", name: "Nominal door height", value: "84 in." },
  ];
  assert.deepEqual(homeDepotBarnDoorSize({ ...product, specifications }), { width: 30, height: 84 });
  const published = [
    { group: "Dimensions", name: "Door slab width", value: "29.75 in." },
    { group: "Dimensions", name: "Door slab height", value: "83.23 in." },
  ];
  assert.deepEqual(homeDepotBarnDoorSize({ ...product, specifications: [...specifications, ...published] }), {
    width: 29.75, height: 83.23, published: true,
  });
  assert.equal(homeDepotBarnDoorSize({ ...product, specifications: [...specifications, published[0]] }), undefined);
  assert.equal(homeDepotBarnDoorSize({ ...product, specifications: [...specifications, ...published, published[0]] }), undefined);
  assert.equal(homeDepotBarnDoorSize({ ...product, specifications: [
    { ...specifications[0], value: "Double sliding barn door kit" }, ...specifications.slice(1),
  ] }), undefined);
  assert.equal(homeDepotBarnDoorSize({ ...product, specifications: [
    ...specifications, { ...specifications[1], value: "32 in." },
  ] }), undefined);
  assert.deepEqual(compareBarnDoorCoverage({ width: 30, height: 84 }, "28", "80", "27"), {
    extraWidth: 2, extraHeight: 4, extraWall: -3,
  });
  assert.deepEqual(compareBarnDoorCoverage({ width: 30, height: 84 }, "", "-2", "0"), {
    extraWidth: undefined, extraHeight: undefined, extraWall: -30,
  });
});

test("rug fit uses published inches and credits rotation only when both axes clear", () => {
  const size = { width: 27, length: 90 };
  const dimensions = [
    { group: "Dimensions", name: "Product Width (in.)", value: "27 in." },
    { group: "Dimensions", name: "Product Length (in.)", value: "90" },
  ];
  const specifications = [...dimensions, { group: "Details", name: "Flooring Product Type", value: "Area Rug" }];
  assert.deepEqual(homeDepotRugSize({ ...product, name: "2 ft. x 7 ft. Runner Rug", specifications }), size);
  assert.equal(homeDepotRugSize({ ...product, specifications: dimensions }), undefined);
  assert.equal(homeDepotRugSize({ ...product, specifications: [
    ...specifications, { group: "Dimensions", name: "Product Width", value: "24 in." },
  ] }), undefined);
  assert.deepEqual(homeDepotRugFit(size, { width: 31, length: 92 }), {
    fits: true, rotated: false, clearance: { width: 4, length: 2 },
  });
  assert.deepEqual(homeDepotRugFit(size, { width: 92, length: 31 }), {
    fits: true, rotated: true, clearance: { width: 2, length: 4 },
  });
  assert.deepEqual(homeDepotRugFit(size, { width: 24, length: 84 }), { fits: false });
  assert.equal(homeDepotRugFit(size, { width: 0, length: 84 }), undefined);
});

test("shutter comparisons require an explicit pair and unambiguous listed dimensions", () => {
  const specifications = [
    { group: "Retailer variant", name: "Purchase unit", value: "Pair of shutters" },
    { group: "Retailer variant", name: "Listed shutter width", value: "12 in." },
    { group: "Retailer variant", name: "Listed shutter height", value: "25 in." },
  ];
  assert.deepEqual(homeDepotShutterSize({ ...product, specifications }), { width: 12, height: 25 });
  assert.equal(homeDepotShutterSize({ ...product, specifications: specifications.slice(1) }), undefined);
  assert.equal(homeDepotShutterSize({ ...product, specifications: [
    ...specifications, { group: "Retailer variant", name: "Listed shutter width", value: "14 in." },
  ] }), undefined);
});

test("case estimates use the retailer's explicit square footage and survive project export", () => {
  const title = "Porcelain tile (15.6 sq. ft. / Case)";
  const tile = { ...product, name: title, specifications: [
    { group: "Packaging", name: "Coverage per case", value: "15.6 sq ft" },
  ] };
  assert.deepEqual(homeDepotCaseCoverage(tile), { squareFeet: 15.6, source: evidence });
  assert.equal(wholePurchaseUnits(100, 10, 15.6), 8);
  assert.equal(wholePurchaseUnits(31.2, 0, 15.6), 2);
  assert.equal(wholePurchaseUnits(15.6, 0, 15.6), 1);
  assert.equal(wholePurchaseUnits(0, 10, 15.6), undefined);
  const saved = projectSchema.parse({ ...blank(), homeDepotReferences: [{
    internetNumber: tile.internetNumber, name: tile.name, url: tile.url, product: tile,
  }] });
  assert.match(homeDepotReferencesMarkdown(saved.homeDepotReferences), /Coverage per case · 15\.6 sq ft/);
  const category = { ...evidence, provider: "Home Depot category page via Common Crawl", url: "https://www.homedepot.com/b/Flooring-Tile/N-5yc1vZar0y" };
  assert.equal(homeDepotCaseCoverage({ ...tile, sources: [category] }), undefined);
  assert.equal(homeDepotCaseCoverage({ ...tile, sources: [{ ...evidence, url: "https://example.com/tile" }] }), undefined);
  assert.equal(homeDepotCaseCoverage({ ...product, name: title }), undefined);
  assert.equal(homeDepotCaseCoverage({ ...product, name: "Porcelain tile 15 6 sq ft case" }), undefined);
  assert.equal(homeDepotCaseCoverage({ ...product, name: "Porcelain tile 15.6 sq ft per piece" }), undefined);
  assert.equal(homeDepotCaseCoverage({ ...tile, specifications: [
    { group: "Dimensions", name: "Coverage per Case", value: "12.50 sq ft" },
  ] }), undefined);
  assert.equal(homeDepotCaseCoverage({ ...tile, name: "Tile case", specifications: [
    { group: "Dimensions", name: "Square Feet per Case", value: "4.25" },
  ] })?.squareFeet, 4.25);
  assert.equal(homeDepotCaseCoverage({ ...tile, name: "Tile case", specifications: [
    { group: "Dimensions", name: "Case Coverage", value: "4.25" },
  ] }), undefined);
});

test("reviewed concrete bag yield keeps its evidence across a refresh of the same model", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-bag-source-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    const yieldSource = { ...evidence, url: "https://example.com/data-sheet.pdf" };
    const bagYield = { documentUrl: yieldSource.url, dryWeightLb: 80, cubicFeetPerBag: 0.6 };
    const bagSpec = { group: "Concrete bag", name: "Approximate mixed yield per bag", value: "0.6 cu ft" };
    const bag = { ...product, name: "Concrete mix", model: "BAG-80", bagYield, specifications: [bagSpec] };
    assert.throws(() => homeDepotProductDetails.parse(bag), /requires a model and the source data sheet/);
    assert.throws(() => homeDepotProductDetails.parse({ ...bag, bagYield: { ...bagYield, cubicFeetPerBag: 0 }, sources: [yieldSource] }));
    const write = productDetailsWriter(db);
    write(homeDepotProductDetails.parse({ ...bag, sources: [yieldSource] }));
    const refresh = { ...product, name: bag.name, model: "bag-80", sources: [{ ...evidence, observedAt: "2026-11-29T20:00:00.000Z" }] };
    write(homeDepotProductDetails.parse(refresh));
    const lookup = () => searchHomeDepotCatalog(db, { query: product.internetNumber, after: 0 }).listings[0]?.product;
    assert.deepEqual(lookup()?.bagYield, bagYield);
    assert.ok(lookup()?.sources.some(({ url }) => url === yieldSource.url));
    write(homeDepotProductDetails.parse({ ...refresh, model: "BAG-60" }));
    assert.equal(lookup()?.bagYield, undefined);
    assert.ok(!lookup()?.specifications.some(({ group }) => group === "Concrete bag"));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("concrete estimates round up whole bags from mixed volume and optional extra", () => {
  assert.equal(concreteBagCount(3, 0, 0.6), 5);
  assert.equal(concreteBagCount(3, 10, 0.6), 6);
  assert.equal(concreteBagCount(1.35, 0, 0.45), 3);
  assert.equal(concreteBagCount(0.01, 0, 0.375), 1);
  assert.equal(concreteBagCount(0, 0, 0.6), undefined);
  assert.equal(concreteBagCount(2, -3, 0.6), undefined);
  assert.equal(concreteBagCount(Infinity, 0, 0.6), undefined);
});

test("sitemap dimensions and package labels remain title evidence in saved builds", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-title-details-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  const url = "https://www.homedepot.com/p/Board-2-in-x-4-in-x-8-ft-2-Pack/123456789";
  const volumeUrl = "https://www.homedepot.com/p/Exterior-Coating-5-gal/123456790";
  assert.equal(homeDepotTitleDetails("Board-1-1-2-in-x-3-in-x-8-ft-0123"), undefined);
  assert.equal(homeDepotTitleDetails("Board-2-in-x-3-in-x-4-5-in-0123"), undefined);
  assert.equal(homeDepotTitleDetails("Board-2-in-x-4-in-and-3-in-x-6-in-2-Pack-and-3-Pack"), undefined);
  assert.equal(homeDepotTitleDetails("Potting-Mix-2-cu-ft")?.measurement, "2 cu ft");
  assert.equal(homeDepotTitleDetails("Container-1-5-gal"), undefined);
  assert.equal(homeDepotTitleDetails("Adjustable-4-in-to-8-in"), undefined);
  assert.equal(homeDepotTitleDetails("Coating-1-gal-or-5-gal"), undefined);
  try {
    const run = openSitemapRun(db, [shard]);
    importSitemapShard(db, run, shard, `<urlset><url><loc>${url}</loc></url><url><loc>${volumeUrl}</loc></url></urlset>`);
    const find = () => searchHomeDepotCatalog(db, { query: product.internetNumber, after: 0 }).listings[0];
    const listing = find();
    assert.deepEqual(listing.titleDetails, { dimensions: "2 in × 4 in × 8 ft", pack: "2-pack" });
    assert.equal(listing.product, undefined);
    assert.equal(readHomeDepotCatalogCoverage(db).indexedWithSpecifications, 0);
    assert.deepEqual(searchHomeDepotCatalog(db, { query: product.internetNumber, specificationsOnly: true, after: 0 }).listings, []);
    const volume = searchHomeDepotCatalog(db, { query: "123456790", after: 0 }).listings[0];
    assert.equal(volume.titleDetails?.measurement, "5 gal");
    assert.deepEqual(searchHomeDepotCatalog(db, { query: "123456790", specificationsOnly: true, after: 0 }).listings, []);
    const project = projectSchema.parse({ ...blank(), homeDepotReferences: [listing, volume].map(({ internetNumber, name, url, titleDetails }) => ({ internetNumber, name, url, titleDetails })) });
    assert.match(homeDepotReferencesMarkdown(project.homeDepotReferences), /Details in listing title.*2 in × 4 in × 8 ft · 2-pack/);
    assert.match(homeDepotReferencesMarkdown(project.homeDepotReferences), /Details in listing title.*5 gal/);
    productDetailsWriter(db)(homeDepotProductDetails.parse(product));
    assert.equal(find().titleDetails, undefined);
    assert.equal(readHomeDepotCatalogCoverage(db).indexedWithSpecifications, 1);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("catalog coverage counts indexed, specified and store-scoped evidence independently", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-catalog-coverage-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  const scope = { store: "0123", zip: "00979" };
  try {
    assert.deepEqual(readHomeDepotCatalogCoverage(db, scope), readHomeDepotCatalogCoverage(undefined, scope));
    const run = openSitemapRun(db, [shard]);
    importSitemapShard(db, run, shard, `<urlset><url><loc>${productUrl}</loc></url>
      <url><loc>https://www.homedepot.com/p/sitemap-only/123456790</loc></url></urlset>`);
    db.prepare("INSERT INTO listing (id, sitemap_run) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET sitemap_run = excluded.sitemap_run").run(123456789, 1);
    db.prepare("INSERT INTO listing (id, sitemap_run) VALUES (?, ?)").run(123456791, 1);
    const write = productDetailsWriter(db);
    write(homeDepotProductDetails.parse(product));
    write(homeDepotProductDetails.parse({ ...product, internetNumber: "123456791", url: "https://www.homedepot.com/p/123456791" }));
    write(homeDepotProductDetails.parse({ ...product, internetNumber: "123456792", url: "https://www.homedepot.com/p/123456792" }));
    write(homeDepotProductDetails.parse({ ...product, internetNumber: "123456790", url: "https://www.homedepot.com/p/123456790", specifications: [] }));

    const observe = storeObservationWriter(db);
    const check = homeDepotStockObservation.parse({ ...scope, internetNumber: "123456789", channel: "pickup", availability: "in-stock", quantity: 2, source: evidence });
    observe(check);
    observe({ ...check, quantity: 1, source: { ...check.source, observedAt: "2026-11-29T20:00:00.000Z" } });
    observe({ ...check, channel: "in-store" });
    observe({ ...check, internetNumber: "123456790" });
    observe({ ...check, internetNumber: "123456793" });
    observe({ ...check, zip: "00980" });
    const addStoreOnly = storeProductWriter(db);
    const item = homeDepotStoreProduct.parse({ ...scope, storeSku: "001", name: "Store-only item", source: evidence });
    addStoreOnly(item);
    addStoreOnly({ ...item, storeSku: "002", specifications: product.specifications });
    addStoreOnly({ ...item, store: "0124" });
    homeDepotStoreLocationWriter(db)(homeDepotStoreLocation.parse({ ...scope, address: "100 Example St", city: "Example", state: "PR", source: evidence }));

    assert.deepEqual(readHomeDepotCatalogCoverage(db, scope), {
      indexedListings: 3, indexedWithSpecifications: 2, otherListingsWithSpecifications: 1,
      productRecordsWithoutSpecifications: 1,
      directoryStores: 1, storesWithRecords: 2, datedStockChecks: 6, inStorePurchaseListings: 0, storeOnlyItems: 3,
      selectedStore: { ...scope, listingsWithChecks: 3, storeOnlyItems: 2, itemsWithSpecifications: 2 },
    });
    assert.deepEqual(readHomeDepotCatalogCoverage(db, { ...scope, zip: "00980" }).selectedStore,
      { ...scope, zip: "00980", listingsWithChecks: 1, storeOnlyItems: 0, itemsWithSpecifications: 1 });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("in-store purchase evidence remains independent of stock, specifications and later retailer observations", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-purchase-policy-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  const page = () => browseHomeDepotInStorePurchases(db, { after: 0, store: "0123", zip: "84092" });
  const productPolicy = homeDepotPurchasePolicy.parse({ internetNumber: product.internetNumber,
    method: "in-store-only", source: evidence });
  try {
    assert.deepEqual(page(), { listings: [] });
    assert.throws(() => homeDepotPurchasePolicy.parse({ ...productPolicy, internetNumber: "123456790" }));
    const write = purchasePolicyWriter(db);
    assert.equal(write(productPolicy), 1);
    assert.equal(write(productPolicy), 0);
    const saveProduct = productDetailsWriter(db);
    saveProduct(homeDepotProductDetails.parse({ ...product, sources: [{ ...evidence, observedAt: "2026-12-01T20:00:00.000Z" }] }));
    const extraRows = Array.from({ length: 25 }, (_, i) => String(123456790 + i));
    for (const internetNumber of extraRows) write(homeDepotPurchasePolicy.parse({ ...productPolicy, internetNumber,
      source: { ...evidence, url: `https://www.homedepot.com/p/${internetNumber}` } }));
    const first = page();
    assert.equal(first.listings.length, 24);
    assert.equal(first.next, Number(extraRows[22]));
    assert.deepEqual(browseHomeDepotInStorePurchases(db, { after: first.next! }).listings.map(({ internetNumber }) => internetNumber), extraRows.slice(-2));
    const listing = searchHomeDepotCatalog(db, { query: product.internetNumber, after: 0 }).listings[0];
    assert.deepEqual(listing.purchasePolicy, productPolicy);
    assert.deepEqual(listing.storeObservations, []);
    assert.equal(readHomeDepotCatalogCoverage(db).inStorePurchaseListings, 26);
    assert.equal(readHomeDepotCatalogCoverage(db).storeOnlyItems, 0);
    const project = projectSchema.parse({ ...blank(), homeDepotReferences: [{ internetNumber: listing.internetNumber,
      name: listing.name, url: listing.url, product: listing.product, purchasePolicy: listing.purchasePolicy }] });
    assert.match(homeDepotReferencesMarkdown(project.homeDepotReferences), /Purchase in store only.*Observed 2026-11-28/);
    assert.equal(write({ ...productPolicy, method: "online-orderable", source: { ...evidence, observedAt: "2026-11-29T20:00:00.000Z" } }), 1);
    assert.equal(write(productPolicy), 0);
    assert.equal(page().listings[0].internetNumber, extraRows[0]);
    assert.equal(readHomeDepotCatalogCoverage(db).inStorePurchaseListings, 25);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("store directory preserves exact numbers, leading ZIP zeroes and source evidence", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-store-directory-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    assert.deepEqual(searchHomeDepotStores(db, "00979"), { stores: [], directoryAvailable: false });
    const write = homeDepotStoreLocationWriter(db);
    const store = homeDepotStoreLocation.parse({
      store: "0123", zip: "00979", address: "100 Example Way", city: "Río Piedras", state: "PR",
      source: { ...evidence, url: "https://example.com/stores" },
    });
    assert.equal(write(store), 1);
    assert.equal(write({ ...store, zip: "98765", source: { ...store.source, observedAt: "2026-11-27T20:00:00.000Z" } }), 0);
    for (const query of ["123", "#0123", "00979", "rio piedras pr", "https://www.homedepot.com/l/Example/PR/Rio-Piedras/00979/0123/?src=project"]) {
      assert.deepEqual(searchHomeDepotStores(db, query), { stores: [store], directoryAvailable: true });
    }
    for (const query of ["98765", "https://example.com/l/Example/PR/Rio-Piedras/00979/0123",
      "https://www.homedepot.com/l/Example/PR/Rio-Piedras/00978/0123", "https://www.homedepot.com/l/Example/VA/Rio-Piedras/00979/0123"]) {
      assert.deepEqual(searchHomeDepotStores(db, query), { stores: [], directoryAvailable: true });
    }
    productDetailsWriter(db)(homeDepotProductDetails.parse(product));
    assert.deepEqual(searchHomeDepotCatalog(db, {
      query: product.internetNumber, store: store.store, zip: store.zip, after: 0,
    }).listings[0]?.storeObservations, []);
    const labelSource = { ...store.source, observedAt: "2026-05-13T19:26:56Z" };
    assert.equal(write({ ...store, label: "Metro North", labelSource }), 1);
    assert.deepEqual(searchHomeDepotStores(db, "metro north").stores[0]?.labelSource, labelSource);
    const refreshed = { ...store, source: { ...store.source, observedAt: "2026-12-02T20:00:00Z" } };
    assert.equal(write(refreshed), 1);
    assert.deepEqual(searchHomeDepotStores(db, "metro north").stores[0], { ...refreshed, label: "Metro North", labelSource });
    assert.equal(write({ ...refreshed, address: "200 Example Way" }), 1);
    assert.deepEqual(searchHomeDepotStores(db, "metro north").stores, []);
    assert.equal(searchHomeDepotStores(db, "0123").stores[0]?.labelSource, undefined);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("specification browsing filters before pagination and keeps exact identifier searches", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-specification-search-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    const sitemapOnly = product.internetNumber;
    const idWithDetails = "123456790";
    const run = openSitemapRun(db, [shard]);
    importSitemapShard(db, run, shard, `<urlset><url><loc>${productUrl}</loc></url>
      <url><loc>https://www.homedepot.com/p/painted-panel/${idWithDetails}</loc></url></urlset>`);
    const search = (query: string, after = 0) => searchHomeDepotCatalog(db, { query, after, specificationsOnly: true },
      () => { throw Error("Specification search should read the product table directly."); });
    assert.deepEqual(search("").listings, []);
    const write = productDetailsWriter(db);
    const emptyDetails = { ...product, internetNumber: idWithDetails, url: `https://www.homedepot.com/p/${idWithDetails}`,
      name: "Painted panel", specifications: [] };
    write(homeDepotProductDetails.parse(emptyDetails));
    for (let offset = 0; offset < 25; offset++) {
      const internetNumber = String(123456791 + offset);
      write(homeDepotProductDetails.parse({ ...product, internetNumber, url: `https://www.homedepot.com/p/${internetNumber}` }));
    }
    const first = search("panel");
    assert.equal(first.listings.length, 24);
    assert.equal(first.listings[0].internetNumber, "123456791");
    assert.deepEqual(search("panel", first.next).listings.map((row) => row.internetNumber), ["123456815"]);
    assert.deepEqual(search("").listings.map((row) => row.internetNumber), first.listings.map((row) => row.internetNumber));
    const bySpec = search("white thickness 0.71");
    assert.deepEqual(bySpec.listings.map((row) => row.internetNumber), first.listings.map((row) => row.internetNumber));
    assert.deepEqual(search("white thickness 0.71", bySpec.next).listings.map((row) => row.internetNumber), ["123456815"]);
    assert.deepEqual(search("thickness 0.71 incompatible").listings, []);
    for (const term of ["WP-66", "001234", "026508309100"]) assert.equal(search(term).listings.length, 24);
    assert.equal(search("123456791").listings.length, 1);
    for (const term of [sitemapOnly, idWithDetails, "painted"]) assert.deepEqual(search(term).listings, []);
    assert.equal(searchHomeDepotCatalog(db, { query: sitemapOnly, after: 0 }).listings.length, 1);
    write(homeDepotProductDetails.parse({ ...product, internetNumber: "123456816", url: "https://www.homedepot.com/p/123456816",
      name: "Compatible with WP 66", model: "WP-67" }));
    const exact = search("WP-66");
    assert.equal(exact.listings.length, 24);
    assert.deepEqual(search("WP-66", exact.next).listings.map((row) => row.internetNumber), ["123456815"]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("store browsing pages exact scoped observations and items that only have a store SKU", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-store-checks-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    const store = "0123", zip = "00979";
    const run = openSitemapRun(db, [shard]);
    importSitemapShard(db, run, shard, `<urlset><url><loc>${productUrl}</loc></url></urlset>`);
    assert.deepEqual(browseHomeDepotStore(db, { store, zip, after: 0 }).listings, []);
    const observe = storeObservationWriter(db);
    const addStoreOnly = storeProductWriter(db);
    const stockSource = { ...evidence, url: "https://example.com/store-check" };
    for (let i = 0; i < 25; i++) {
      observe(homeDepotStockObservation.parse({
        internetNumber: String(123456789 + i), store, zip, availability: "out-of-stock", quantity: 0,
        channel: "pickup", source: stockSource,
      }));
      addStoreOnly(homeDepotStoreProduct.parse({
        store, zip, storeSku: String(i).padStart(4, "0"), name: `Store item ${i}`, source: stockSource,
      }));
    }
    observe(homeDepotStockObservation.parse({
      internetNumber: "123456789", store, zip, availability: "in-stock", quantity: 60,
      channel: "delivery", source: stockSource,
    }));
    observe(homeDepotStockObservation.parse({
      internetNumber: "123456789", store, zip: "00980", availability: "in-stock", quantity: 99,
      channel: "pickup", source: stockSource,
    }));
    const first = browseHomeDepotStore(db, { store, zip, after: 0 });
    assert.equal(first.listings.length, 24);
    assert.equal(first.storeProducts?.length, 24);
    assert.equal(first.listings[0].name, "white panel");
    assert.deepEqual(first.listings[0].storeObservations.map(({ channel, quantity }) => [channel, quantity]),
      [["delivery", 60], ["pickup", 0]]);
    const online = browseHomeDepotStore(db, { store, zip, after: first.next! });
    assert.deepEqual(online.listings.map(({ internetNumber }) => internetNumber), ["123456813"]);
    assert.equal(online.storeProducts, undefined);
    const storeOnly = browseHomeDepotStore(db, { store, zip, after: 0, afterStoreSku: first.nextStoreSku });
    assert.deepEqual(storeOnly.storeProducts?.map(({ storeSku }) => storeSku), ["0024"]);
    assert.deepEqual(storeOnly.listings, []);
    const differentZip = browseHomeDepotStore(db, { store, zip: "00980", after: 0 });
    assert.equal(differentZip.storeProducts, undefined);
    assert.deepEqual(differentZip.listings.map((row) => row.storeObservations.map((stock) => stock.quantity)), [[99]]);

    const now = Date.parse(stockSource.observedAt) + 1000;
    const physical = { store, zip, availability: "in-stock" as const, quantity: 3, channel: "in-store" as const, source: stockSource };
    observe(homeDepotStockObservation.parse({ ...physical, internetNumber: "123456790" }));
    observe(homeDepotStockObservation.parse({ ...physical, internetNumber: "123456791" }));
    observe(homeDepotStockObservation.parse({ ...physical, internetNumber: "123456791", availability: "unknown", quantity: undefined,
      source: { ...stockSource, observedAt: new Date(now).toISOString() } }));
    observe(homeDepotStockObservation.parse({ ...physical, internetNumber: "123456792",
      source: { ...stockSource, observedAt: new Date(now - 24 * 60 * 60 * 1000).toISOString() } }));
    observe(homeDepotStockObservation.parse({ ...physical, internetNumber: "123456793",
      source: { ...stockSource, observedAt: new Date(now + 1000).toISOString() } }));
    addStoreOnly(homeDepotStoreProduct.parse({ store, zip, storeSku: "0001", name: "Store item 1", quantity: 2, source: stockSource }));
    const inStock = browseHomeDepotStore(db, { store, zip, after: 0, recentStock: true, now });
    assert.deepEqual(inStock.listings.map(({ internetNumber }) => internetNumber), ["123456790"]);
    assert.deepEqual(inStock.storeProducts?.map(({ storeSku }) => storeSku), ["0001"]);
    assert.deepEqual(browseHomeDepotStore(db, { store, zip, after: 0, afterStoreSku: "0001", recentStock: true, now }).listings, []);

    const writeProduct = productDetailsWriter(db);
    for (const id of ["123456790", "123456813"]) {
      writeProduct(homeDepotProductDetails.parse({ ...product, internetNumber: id, url: `https://www.homedepot.com/p/${id}` }));
    }
    addStoreOnly(homeDepotStoreProduct.parse({ store, zip, storeSku: "0024", name: "Store item 24",
      specifications: product.specifications, source: stockSource }));
    const scoped = { store, zip, after: 0, specificationsOnly: true };
    const filtered = browseHomeDepotStore(db, scoped);
    assert.deepEqual(filtered.listings.map(({ internetNumber }) => internetNumber), ["123456790", "123456813"]);
    assert.deepEqual(filtered.storeProducts?.map(({ storeSku }) => storeSku), ["0024"]);
    assert.equal(filtered.next, undefined);
    assert.equal(filtered.nextStoreSku, undefined);
    const filteredRecent = browseHomeDepotStore(db, { ...scoped, recentStock: true, now });
    assert.deepEqual(filteredRecent.listings.map(({ internetNumber }) => internetNumber), ["123456790"]);
    assert.equal(filteredRecent.storeProducts, undefined);
    assert.deepEqual(browseHomeDepotStore(db, { ...scoped, zip: "00980" }).listings, []);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("product store comparisons page locations without losing fulfillment channels or exact ZIP evidence", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-store-comparison-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    const internetNumber = product.internetNumber;
    assert.deepEqual(compareHomeDepotStoreChecks(db, { internetNumber }), { stores: [] });
    const observe = storeObservationWriter(db);
    const addStore = homeDepotStoreLocationWriter(db);
    const store = "0100", zip = "98001";
    addStore(homeDepotStoreLocation.parse({ store, zip, city: "Seattle", address: "5 First Way", state: "WA", source: evidence }));
    addStore(homeDepotStoreLocation.parse({ store: "0101", zip, city: "Example", address: "8 Forest Way", state: "UT", source: evidence }));
    const pickup = { internetNumber, store, zip, channel: "pickup", availability: "in-stock", quantity: 3,
      source: { ...evidence, storeName: "Harbor South", searchZip: "98000" } };
    observe(homeDepotStockObservation.parse(pickup));
    for (let i = 1; i < 25; i++) observe(homeDepotStockObservation.parse({ ...pickup,
      store: String(100 + i).padStart(4, "0"), source: evidence,
    }));
    observe(homeDepotStockObservation.parse({ ...pickup, channel: "ship-to-store", quantity: undefined, readyFrom: "2026-11-30", source: evidence }));
    observe(homeDepotStockObservation.parse({ ...pickup, zip: "98002", quantity: 0, availability: "out-of-stock", source: evidence }));
    const first = compareHomeDepotStoreChecks(db, { internetNumber });
    assert.equal(first.stores.length, 24);
    assert.deepEqual(first.stores[0].checks.map(({ channel, quantity }) => [channel, quantity]), [["pickup", 3], ["ship-to-store", undefined]]);
    assert.equal(first.stores[1].checks[0].quantity, 0);
    const next = compareHomeDepotStoreChecks(db, { internetNumber, afterStore: first.next?.store, afterZip: first.next?.zip });
    assert.deepEqual(next.stores.map(({ store }) => store), ["0123", "0124"]);
    assert.deepEqual(compareHomeDepotStoreChecks(db, { internetNumber, q: "Harbor South" }).stores.map(({ zip }) => zip), [zip]);
    assert.deepEqual(compareHomeDepotStoreChecks(db, { internetNumber, q: "100" }).stores.map(({ zip }) => zip), [zip, "98002"]);
    assert.deepEqual(compareHomeDepotStoreChecks(db, { internetNumber, q: "WA" }).stores.map(({ store }) => store), [store, store]);
    assert.deepEqual(compareHomeDepotStoreChecks(db, { internetNumber, q: zip }).stores.map(({ zip }) => zip), Array(24).fill(zip));
    assert.deepEqual(compareHomeDepotStoreChecks(db, { internetNumber: "123456790" }), { stores: [] });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("store check history backfills earlier aisle evidence and retains out-of-order deliveries", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-store-check-history-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    const scope = { internetNumber: product.internetNumber, store: "4402", zip: "84121" };
    const old = homeDepotStockObservation.parse({
      ...scope, channel: "pickup", availability: "in-stock", quantity: 14, aisle: "22", bay: "001", source: evidence,
    });
    db.exec(`CREATE TABLE store_observation (
      id INTEGER NOT NULL, store TEXT NOT NULL, zip TEXT NOT NULL, channel TEXT NOT NULL,
      recorded_at INTEGER NOT NULL, observation TEXT NOT NULL, PRIMARY KEY (id, store, zip, channel)
    ) WITHOUT ROWID`);
    db.prepare("INSERT INTO listing (id) VALUES (?)").run(Number(scope.internetNumber));
    db.prepare("INSERT INTO store_observation VALUES (?, ?, ?, ?, ?, ?)")
      .run(Number(scope.internetNumber), scope.store, scope.zip, old.channel, Date.parse(evidence.observedAt), JSON.stringify(old));
    const write = storeObservationWriter(db);
    const current = { ...old, quantity: 11, aisle: undefined, bay: undefined,
      source: { ...evidence, observedAt: "2026-11-29T20:00:00.000Z" } };
    assert.equal(write(current), 1);
    assert.equal(write(current), 0);
    const delayed = { ...old, quantity: 9, source: { ...evidence, observedAt: "2026-11-27T20:00:00.000Z" } };
    assert.equal(write(delayed), 0);
    assert.equal(write({ ...delayed, quantity: 10 }), 0);
    const otherZip = { ...delayed, zip: "84092", quantity: 99 };
    assert.equal(write(otherZip), 1);
    assert.equal(write({ ...current, channel: "delivery", quantity: 100 }), 1);
    const { stores } = compareHomeDepotStoreChecks(db, { internetNumber: scope.internetNumber, q: scope.zip });
    assert.deepEqual(stores[0].checks.map(({ channel, quantity }) => [channel, quantity]), [["delivery", 100], ["pickup", 11]]);
    assert.deepEqual(stores[0].priorChecks?.map(({ quantity, aisle, bay }) => [quantity, aisle, bay]), [[14, "22", "001"], [10, "22", "001"]]);
    assert.equal(db.prepare("SELECT count(*) AS entries FROM store_observation_history").get()?.entries, 5);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("catalog preserves sitemap progress, exact identity, specs and store/ZIP/channel boundaries", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "yardwork-product-index-"));
  const db = openHomeDepotCatalog(path.join(dir, "products.sqlite"));
  try {
    assert.deepEqual(productSitemapShards(`<sitemapindex><sitemap><loc>${shard}</loc></sitemap></sitemapindex>`), [shard]);
    const run = openSitemapRun(db, [shard]);
    assert.equal(openSitemapRun(db, [shard]), run);
    assert.throws(() => importSitemapShard(db, run, shard, "<urlset><url></url></urlset>"), /missing a valid location/);
    const xml = `<urlset><url><loc>${productUrl}</loc><lastmod>2026-11-26</lastmod></url></urlset>`;
    assert.equal(importSitemapShard(db, run, shard, xml), 1);
    assert.equal(importSitemapShard(db, run, shard, xml), 1);
    const lookup = (query: string, store?: string, zip?: string) =>
      searchHomeDepotCatalog(db, { query, store, zip, after: 0 });
    assert.deepEqual(lookup("white panel"), {
      discovery: { files: 1, expectedFiles: 1, completedAt: null },
      listings: [{
        internetNumber: "123456789", name: "white panel", sitemapModified: "2026-11-26",
        url: "https://www.homedepot.com/p/123456789", product: undefined, storeObservations: [],
      }],
    });

    const write = productDetailsWriter(db);
    assert.throws(() => homeDepotProductDetails.parse({ ...product, url: "https://www.homedepot.com/p/999999999" }));
    write(homeDepotProductDetails.parse(product));
    assert.equal(lookup("wp-66").listings[0]?.product?.specifications[0].value, "0.71 in");
    assert.equal(lookup("001234").listings[0]?.internetNumber, "123456789");
    assert.equal(lookup("026508309100").listings[0]?.internetNumber, "123456789");
    assert.equal(lookup("00026508309100").listings[0]?.internetNumber, "123456789");
    assert.equal(write(homeDepotProductDetails.parse({
      internetNumber: product.internetNumber, url: product.url, name: "White panel, refreshed",
      sources: [{ ...evidence, provider: "Second source", url: "https://example.com/white-panel", observedAt: "2026-11-29T20:00:00.000Z" }],
    })), 1);
    assert.equal(lookup("001234").listings[0]?.product?.name, "White panel, refreshed");
    assert.equal(lookup("001234").listings[0]?.product?.specifications[0].value, "0.71 in");
    assert.equal(write(homeDepotProductDetails.parse(product)), 0);
    db.prepare("UPDATE sitemap_run SET completed_at = ? WHERE id = ?").run(evidence.observedAt, run);
    const indexed = searchHomeDepotCatalog(db, { query: "whit pane", after: 0 }, () => [123456789]);
    assert.equal(indexed.listings[0]?.product?.specifications[0].value, "0.71 in");

    const addStock = storeObservationWriter(db);
    const stock = homeDepotStockObservation.parse({
      internetNumber: "123456789", channel: "pickup", availability: "out-of-stock",
      quantity: 0, store: "0123", zip: "84121", source: evidence,
    });
    assert.equal(addStock(stock), 1);
    assert.equal(addStock({ ...stock, quantity: 9, availability: "in-stock",
      source: { ...evidence, observedAt: "2026-11-27T20:00:00.000Z" } }), 0);
    assert.deepEqual(lookup("123456789", "0123", "84121").listings[0]?.storeObservations, [stock]);
    assert.deepEqual(lookup("123456789", "0123", "84122").listings[0]?.storeObservations, []);
    assert.deepEqual(lookup("123456789", "0124", "84121").listings[0]?.storeObservations, []);
    assert.equal(addStock({ ...stock, quantity: undefined, availability: "unknown", channel: "in-store" }), 1);
    assert.equal(lookup("123456789", "0123", "84121").listings[0]?.storeObservations[0]?.quantity, undefined);

    const shelfProduct = homeDepotStoreProduct.parse({
      store: "0123", zip: "84121", storeSku: "098765", name: "Store fixture panel", quantity: 0,
      specifications: product.specifications, source: { ...evidence, url: "https://example.com/store-feed" },
    });
    assert.equal(storeProductWriter(db)(shelfProduct), 1);
    assert.deepEqual(lookup("098765", "0123", "84121").storeProducts, [shelfProduct]);
    assert.deepEqual(lookup("store fixture", "0123", "84121").storeProducts, [shelfProduct]);
    assert.equal(lookup("098765", "0123", "84122").storeProducts, undefined);
    assert.deepEqual(lookup("098765", "0123", "84121").listings, []);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("saved product references round-trip with exact specs and appear in the build guide text", () => {
  const original = blank();
  const pinned = { internetNumber: product.internetNumber, name: product.name, url: product.url, product };
  const saved = projectSchema.parse(JSON.parse(JSON.stringify({ ...original, homeDepotReferences: [pinned] })));
  assert.deepEqual(saved.homeDepotReferences, [pinned]);
  assert.match(homeDepotReferencesMarkdown(saved.homeDepotReferences), /Actual thickness · 0\.71 in/);
  assert.match(homeDepotReferencesMarkdown(saved.homeDepotReferences), /UPC · 026508309100/);
  assert.equal(saved.pieces.length, 0);
  assert.equal(projectSchema.parse(original).homeDepotReferences, undefined);
  assert.equal(projectSchema.safeParse({ ...original, homeDepotReferences: [pinned, pinned] }).success, false);
  const local = {
    store: "0123", zip: "84121", storeSku: "012345", name: "Local panel",
    specifications: product.specifications, source: evidence,
  };
  const mixed = projectSchema.parse({ ...original, homeDepotReferences: [pinned, local] });
  assert.deepEqual(mixed.homeDepotReferences, [pinned, local]);
  assert.match(homeDepotReferencesMarkdown(mixed.homeDepotReferences), /Store 0123 · 84121\n {2}- Store SKU · 012345/);
  const documented = projectSchema.parse({ ...original, homeDepotReferences: [{
    ...pinned, product: {
      ...product,
      sources: [{ ...evidence, timeBasis: "published" }],
      documents: [
        { name: "Installation sheet", url: "https://example.com/instructions.pdf" },
        { name: evidence.provider, url: evidence.url },
      ],
    },
  }] });
  assert.match(homeDepotReferencesMarkdown(documented.homeDepotReferences), /\[Installation sheet\]\(<https:\/\/example.com\/instructions.pdf>\)/);
  assert.match(homeDepotReferencesMarkdown(documented.homeDepotReferences), /Published 2026-11-28/);
  assert.equal(homeDepotReferencesMarkdown(documented.homeDepotReferences).match(/\[Fixture\]/g)?.length, 1);
});
