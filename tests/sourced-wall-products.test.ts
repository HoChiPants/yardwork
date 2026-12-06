import { checklistItems } from "../src/ShoppingChecklist";
import { homeDepotShoppingList } from "../src/handoff";
import { drywallCompound } from "../src/drywallReference";
import { addSupply } from "../src/supplies";
import { catalogPickupForProject, recordHomeDepotCatalogPickup } from "../src/homeDepotStoreSnapshots";
import { duplexPlate, duplexReceptacle, electricalBoxReferenceIssue, wallCable, wallElectricalBoxes } from "../src/electricalProductEvidence";
import { electricalDeviceAnchor, electricalMaterialOrders, reviewElectricalLayout } from "../src/electricalRoughIn";
import type { ElectricalDevice, ElectricalRoughIn } from "../src/electricalRoughInSchema";
import { generateBuildGuide } from "../src/guide";
import { illustratedGuide } from "../src/illustratedGuide";
import { addHomeDepotPurchaseNeed, plannedRetailPurchases } from "../src/handoffPurchases";
import { sidingFinishTrim, sidingJChannel, sidingPanelReferenceIssue, sidingPanels, sidingStarter } from "../src/sidingProductEvidence";
import { reviewWallSiding, sidingMaterialOrders, sidingReviews } from "../src/wallSiding";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { bom, guideMarkdown, usableInventory } from "../src/engine";
import { drywallCompoundTakeoff, drywallFinishArea } from "../src/drywallFinishTakeoff";
import { drywallProductBatch, drywallReferenceIssue, drywallSheetEvidence } from "../src/drywallProductEvidence";
import { homeDepotProductDetails, homeDepotStockObservation } from "../src/homeDepotCatalogSchema";
import { applyCommand, projectSchema, uid, type V3 } from "../src/model";
import { freshStoreCheck } from "../src/storeSnapshotTime";
import { previewWallDrywall, refreshSourcedDrywall, replaceWallDrywall, wallDrywallFit } from "../src/wallDrywall";
import { drywallJointTapeTakeoff } from "../src/wallDrywallJoints";
import { drywallScrewTakeoff } from "../src/wallDrywallScrews";
import { wallProductBatch } from "../src/wallProductEvidence";
import { measuredMaterialWall, measuredWindowWall } from "./fixtures/measuredMaterialWall";

test("only matching reviewed drywall evidence qualifies for a layout", () => {
  const sheet = drywallSheetEvidence("hd-usg-drywall-half-10")!;
  const imported = readFileSync("scripts/home-depot-reviewed-drywall-pickup-specs.jsonl", "utf8")
    .trim().split("\n").map((line) => homeDepotProductDetails.parse(JSON.parse(line)));
  const original = imported.find(({ internetNumber }) => internetNumber === sheet.listing?.internetNumber)!;
  const reference = { ...original, product: original };
  assert.equal(drywallReferenceIssue(reference, sheet), undefined);
  const wrongThickness = { ...original, specifications: [{ group: "Test listing", name: "Actual Thickness", value: "5/8 in." }] };
  assert.match(drywallReferenceIssue({ ...reference, product: wrongThickness }, sheet)!, /5\/8 in.*0.5 in reviewed/);
  assert.match(drywallReferenceIssue({ ...reference, product: { ...original, model: "OTHER" } }, sheet)!, /Model conflict/);
  assert.match(drywallReferenceIssue(reference, undefined)!, /Reference only/);
  assert.equal(wallProductBatch.safeParse([...drywallProductBatch, { ...sheet, id: "different-id" }]).success, false);
  assert.equal(drywallSheetEvidence("hd-usg-drywall-half-8")?.listing?.storeSku, undefined);
  assert.equal(freshStoreCheck(sheet.listing!.observedAt, Date.parse("2026-12-03T19:00:00Z")), false);
});

test("dated store observations remain independent from reviewed dimensions and packages", () => {
  const source = { provider: "Store fixture", url: "https://www.homedepot.com/p/202530304", observedAt: "2026-12-02T10:00:00Z" };
  const shop = { store: "4409", zip: "84121" };
  const unknown = homeDepotStockObservation.parse({
    ...shop, internetNumber: "202530304", availability: "unknown", channel: "pickup", source,
  });
  const available = homeDepotStockObservation.parse({ ...unknown, availability: "in-stock", quantity: 4, price: 15, currency: "USD" });
  assert.equal(catalogPickupForProject(shop, unknown, Date.parse("2026-12-02T11:00:00Z")), false);
  assert.equal(catalogPickupForProject(shop, available, Date.parse("2026-12-02T11:00:00Z")), true);
  assert.equal(catalogPickupForProject({ ...shop, store: "4410" }, available, Date.parse("2026-12-02T11:00:00Z")), false);
  assert.equal(catalogPickupForProject(shop, available, Date.parse("2026-12-03T10:00:00Z")), false);
});

test("a measured door wall keeps its reviewed stock through replacement, revision, and reopening", () => {
  const project = measuredMaterialWall();
  const wall = project.sections[0];
  const request = { wallId: wall.id, side: "front", floorGap: 0.5, sourceProducts: true, stockId: "hd-usg-drywall-half-10" } as const;
  const initial = previewWallDrywall(project, request);
  const area = (144 * 95.5 - 28 * 79.5) / 144;
  assert.ok(Math.abs(drywallFinishArea(initial.project, initial.section)!.netArea - area) < 1e-8);
  assert.equal(drywallCompoundTakeoff(initial.project)?.required, 2);
  assert.equal(drywallJointTapeTakeoff(initial.project)?.length, 164);
  assert.equal(drywallScrewTakeoff(initial.project)?.marks, 126);
  assert.equal(bom(initial.project).find(({ id }) => id === request.stockId)?.quantity, 3);

  const stockId = "hd-usg-drywall-half-12";
  const replaced = replaceWallDrywall(initial.project, initial.section, { ...request, stockId });
  assert.equal(replaced.section.id, initial.section.id);
  assert.equal(bom(replaced.project).find(({ id }) => id === stockId)?.quantity, 2);
  const revised = applyCommand(replaced.project, { ...wall.generator!, width: 132,
    doorOpening: { width: 28, height: 80, offset: 8, floor: 0 } }, wall.id);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(refreshSourcedDrywall(replaced.project, revised))));
  const lining = reopened.sections.find(({ id }) => id === initial.section.id)!;
  assert.equal(lining.wallDrywall?.sheet?.listing?.internetNumber, "202530306");
  assert.equal(lining.wallDrywall?.compound?.model, "385140");
  assert.equal(wallDrywallFit(reopened, lining).current, true);
  assert.ok(Math.abs(drywallCompoundTakeoff(reopened)!.netArea! - (132 * 95.5 - 28 * 79.5) / 144) < 1e-8);
  assert.equal(drywallCompoundTakeoff(reopened)?.required, 1);
  assert.ok(Math.abs(drywallFinishArea(reopened, lining)!.openingDeduction! - 28 * 79.5 / 144) < 1e-8);
  const guided = generateBuildGuide(reopened);
  assert.match(guideMarkdown(guided), /USG model 385140/);
  const panels = [...illustratedGuide(guided).values()].flat();
  const finish = panels.find((panel) => panel.kind === "drywall");
  assert.ok(finish);
  assert.match(finish.notes[0], /72.08 sq ft/);
  assert.equal(finish.joints.problem, undefined);
});

test("siding exposure, carton coverage, trim and rough-opening deductions follow the measured wall", () => {
  const project = measuredMaterialWall();
  const wall = project.sections[0];
  const plan = { face: "back", extraPercent: 10, panel: sidingPanels[0].product,
    starter: sidingStarter, jChannel: sidingJChannel, finishTrim: sidingFinishTrim } as const;
  const standard = reviewWallSiding(wall, plan)!;
  assert.equal(standard.net, (144 * 96 - 28 * 80) / 144);
  assert.deepEqual(standard.starter.map(({ x1, x2 }) => x2 - x1), [58, 58]);
  const orders = sidingMaterialOrders([standard]);
  assert.deepEqual(orders.map(({ required }) => required), [1, 1, 4, 1]);
  assert.match(orders[0].basis, /24 panels \/ 200 sq ft per carton/);
  const alternate = reviewWallSiding(wall, { ...plan, panel: sidingPanels[1].product })!;
  assert.equal(alternate.profile.exposure, 9);
  assert.notEqual(alternate.courses.length, standard.courses.length);
  assert.equal(reviewWallSiding(wall, { ...plan, panel: { ...plan.panel, model: "Sample only" } }), undefined);

  const active = projectSchema.parse({ ...project, sections: [{ ...wall, wallSiding: plan }] });
  const revised = applyCommand(active, { ...wall.generator!, width: 132,
    doorOpening: { width: 40, offset: 8, height: 80, floor: 0 } }, wall.id);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(revised)));
  const [review] = sidingReviews(reopened);
  assert.equal(review.net, (132 * 96 - 40 * 80) / 144);
  assert.deepEqual(review.starter.map(({ x1, x2 }) => x2 - x1), [38, 54]);
  assert.equal(sidingMaterialOrders([review]).at(-1)?.required, 1);
  assert.match(guideMarkdown(reopened), /Exterior siding/);
});

test("a siding window includes the fourth J-channel cut and a separate undersill trim cut", () => {
  const frame = measuredWindowWall();
  const plan = { face: "back", extraPercent: 10, panel: sidingPanels[0].product,
    starter: sidingStarter, jChannel: sidingJChannel, finishTrim: sidingFinishTrim } as const;
  const project = { ...frame, store: "4409", sections: [{ ...frame.sections[0], wallSiding: plan }] };
  const [review] = sidingReviews(project);
  assert.equal(review.net, 144 * 96 / 144 - 84 * 48 / 144);
  assert.deepEqual(review.panelCuts, [144, 144, 144, 144, 24, 36, 24, 36, 24, 36, 24, 36, 24, 36, 24, 36, 144, 144]);
  assert.deepEqual(review.surrounds.map(({ x1, x2, y1, y2 }) => Math.hypot(x2 - x1, y2 - y1)), [96, 96, 48, 48, 84, 84]);
  assert.deepEqual(review.topFinish.map(({ x1, x2 }) => x2 - x1), [144, 84]);
  const orders = sidingMaterialOrders([review]);
  assert.deepEqual(orders.map(({ required }) => required), [1, 1, 4, 2]);
  assert.match(orders[0].basis, /10 panel blanks incl. allowance · 24 panels \/ 200 sq ft per carton/);

  const now = Date.now();
  const { internetNumber, url } = sidingJChannel.listing!;
  const previouslySelected = addSupply(project, sidingJChannel.id, 3, "Sourced wall estimate");
  const outstanding = plannedRetailPurchases(previouslySelected).find(({ id }) => id === sidingJChannel.id);
  assert.equal(outstanding?.missing, 1);
  const selected = addHomeDepotPurchaseNeed(previouslySelected, sidingJChannel.id);
  const counted = recordHomeDepotCatalogPickup(selected, { internetNumber, zip: project.zip, store: project.store,
    channel: "pickup", availability: "in-stock", quantity: 1, price: 15, currency: "USD",
    source: { provider: "QA fixture", url, observedAt: new Date(now - 60_000).toISOString() } }, now);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(counted)));
  const purchase = homeDepotShoppingList(reopened).items.find(({ productId }) => productId === internetNumber);
  assert.equal(purchase?.quantity, 4);
  assert.equal(purchase.snapshot?.available, 1);
  const checklist = checklistItems(reopened, now).items.find(({ id }) => id === sidingJChannel.id);
  assert.equal(checklist?.quantity, 4);
  assert.match(checklist.note ?? "", /Store 4409 reported 1 of 4 purchase units/);
  assert.match(guideMarkdown(reopened), /4 × Ply Gem white ⅝ in J-channel/);
});

test("wall-anchored boxes show openings and drywall, and the alternate box preserves its 100-box purchase unit", () => {
  const frame = measuredMaterialWall();
  const wall = frame.sections[0];
  const project = previewWallDrywall(frame, { wallId: wall.id, side: "front", floorGap: 0.5,
    stockId: "hd-usg-drywall-half-12", sourceProducts: true }).project;
  const first = uid();
  const second = uid();
  const circuit = uid();
  const outlet = (id: string, x: number): ElectricalDevice => {
    const point: V3 = [x, 28, 0];
    return { id, label: `Outlet at ${x}`, kind: "receptacle", position: point,
      anchor: electricalDeviceAnchor(project, "section", wall.id, point),
      products: { box: wallElectricalBoxes[0].product, device: duplexReceptacle, plate: duplexPlate, face: "front" },
    };
  };
  const layout: ElectricalRoughIn = { devices: [outlet(first, 0), outlet(second, 35)], circuits: [{ id: circuit, name: "Layout only" }],
    fieldReviews: [], routes: [{ id: uid(), label: "Measured run", circuitId: circuit, cable: "Source reference",
      stock: wallCable, endpoints: [{ deviceId: first, position: [0, 28, 0] }, { deviceId: second, position: [35, 28, 0] }],
      waypoints: [], allowance: 12, diameter: 0.4 }],
  };
  const reviewed = reviewElectricalLayout(project, layout);
  assert.ok(reviewed.records[0].findings.some(({ id }) => id === "box-doorway"));
  assert.ok(reviewed.records[1].findings.some(({ title }) => title === "Plan the drywall box cutout"));
  const counts = new Map(electricalMaterialOrders(project, layout).map(({ product, required }) => [product.id, required]));
  assert.equal(counts.get(wallElectricalBoxes[0].product.id), null);
  assert.equal(counts.get(wallCable.id), 1);
  layout.devices = layout.devices.slice(1).map((device) => ({ ...device, products: { ...device.products!, box: wallElectricalBoxes[1].product } }));
  const installed = projectSchema.parse({ ...project, electricalRoughIn: layout });
  assert.match(guideMarkdown(installed), /B120A-UPC/);
  const purchase = plannedRetailPurchases(installed).find(({ id }) => id === wallElectricalBoxes[1].product.id);
  assert.equal(purchase?.quantityText, "1 100-box case");
  assert.equal(electricalMaterialOrders(project, { ...layout, devices: [
    { ...layout.devices[0], products: { ...layout.devices[0].products!, box: { ...wallElectricalBoxes[0].product, model: "Old work" } } },
  ], routes: [] }).length, 0);
});

test("conflicting and unreadable dimensions cannot qualify an exact listing for placement", () => {
  const reference = (product: NonNullable<ReturnType<typeof drywallSheetEvidence>>, name: string, value: string) => {
    const { internetNumber, url, observedAt } = product.listing!;
    return { internetNumber, name: product.name, url, product: homeDepotProductDetails.parse({
      internetNumber, name: product.name, url, model: product.model, specifications: [{ group: "QA fixture", name, value }],
      sources: [{ provider: "QA fixture", url, observedAt }],
    }) };
  };
  const sheet = drywallSheetEvidence("hd-usg-drywall-half-10")!;
  assert.equal(drywallReferenceIssue(reference(sheet, "Actual Width (mm)", "1219"), sheet), undefined);
  assert.equal(drywallReferenceIssue(reference(sheet, "Thickness", "1/2 in. (12.7 mm)"), sheet), undefined);
  assert.match(drywallReferenceIssue(reference(sheet, "Thickness", "1/2 in. (16 mm)"), sheet)!, /16 mm/);
  assert.match(drywallReferenceIssue(reference(sheet, "Product Width (ft)", "4 1/2"), sheet)!, /48 in reviewed/);
  const box = wallElectricalBoxes[0];
  assert.equal(electricalBoxReferenceIssue(reference(box.product, "Box Depth", "2-7/8 in."), box), undefined);
  assert.match(electricalBoxReferenceIssue(reference(box.product, "Product Depth (in.)", "0"), box)!, /2.875 in reviewed/);
  const siding = sidingPanels[0];
  assert.equal(sidingPanelReferenceIssue(reference(siding.product, "Panel Length", "12 ft 6 in."), siding), undefined);
  assert.match(sidingPanelReferenceIssue(reference(siding.product, "Product Length", "120 in"), siding)!, /150 in reviewed/);
  assert.match(sidingPanelReferenceIssue(reference(siding.product, "Installed exposure", "n/a"), siding)!, /8 in reviewed/);
  const frame = measuredMaterialWall();
  const sheetPlan = previewWallDrywall(frame, { wallId: frame.sections[0].id, side: "front", floorGap: 0.5,
    stockId: "hd-usg-drywall-half-10", sourceProducts: true }).project;
  const imported = { ...sheetPlan, homeDepotReferences: [reference(sheet, "Actual Thickness", "5/8 in.")] };
  assert.ok(checklistItems(imported).reviews.some(({ id }) => id === sheet.id));
  assert.ok(!homeDepotShoppingList(imported).items.some(({ productId }) => productId === sheet.listing?.internetNumber));
  const review = reviewWallSiding(frame.sections[0], { face: "back", extraPercent: 10, panel: siding.product,
    starter: sidingStarter, jChannel: sidingJChannel, finishTrim: sidingFinishTrim })!;
  assert.equal(sidingMaterialOrders([review], [reference(siding.product, "Panel Length", "unknown")])[0].required, null);
});

test("wall purchases can be added and only the current estimated quantity reaches the retailer list", () => {
  const frame = measuredMaterialWall();
  const [wall] = frame.sections;
  const lining = previewWallDrywall(frame, { wallId: wall.id, side: "front", floorGap: 0.5,
    sourceProducts: true, stockId: "hd-usg-drywall-half-12" }).project;
  const plan = { face: "back", extraPercent: 10, panel: sidingPanels[0].product, starter: sidingStarter,
    jChannel: sidingJChannel, finishTrim: sidingFinishTrim } as const;
  const project = projectSchema.parse({ ...lining, sections: [{ ...wall, wallSiding: plan }, lining.sections[1]] });
  const selected = addHomeDepotPurchaseNeed(addHomeDepotPurchaseNeed(project, drywallCompound.id), plan.panel.id);
  assert.equal(selected.supplies.find(({ productId }) => productId === drywallCompound.id)?.quantity, 2);
  assert.equal(selected.supplies.find(({ productId }) => productId === plan.panel.id)?.quantity, 1);
  const revisedWall = refreshSourcedDrywall(selected, applyCommand(selected, {
    ...wall.generator!, doorOpening: { width: 40, height: 80, offset: 8, floor: 0 },
  }, wall.id));
  const revised = { ...revisedWall, sections: revisedWall.sections.map((section) => section.id === wall.id
    ? { ...section, wallSiding: { ...plan, panel: sidingPanels[1].product } } : section) };
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(revised)));
  const retail = homeDepotShoppingList(reopened);
  assert.equal(retail.items.find(({ productId }) => productId === drywallCompound.internet)?.quantity, 1);
  assert.equal(retail.items.find(({ productId }) => productId === plan.panel.listing?.internetNumber), undefined);
  const shopping = checklistItems(reopened);
  assert.equal(shopping.items.find(({ id }) => id === drywallCompound.id)?.quantity, 1);
  assert.equal(shopping.items.find(({ id }) => id === sidingPanels[1].product.id)?.quantity, 1);
  assert.ok(shopping.reviews.some(({ id }) => id === plan.panel.id));
  assert.equal(reopened.supplies.find(({ productId }) => productId === drywallCompound.id)?.quantity, 2);
  const manual = addSupply(reopened, plan.panel.id, 1);
  assert.equal(homeDepotShoppingList(manual).items.find(({ productId }) => productId === plan.panel.listing?.internetNumber)?.quantity, 1);
});

test("a stock check preserves reviewed sheet identity and changes availability without changing demand", () => {
  const initial = measuredMaterialWall();
  const stockId = "hd-usg-drywall-half-12";
  const project = previewWallDrywall({ ...initial, store: "4409" }, { wallId: initial.sections[0].id, side: "front",
    floorGap: 0.5, sourceProducts: true, stockId }).project;
  const now = Date.parse("2026-12-03T20:03:00Z");
  const inventory = { material: stockId, name: "Reviewed drywall", price: 10, available: 0, store: "4409",
    zip: project.zip, checkedAt: "2026-12-03T20:00:00Z", url: "https://www.homedepot.com/p/202530306", internetNumber: "202530306" } as const;
  const wrong = { ...inventory, available: 50, url: "https://www.homedepot.com/p/100321591", internetNumber: "100321591" };
  assert.equal(usableInventory({ ...project, inventory: [wrong] }, stockId, now), undefined);
  const checked = { ...project, inventory: [inventory, wrong] };
  const find = (time: number) => checklistItems(checked, time).items.find(({ id }) => id === stockId)!;
  assert.match(find(now).note!, /Out of stock/);
  assert.match(find(now + 86400000).note!, /expired/);
  assert.equal(find(now).url, inventory.url);
  assert.equal(find(now).quantity, find(now + 86400000).quantity);
});
