import { useState } from "react";
import type { HomeDepotProductDetails, HomeDepotStockObservation } from "./homeDepotCatalogSchema";
import { wholePurchaseUnits as concreteBagCount } from "./wholePurchaseUnits";

export { concreteBagCount };

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
type BagYield = NonNullable<HomeDepotProductDetails["bagYield"]>;

export function HomeDepotConcreteBagEstimate({ bag, pickup }: { bag: BagYield; pickup?: HomeDepotStockObservation }) {
  const [volume, setVolume] = useState("");
  const [extra, setExtra] = useState("");
  const bags = concreteBagCount(Number(volume), Number(extra), bag.cubicFeetPerBag);
  const pickupSubtotal = bags === undefined || pickup?.price === undefined ? undefined : bags * Math.round(pickup.price * 100);

  return <details className="home-depot-bag-estimate">
    <summary>Estimate concrete bags</summary>
    <p>{bag.dryWeightLb} lb bag · about {bag.cubicFeetPerBag} ft³ mixed volume. <a href={bag.documentUrl} target="_blank" rel="noreferrer">Manufacturer data sheet</a></p>
    <label className="field">Mixed concrete needed (ft³)
      <input type="number" inputMode="decimal" min="0" step="any" value={volume}
        onChange={(event) => setVolume(event.currentTarget.value)} />
    </label>
    <label className="field">Extra volume (%)
      <input type="number" inputMode="decimal" min="0" step="any" placeholder="0" value={extra}
        onChange={(event) => setExtra(event.currentTarget.value)} />
    </label>
    <div role="status">
      {bags !== undefined && <>
        <p><strong>{bags.toLocaleString()} {bags === 1 ? "bag" : "bags"}</strong></p>
        {pickup && pickupSubtotal !== undefined && Number.isSafeInteger(pickupSubtotal) &&
          <p>{dollars.format(pickupSubtotal / 100)} at the recorded pickup price for {pickup.source.storeName ?? `store ${pickup.store}`}.</p>}
      </>}
    </div>
  </details>;
}
