import { reviewedWallListing, savedWallListingIssue, wallListingIssue, wallProductBatch, wallProductMatches } from "./wallProductEvidence";
import type { V3 } from "./model";

const abbCatalog = "https://library.e.abb.com/public/5e53c6a80e5f405abf9a17652ea7faaf/7TKK000638_CARLON%20NonMetallicBoxes_US%20LETTER_V4.pdf#page=6";

const deepBox = reviewedWallListing(
  { id: "carlon-wall-b122a", name: "Carlon B122A-UPC new-work box", manufacturer: "Carlon", model: "B122A-UPC", role: "electrical-box" },
  { internetNumber: "202546989", storeSku: "254265" },
  [{ url: "https://empower.abb.com/ecatalog/ec/EN_NA/p/B122A-UPC", facts: {
    "Box height": "3-3/4 in.", "Box width": "2-1/4 in.", "Box depth": "3-1/2 in.", "Volume": "22 cu in",
    "Device opening": "One-gang", "Mounting": "Nails, new work", "Manufacturer UPC": "34481091332",
  } }],
  { "Purchase unit": "One box", "Retailer highlighted volume": "22.5 cu in" },
  "2026-12-03T21:38:09.000Z",
);
deepBox.discrepancies.push("ABB specifies 22 cu in. The retailer highlight gives 22.5 cu in. Check the marking on the delivered box during box-fill review.");

export const wallElectricalBoxes = [
  {
    product: reviewedWallListing(
      { id: "carlon-wall-b118a", name: "Carlon B118A new-work box", manufacturer: "Carlon", model: "B118A", role: "electrical-box" },
      { internetNumber: "202546986" },
      [{ url: "https://empower.abb.com/ecatalog/ec/EN_NA/p/B118A", facts: {
        "Box body": "3-3/4 L × 2-1/4 W × 2-7/8 D in.", "Volume": "18 cu in", "Device opening": "One-gang", "Mounting": "Captive nails, new work",
      } }],
      { "Purchase unit": "One box" },
    ), size: [2.25, 3.75, 2.875] as V3, packCount: 1,
  },
  {
    product: reviewedWallListing(
      { id: "carlon-wall-b120a", name: "Carlon B120A-UPC new-work box", manufacturer: "Carlon", model: "B120A-UPC", role: "electrical-box" },
      { internetNumber: "321828222", storeSku: "847352" },
      [{ url: abbCatalog, facts: {
        "Box body": "3-7/8 L × 2-1/4 W × 3-1/4 D in.", "Volume": "20.0 cu in", "Device opening": "One-gang", "Mounting": "Captive nails, new work",
      } }],
      { "Purchase unit": "100-Pack" },
    ), size: [2.25, 3.875, 3.25] as V3, packCount: 100,
  },
  { product: deepBox, size: [2.25, 3.75, 3.5] as V3, packCount: 1 },
];

export const duplexReceptacle = reviewedWallListing(
  { id: "leviton-wall-t5320-w", name: "Leviton T5320-W duplex receptacle", manufacturer: "Leviton", model: "T5320-W", role: "electrical-device" },
  { internetNumber: "100662608", storeSku: "324243" },
  [{ url: "https://leviton.com/products/t5320-w", facts: { "Device face": "Duplex receptacle", "Device rating": "15 Amp, 125 Volt" } }],
  { "Purchase unit": "1-Pack" },
);
export const duplexPlate = reviewedWallListing(
  { id: "leviton-wall-88003-w", name: "Leviton 88003-W duplex wallplate", manufacturer: "Leviton", model: "88003-W", role: "electrical-plate" },
  { internetNumber: "100025171", storeSku: "223673", retailerModel: "R52-88003-00W" },
  [{ url: "https://leviton.com/content/dam/leviton/distribution-marketing/program-support/ED-G-00213%20MPG%20Growth%20Brochure.pdf#page=30",
    facts: { "Plate opening": "1-Gang Duplex Outlet/Receptacle Wallplate, Standard Size, Thermoset" } }],
  { "Purchase unit": "1-Pack" },
);
export const wallCable = reviewedWallListing(
  { id: "southwire-wall-28827455", name: "Southwire 14/2 NM-B with ground · 250 ft", manufacturer: "Southwire", model: "28827455", role: "electrical-cable" },
  { internetNumber: "100010980", storeSku: "268550" },
  [{ url: "https://www.southwire.com/wire-cable/building-wire/romex-sup-sup-brand-simpull-sup-sup-copper-type-nm-b-cable/p/28827455",
    facts: { "Stock designation": "14-2 CU NM-B WITH GROUND", "Spool length": "250 FT" } }],
  { "Purchase unit": "One 250 ft roll" },
);
export const wallCableLength = 250 * 12;
export const electricalWallProductBatch = wallProductBatch.parse([
  ...wallElectricalBoxes.map(({ product }) => product), duplexReceptacle, duplexPlate, wallCable,
]);

export function knownElectricalBox(saved: Parameters<typeof wallProductMatches>[0]) {
  return wallElectricalBoxes.find(({ product }) => wallProductMatches(saved, product));
}

export function electricalBoxReferenceIssue(reference: Parameters<typeof wallListingIssue>[0], box: (typeof wallElectricalBoxes)[number]) {
  const [width, height, depth] = box.size;
  return wallListingIssue(reference, box.product, { width, height, depth });
}

export function electricalSavedBoxIssue(references: Parameters<typeof savedWallListingIssue>[0], box: (typeof wallElectricalBoxes)[number]) {
  const [width, height, depth] = box.size;
  return savedWallListingIssue(references, box.product, { width, height, depth });
}
