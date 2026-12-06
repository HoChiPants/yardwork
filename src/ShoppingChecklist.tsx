import { freshStoreCheck } from "./storeSnapshotTime";
import { useMemo, useState } from "react";
import { bom } from "./engine";
import { plannedRetailPurchases, sourcedSheetPurchaseIssue, wallPurchaseDemands, wallPurchaseHold } from "./handoffPurchases";
import { material, type Project } from "./model";
import { purchaseUnitLabel } from "./purchaseUnits";
import { findRetailerProduct, referenceOffersForProduct, shoppingOfferForMaterial } from "./retailerCatalog";
import { retailerName, retailerSchema, retailerSearch, type Retailer } from "./retailers";
import { purchaseDefinition, supplyRows } from "./supplies";
import { paintPurchaseLines } from "./painting";

export function checklistItems(project: Project, now = Date.now()) {
  const { retailer } = project;
  const rows = bom(project, now), recorded = supplyRows(project, now);
  const wallDemands = wallPurchaseDemands(project);
  const held = recorded.flatMap((row) => {
    const hold = wallPurchaseHold(row, wallDemands);
    return hold ? [{ id: row.productId, ...hold }] : [];
  });
  const stockNote = (checks: readonly { checkedAt: string; available: number; store: string; zip: string }[], quantity: number) => {
    if (!project.store) return;
    const latest = checks.filter(({ store, zip }) => store === project.store && zip === project.zip)
      .sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0];
    if (!latest) return `Store ${project.store} availability is unverified.`;
    if (!freshStoreCheck(latest.checkedAt, now)) return `The stock check for store ${project.store} has expired. Recheck availability.`;
    if (latest.available === 0) return `Out of stock in the latest check for store ${project.store}.`;
    if (latest.available < quantity) return `Store ${project.store} reported ${latest.available} of ${quantity} purchase units.`;
    return `${latest.available} purchase units in the latest check for store ${project.store}.`;
  };
  const supplyStockNote = (id: string, retailerProductId: string | undefined, quantity: number) =>
    retailerProductId ? stockNote(project.supplyInventory.filter((row) =>
      row.productId === id && row.retailer === retailer && row.retailerProductId === retailerProductId), quantity) : undefined;
  const sheetReviews = rows.flatMap(({ id, quantity }) => {
    const issue = quantity > 0 && sourcedSheetPurchaseIssue(project, id);
    return issue ? [{ id, name: material(id).name, issue }] : [];
  });
  const stock = rows.filter(({ id, quantity }) => quantity > 0 && !sheetReviews.some((row) => row.id === id)).map((row) => {
    const item = material(row.id);
    const offer = shoppingOfferForMaterial(item, retailer)?.offer;
    const verified = row.inventory?.url ?? offer?.url ?? row.supplier?.url;
    const listingId = row.inventory?.internetNumber ?? offer?.productId;
    const note = [
      row.onHandStockUnits ? `${row.onHandStockUnits} stock units on hand credited.` : undefined,
      listingId ? stockNote(project.inventory.filter((entry) => entry.material === row.id &&
        (entry.retailer ?? "home-depot") === retailer && entry.internetNumber === listingId), row.quantity) : undefined,
    ].filter(Boolean).join(" ");
    return { id: row.id, name: item.name, quantity: row.quantity, unit: purchaseUnitLabel(item.unit, row.quantity),
      url: verified ?? retailerSearch(retailer, item.search), verified: Boolean(verified), note };
  });
  const supplies = recorded.flatMap((row) => {
    const hold = held.find(({ id }) => id === row.productId);
    const quantity = row.quantity - (hold?.withheld ?? 0);
    if (row.isTool || !quantity) return [];
    return [{ id: row.productId, name: row.name, quantity, unit: purchaseUnitLabel(row.purchaseUnit, quantity),
      url: row.offer?.url ?? retailerSearch(retailer, row.name), verified: Boolean(row.offer),
      note: supplyStockNote(row.productId, row.offer?.productId, quantity),
    }];
  });
  const needs = plannedRetailPurchases(project, rows, recorded);
  const planned = needs.flatMap((row) => {
    if (!row.missing || row.required === null) return [];
    const product = findRetailerProduct(row.id);
    if (product?.category === "tool") return [];
    const offer = product && referenceOffersForProduct(product).find((entry) => entry.retailer === retailer);
    const name = row.name.split(" · ")[0];
    const note = [`${row.basis}. Confirm the details before buying.`, supplyStockNote(row.id, offer?.productId, row.required)]
      .filter(Boolean).join(" ");
    const unit = purchaseUnitLabel(purchaseDefinition(row.id)?.purchaseUnit ?? "purchase unit", row.required);
    return [{ id: row.id, name, quantity: row.required, unit, note,
      url: offer?.url ?? retailerSearch(retailer, name), verified: Boolean(offer) }];
  });
  const withPlannedDemand = new Set(planned.map(({ id }) => id));
  return { items: [...stock, ...supplies.filter(({ id }) => !withPlannedDemand.has(id)), ...planned], reviews: [
    ...needs.filter(({ id, missing }) => missing === null && !held.some((hold) => hold.id === id)),
    ...held.map(({ id, name, reason }) => ({ id, name, issue: reason })),
    ...sheetReviews,
  ] };
}

function readChecks(key: string) {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(stored)) return new Set<string>(stored.filter((entry) => typeof entry === "string"));
  } catch {}
  return new Set<string>();
}

export function ShoppingChecklist({ project, inventoryTick = 0, onRetailer, onDownload }: {
  project: Project;
  inventoryTick?: number;
  onRetailer: (retailer: Retailer) => void;
  onDownload: (text: string) => void;
}) {
  const storageKey = `yardwork/shopping/${project.id}/${project.retailer}`;
  const [checked, setChecked] = useState(() => readChecks(storageKey));
  const { items, reviews } = useMemo(() => checklistItems(project), [project, inventoryTick]);
  const painting = useMemo(() => paintPurchaseLines(project), [project]);
  const checkKey = ({ id, quantity }: (typeof items)[number]) => `${id}/${quantity}`;
  const retailer = retailerName(project.retailer);
  function toggle(id: string, done: boolean) {
    const next = new Set(checked);
    if (done) next.add(id);
    else next.delete(id);
    setChecked(next);
    try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch {}
  }
  return <>
    <h2 id="modal-title">Shopping checklist</h2>
    <label className="field">Shopping retailer
      <select value={project.retailer} onChange={(event) => onRetailer(retailerSchema.parse(event.target.value))}>
        <option value="home-depot">Home Depot</option>
        <option value="lowes">Lowe's</option>
      </select>
    </label>
    {items.length ? <ul className="handoff-items" aria-label={`${retailer} shopping checklist`}>
      {items.map((item) => <li key={item.id}>
        <label className="inline shopping-check-row"><input type="checkbox" checked={checked.has(checkKey(item))}
          onChange={(event) => toggle(checkKey(item), event.target.checked)} />
          <strong>{item.quantity} {item.unit} · {item.name}</strong>
        </label>
        {item.note && <span>{item.note}</span>}
        <a href={item.url} target="_blank" rel="noreferrer">{item.verified ? "Product reference" : `Search ${retailer}`}</a>
      </li>)}
    </ul> : !painting.length && <p>No material purchases are listed for this build.</p>}
    {!!painting.length && <section className="field-section" aria-label="Paint estimates">
      <h3>Paint estimates</h3>
      <ul>{painting.map((line) => <li key={line}>{line}</li>)}</ul>
    </section>}
    {reviews.length > 0 && <details className="field-section"><summary>Quantities to review</summary>
      <ul>{reviews.map(({ id, name, issue }) => <li key={id}>{name}. {issue ?? "Confirm the required quantity."}</li>)}</ul>
    </details>}
    {(items.length > 0 || painting.length > 0 || reviews.length > 0) && <button className="button secondary" type="button" onClick={() => onDownload([retailer,
      ...items.map((item) => `[${checked.has(checkKey(item)) ? "x" : " "}] ${item.quantity} ${item.unit} · ${item.name}${item.note ? ` (${item.note})` : ""}\n${item.verified ? "Product reference" : "Retailer search"} · ${item.url}`),
      ...(painting.length ? ["Paint estimates", ...painting] : []),
      ...(reviews.length ? ["Quantities to review", ...reviews.map(({ name, issue }) => `${name} · ${issue ?? "Confirm the required quantity."}`)] : []),
    ].join("\n\n"))}>Download checklist</button>}
  </>;
}
