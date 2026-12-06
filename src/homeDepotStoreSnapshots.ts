import { z } from "zod";
import { homeDepotShoppingList } from "./handoff";
import { inventorySchema, type Project } from "./model";
import { recordMaterialObservation } from "./storeSnapshotFiles";
import { recordSupplyInventory } from "./supplies";
import { storeProductLocationSchema } from "./storeProductLocation";
import { homeDepotStockEvidence, homeDepotStockObservation, type HomeDepotStockObservation } from "./homeDepotCatalogSchema";
import { freshStoreCheck } from "./storeSnapshotTime";

const observationSchema = z.strictObject({
  productId: z.string(),
  price: z
    .number()
    .finite()
    .nonnegative()
    .max(100000, "Enter a price of at most $100,000."),
  available: z
    .number()
    .int("Enter whole purchase units.")
    .nonnegative()
    .max(1000000),
  location: storeProductLocationSchema.optional(),
  evidence: homeDepotStockEvidence.optional(),
});
const snapshotBatchSchema = z.strictObject({
  store: z.string().trim().min(1, "Enter the Home Depot store.").max(80),
  zip: z.string().regex(/^\d{5}$/, "Enter a five-digit ZIP code."),
  checkedAt: z.iso.datetime(),
  observations: observationSchema
    .array()
    .min(1, "Enter at least one price and quantity.")
    .max(200),
});
export type HomeDepotSnapshotBatch = z.infer<typeof snapshotBatchSchema>;

/** Apply a single set of observations to the products on the current handoff. */
export function recordHomeDepotStoreSnapshots(
  project: Project,
  input: unknown,
  now = Date.now(),
): Project {
  const { store, zip, checkedAt, observations } =
    snapshotBatchSchema.parse(input);
  if (Date.parse(checkedAt) > now)
    throw Error("The check time cannot be in the future.");
  if (
    new Set(observations.map(({ productId }) => productId)).size !==
    observations.length
  )
    throw Error("Enter one observation per Home Depot product.");

  const items = new Map(
    homeDepotShoppingList(project).items.map((item) => [item.productId, item]),
  );
  let next = { ...project, store, zip };
  for (const { productId, price, available, location, evidence } of observations) {
    const item = items.get(productId);
    if (!item)
      throw Error(
        `Home Depot product ${productId} is no longer on the current purchase list. Reopen the store check.`,
      );
    const common = {
      retailer: "home-depot",
      store,
      zip,
      checkedAt,
      price,
      available,
      url: item.url,
      ...(location && { location }),
      ...(evidence && { evidence }),
    };
    const { source } = item;
    if (source.kind === "supply") {
      next = recordSupplyInventory(next, {
        ...common,
        productId: source.id,
        retailerProductId: productId,
      }, now);
    } else {
      const observation = inventorySchema.parse({
        ...common,
        material: source.id,
        internetNumber: productId,
        name: item.description,
      });
      next = recordMaterialObservation(next, observation, now);
    }
  }
  return next;
}

export function catalogPickupForProject(
  project: Pick<Project, "store" | "zip">,
  observation: HomeDepotStockObservation,
  now = Date.now(),
) {
  return observation.channel === "pickup"
    && observation.store === project.store.trim() && observation.zip === project.zip
    && observation.currency === "USD" && observation.price !== undefined && observation.price <= 100000
    && observation.quantity !== undefined && observation.quantity <= 1000000
    && observation.availability !== "unknown" && freshStoreCheck(observation.source.observedAt, now);
}

export function recordHomeDepotCatalogPickup(project: Project, input: unknown, now = Date.now()) {
  const observation = homeDepotStockObservation.parse(input);
  if (!catalogPickupForProject(project, observation, now))
    throw Error("Use a recent pickup price and quantity for the project's selected store and ZIP.");
  if (project.retailer !== "home-depot" || !homeDepotShoppingList(project).items.some(
    (item) => item.productId === observation.internetNumber && !item.suggested,
  )) throw Error("Add the exact Home Depot product to the purchase list first.");
  const { store, zip, price, quantity, aisle, bay, source, internetNumber } = observation;
  return recordHomeDepotStoreSnapshots(project, {
    store, zip, checkedAt: source.observedAt,
    observations: [{
      productId: internetNumber, price, available: quantity, evidence: source,
      ...(aisle && { location: { aisle, ...(bay && { bay }) } }),
    }],
  }, now);
}
