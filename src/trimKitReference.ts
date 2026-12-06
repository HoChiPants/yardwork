const reviewedAt = "2026-12-02T00:00:00.000Z";

export const trimKitStock = [
  {
    id: "hd-primed-pine-trim-1x2-8", name: "Primed pine 1 × 2 · 8 ft",
    manufacturer: "Unbranded retailer listing", model: "347154", sku: "347154",
    internet: "202085978", size: [1.5, 0.719, 96],
    note: "Single square-edge finger-jointed pine board. Actual thickness and width are 0.719 × 1.5 in.",
  },
  {
    id: "hd-primed-screen-mould-3274-8", name: "Primed pine screen moulding · 8 ft",
    manufacturer: "Builders Choice", model: "03274-93096C", sku: null,
    internet: "205576586", size: [0.75, 0.25, 96],
    note: "Single interior moulding, ¼ × ¾ in actual. Yardwork models the rectangular stock envelope.",
  },
  {
    id: "hd-primelinx-trim-1x4-8", name: "PrimeLinx primed pine 1 × 4 · 8 ft",
    manufacturer: "PrimeLinx", model: "252978", sku: "590635",
    internet: "304819679", size: [3.5, 0.719, 96],
    note: "Single square-edge radiata pine board, 0.719 × 3.5 in actual. The listing covers trim, fascia and corner boards.",
  },
  {
    id: "hd-primed-pine-trim-1x4-12", name: "Primed pine 1 × 4 · 12 ft",
    manufacturer: "Unbranded retailer listing", model: "590599", sku: "590599",
    internet: "202105909", size: [3.5, 0.719, 144],
    note: "Single square-edge finger-jointed board. Actual dimensions are 0.719 × 3.5 × 144 in.",
  },
] as const;

export const trimKitProducts = trimKitStock.map((stock) => ({
  ...stock, reviewedAt, listing: `https://www.homedepot.com/p/${stock.internet}`,
}));

const [narrow, moulding, wide, long] = trimKitStock.map(({ id }) => id);

export const trimKitKinds = ["face-frame", "panel-moulding", "edge-trim", "base-trim", "fascia"] as const;
export type TrimKitKind = (typeof trimKitKinds)[number];
export const trimKits = {
  "face-frame": {
    name: "Face frame", description: "Square rails and stiles for an open cabinet or built-in.",
    layout: "butt-frame", stock: [narrow], inset: 0, edge: "top",
  },
  "panel-moulding": {
    name: "Panel moulding", description: "A slim, mitered frame for a flat panel or wall.",
    layout: "miter-frame", stock: [moulding], inset: 2, edge: "top",
  },
  "edge-trim": {
    name: "Edge trim", description: "A clean cap for a shelf front or exposed panel edge.",
    layout: "run", stock: [narrow, moulding], inset: 0, edge: "top",
  },
  "base-trim": {
    name: "Base trim", description: "A wide, square profile for the bottom of a cabinet or wall.",
    layout: "run", stock: [wide, long], inset: 0, edge: "bottom",
  },
  fascia: {
    name: "Fascia", description: "A wide finishing board for an exposed exterior edge.",
    layout: "run", stock: [wide, long], inset: 0, edge: "top",
  },
} as const satisfies Record<TrimKitKind, {
  name: string;
  description: string;
  layout: "run" | "butt-frame" | "miter-frame";
  stock: readonly (typeof trimKitStock)[number]["id"][];
  inset: number;
  edge: "top" | "bottom";
}>;
