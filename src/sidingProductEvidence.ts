import { reviewedWallListing, savedWallListingIssue, wallListingIssue, wallProductBatch, type WallProductEvidence } from "./wallProductEvidence";

const plyGemSpec = "https://www.plygem.com/wp-content/uploads/shared/Widen%20Assets/Ply%20Gem%20Performance%20Collection%20Website/Technical%20Docs/Ply-Gem-Performance-Collection-Spec-Guide.pdf";
export const sidingInstallation = "https://www.plygem.com/wp-content/uploads/shared/Widen%20Assets/Ply%20Gem%20Surfaces%20Website/Ply-Gem-Performance-Collection-Installation-Guide.pdf";
const performanceInstallation = "https://www.plygem.com/wp-content/uploads/2021/12/PGPC-Installation-Guide-2022.pdf";
const windowTrimReviewedAt = "2026-12-03T22:44:18.000Z";
const panelSpec = `${plyGemSpec}#page=13`;

export const sidingPanels = [
  {
    product: reviewedWallListing(
      { id: "ply-gem-pc4004h", name: "Ply Gem Transformations Double 4 white", manufacturer: "Ply Gem", model: "PC4004H", role: "siding-panel" },
      { internetNumber: "301837334", storeSku: "1002555013" },
      [{ url: panelSpec, facts: { "Profile code": "PC40", "Nominal thickness": ".040 in.", "Exposure per lap": "4 in.",
        "Panel length": "12 ft 6 in.", "Carton": "24 Pcs./Ctn. · 2 Sqs./Ctn." } }],
      { "Listed overall width": "9.23 in.", "Purchase unit": "Carton (24-Pieces)" },
    ),
    exposure: 8, length: 150, piecesPerCarton: 24, coverage: 200,
  },
  {
    product: reviewedWallListing(
      { id: "ply-gem-pcd4504h", name: "Ply Gem Transformations Double 4½ Dutch Lap white", manufacturer: "Ply Gem", model: "PCD4504H", role: "siding-panel" },
      { internetNumber: "301837425", storeSku: "1002560543" },
      [{ url: panelSpec, facts: { "Profile code": "PCD45", "Nominal thickness": ".040 in.", "Exposure per lap": "4-1/2 in.",
        "Panel length": "12 ft 1 in.", "Carton": "22 Pcs./Ctn. · 2 Sqs./Ctn." } }],
      { "Listed overall width": "10.21 in.", "Purchase unit": "Carton (22-Pieces)" },
    ),
    exposure: 9, length: 145, piecesPerCarton: 22, coverage: 200,
  },
];
export const sidingStarter = reviewedWallListing(
  { id: "ply-gem-vs1200h", name: "Ply Gem vinyl starter strip", manufacturer: "Ply Gem", model: "VS1200H", role: "siding-starter" },
  { internetNumber: "202821196", storeSku: "438401" },
  [{ url: `${plyGemSpec}#page=22`, facts: { "Profile code": "VS12", "Length": "12 ft 6 in." } }],
  { "Product length": "150 in", "Purchase unit": "One strip" },
);
export const sidingJChannel = reviewedWallListing(
  { id: "ply-gem-vjc58104h", name: "Ply Gem white ⅝ in J-channel", manufacturer: "Ply Gem", model: "VJC58104H", role: "siding-trim" },
  { internetNumber: "202666289", storeSku: "451552" },
  [{ url: `${performanceInstallation}#page=36`, facts: { "Window surround": "Bottom, sides and top receive J-channel where the window has no built-in receiver" } }],
  { "Title length": "12.6 ft", "Product length": "150 in", "Pack size": "1", "Channel": "5/8 in." }, windowTrimReviewedAt,
);
sidingJChannel.discrepancies.push("The title says 12.6 ft. The retailer specification says 150 in. Use 150 in for estimating and measure the delivered trim.");
export const sidingFinishTrim = reviewedWallListing(
  { id: "ply-gem-vft04h", name: "Ply Gem white vinyl finish trim", manufacturer: "Ply Gem", model: "VFT04H", role: "siding-trim" },
  { internetNumber: "202821191", storeSku: "438272" },
  [{ url: `${performanceInstallation}#page=46`, facts: { "Use": "Receive cut siding beneath a window; utility trim can be used with J-channel" } }],
  { "Product length": "150 in", "Pack size": "1", "Overall width": "1.5 in." }, windowTrimReviewedAt,
);
export const sidingTrimLength = 150;
export const sidingWallProductBatch = wallProductBatch.parse([
  ...sidingPanels.map(({ product }) => product), sidingStarter, sidingJChannel, sidingFinishTrim,
]);

export function sidingPanelReferenceIssue(reference: Parameters<typeof wallListingIssue>[0], profile: (typeof sidingPanels)[number]) {
  return wallListingIssue(reference, profile.product, {
    length: profile.length, thickness: 0.04, exposure: profile.exposure, "exposure per lap": profile.exposure / 2,
  });
}

export function sidingSavedPurchaseIssue(references: Parameters<typeof savedWallListingIssue>[0], product: WallProductEvidence) {
  const profile = sidingPanels.find((panel) => panel.product.id === product.id);
  const reference = references?.find((row) => "internetNumber" in row && row.internetNumber === product.listing?.internetNumber);
  if (!reference) return;
  return profile ? sidingPanelReferenceIssue(reference, profile) : wallListingIssue(reference, product, { length: sidingTrimLength });
}
