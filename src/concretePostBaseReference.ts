export const aba44Standoff = {
  material: "simpson-aba44z-standoff",
  model: "ABA44",
  size: [3.5, 1, 3.5],
  source: "https://icc-es.org/wp-content/uploads/report-directory/ESR-3096.pdf#page=14",
  installation: "https://www.strongtie.com/resources/product-installers-guide/aba-installation",
  revision: "ESR-3096 Table 16 · January 2026",
  compressionReport: "ESR-3096 Table 16",
  uplift: 610,
  download: 6000,
  anchorDiameter: 0.5,
} as const;

export const cpt44Standoff = {
  material: "simpson-cpt44z-standoff",
  model: "CPT44Z",
  size: [3.5, 1, 3.5],
  source: "https://www.strongtie.com/retrofitpostbases_postbases/cptz_base/p/cptz",
  installation: "https://www.strongtie.com/resources/product-installers-guide/cptz-installation",
  revision: "Simpson C-C-2026 · pp. 78–79",
  evaluationReport: "https://icc-es.org/wp-content/uploads/report-directory/ESR-1622.pdf#page=9",
  compressionReport: "ESR-1622 Table 4",
  compressionRevision: "ESR-1622 Table 4 · January 2026",
  uplift: 3035,
  download: 9805,
  f1: 600,
  f2: 605,
  postEngagementIn: 5.75,
} as const;

export const concretePostBases = [aba44Standoff, cpt44Standoff] as const;
export type ConcretePostBase = (typeof concretePostBases)[number];

export function concretePostBaseForMaterial(material: string | undefined) {
  return concretePostBases.find((base) => material === base.material);
}

export function concretePostBaseForModel(model: string | undefined) {
  return concretePostBases.find((base) => model === base.model);
}
