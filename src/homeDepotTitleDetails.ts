export const homeDepotProductSitemap = "https://www.homedepot.com/sitemap/P/PIPs.xml";

const units = "(?:in|ft|mm|cm)";
const size = `[1-9]\\d{0,3}-${units}`;
const sizes = new RegExp(`(?:^|(?<=[a-z])(?<!-x)-)(${size}(?:-x-${size}){1,2})(?!-x(?:-|$))(?=-|$)`, "gi");
const packs = /(?:^|(?<=[a-z])-)([1-9]\d{0,2})-(pack|count)(?=-|$)/gi;
const measurementUnits = "(?:fl-oz|sq-ft|cu-ft|gal|qt|oz|lbs?|ml|in|ft|mm|cm)";
const measurements = new RegExp(
  `(?:^|(?<=[a-z])(?<!-to)(?<!-through)(?<!-or)-)([1-9]\\d{0,3}-${measurementUnits})(?!-(?:x|to|through|or)(?:-|$))(?=-|$)`,
  "gi",
);

function singleValue(values: string[]) {
  const unique = new Set(values);
  return unique.size === 1 ? values[0] : undefined;
}

export function homeDepotTitleDetails(slug: string) {
  // A URL slug can lose punctuation. Keep explicit whole numbers and units in their original order.
  const dimensions = singleValue(Array.from(slug.matchAll(sizes), ([, text]) =>
    text.toLowerCase().split("-x-").map((side) => side.replace("-", " ")).join(" × ")));
  const pack = singleValue(Array.from(slug.matchAll(packs), ([, count, kind]) => `${count}-${kind.toLowerCase()}`));
  const measurement = /(?:^|-)x(?:-|$)/i.test(slug) ? undefined : singleValue(
    Array.from(slug.matchAll(measurements), ([, text]) => text.toLowerCase().replaceAll("-", " ")),
  );
  return dimensions || pack || measurement
    ? { dimensions, pack, ...(measurement && { measurement }) }
    : undefined;
}
