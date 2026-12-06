// Read the already-rendered cards in a Home Depot pickup-today category.
// Pass the store number, label and ZIP from the store's official location page.
function readHomeDepotCategoryCards({ store, label, zip }) {
  const header = document.querySelector('[aria-label="Open drawer to view my store"]')?.innerText.trim();
  const searchZip = document.querySelector('[aria-label="Open drawer to update zip code"]')?.innerText.trim();
  if (header?.split("\n")[0] !== label || searchZip !== zip) {
    throw Error("The displayed store or ZIP does not match the requested scope.");
  }

  const rows = [];
  for (const heading of document.querySelectorAll("h3")) {
    const link = heading.closest("a");
    if (link?.origin !== location.origin || !heading.getClientRects().length) continue;
    const internetNumber = link.pathname.match(/^\/p\/(?:[^/]+\/)?([1-9]\d{8})\/?$/)?.[1];
    if (!internetNumber) continue;

    let card = heading;
    while (card && card.querySelectorAll("h3").length <= 1 && !/^Pickup: /m.test(card.innerText ?? "")) {
      card = card.parentElement;
    }
    if (!card || card.querySelectorAll("h3").length !== 1) continue;
    const pickup = card.innerText.match(/^Pickup: ([1-9]\d{0,2}(?:,\d{3})*|[1-9]\d*) in stock at (.+)$/m);
    if (!pickup || pickup[2].trim() !== label) continue;

    const quantity = Number(pickup[1].replaceAll(",", ""));
    const beforePickup = card.innerText.split("Pickup:")[0];
    const price = beforePickup.match(/^\$\s*([\d,]+)\s*\.\s*(\d{2})(?=\s*$)/m);
    const cents = beforePickup.match(/^\s*(\d{1,2})\s*¢\s*$/m);
    const dollars = price ? Number(`${price[1].replaceAll(",", "")}.${price[2]}`) : cents ? Number(cents[1]) / 100 : null;
    const model = card.innerText.match(/^Model# ([^\n]+)$/m)?.[1]?.trim() || null;
    rows.push([internetNumber, quantity, pickup[2].trim(), dollars, model]);
  }
  return { store, header, searchZip, sourceUrl: location.href, observedAt: new Date().toISOString(), rows };
}
