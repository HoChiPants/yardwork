import type { HomeDepotProductDetails, HomeDepotProjectReference } from "./homeDepotCatalogSchema";
import { fixtureMountingSummary } from "./plumbingFixtureCatalog";
import { homeDepotProductSitemap } from "./homeDepotTitleDetails";

function markdownText(text: string) {
  return text.replace(/[\r\n\t]+/g, " ").replace(/[\\`*_{}\[\]<>|!#]/g, "\\$&");
}

export function homeDepotAdditionalDocuments({ documents, sources }: Pick<HomeDepotProductDetails, "documents" | "sources">) {
  return (documents ?? []).filter(({ name, url }) => !sources.some((source) => source.url === url && source.provider === name));
}

export function homeDepotReferencesMarkdown(references: readonly HomeDepotProjectReference[] = []) {
  if (!references.length) return "";
  const lines = references.flatMap((reference) => {
    const online = "internetNumber" in reference;
    const product = online ? reference.product : reference;
    const identity = online
      ? `[Internet #${reference.internetNumber}](https://www.homedepot.com/p/${reference.internetNumber})`
      : `Store ${reference.store} · ${reference.zip}`;
    const sources = online ? reference.product?.sources ?? [] : [{ ...reference.source, timeBasis: undefined }];
    const documents = online && reference.product ? homeDepotAdditionalDocuments(reference.product) : [];
    const purchase = online && reference.purchasePolicy?.method === "in-store-only" ? reference.purchasePolicy.source : undefined;
    const title = online ? reference.titleDetails : undefined;
    return [
      `- ${markdownText(reference.name)} · ${identity}`,
      ...(product?.model ? [`  - Model · ${markdownText(product.model)}`] : []),
      ...(product?.storeSku ? [`  - Store SKU · ${product.storeSku}`] : []),
      ...(online && reference.product?.upc ? [`  - UPC · ${reference.product.upc}`] : []),
      ...(purchase ? [`  - [Purchase in store only](<${new URL(purchase.url).href.replaceAll(">", "%3E")}>) · Observed ${purchase.observedAt.slice(0, 10)}`] : []),
      ...(title ? [`  - [Details in listing title](<${homeDepotProductSitemap}>) · ${[title.dimensions, title.measurement, title.pack]
        .filter((detail): detail is string => !!detail).map(markdownText).join(" · ")}`] : []),
      ...(product?.specifications ?? []).map(({ group, name, value }) =>
        `  - ${markdownText(group)} · ${markdownText(name)} · ${markdownText(value)}`),
      ...(online && reference.product?.fixtureMounting
        ? [`  - Manufacturer mounting limits · ${markdownText(fixtureMountingSummary(reference.product.fixtureMounting))}`] : []),
      ...documents.map(({ name, url }) =>
        `  - [${markdownText(name)}](<${new URL(url).href.replaceAll(">", "%3E")}>)`),
      ...sources.map(({ provider, url, observedAt, timeBasis }) =>
        `  - [${markdownText(provider)}](<${new URL(url).href.replaceAll(">", "%3E")}>) · ${timeBasis === "published" ? "Published " : "Observed "}${observedAt.slice(0, 10)}`),
    ];
  });
  return `## Saved Home Depot product references\n\n${lines.join("\n")}\n\n`;
}
