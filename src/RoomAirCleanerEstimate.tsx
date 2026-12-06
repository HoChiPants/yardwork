import { useState } from "react";
import { roomCleanAirChanges, type RoomAirCleanerRating } from "./roomAirCleanerCatalog";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function RoomAirCleanerEstimate({ ratings, initiallyOpen = false }: {
  ratings: readonly RoomAirCleanerRating[];
  initiallyOpen?: boolean;
}) {
  const [key, setKey] = useState("");
  const [area, setArea] = useState("");
  const [height, setHeight] = useState("");
  const rating = ratings.find((value) => key === value.key) ?? ratings[0];
  if (!rating) return null;
  const changes = roomCleanAirChanges(rating.rate, Number(area), Number(height));

  return <details className="design-tests-extras" open={initiallyOpen || undefined}>
    <summary>Room air cleaning</summary>
    <label>Air purifier and particle
      <select value={rating.key} onChange={(event) => setKey(event.currentTarget.value)}>
        {ratings.map(({ key, name, particle, rate }) =>
          <option key={key} value={key}>{name} · {particle} · {rate} CFM</option>)}
      </select>
    </label>
    <label>Room floor area (sq ft)
      <input type="number" value={area} min="0" step="any" onChange={(event) => setArea(event.currentTarget.value)} />
    </label>
    <label>Ceiling height (ft)
      <input type="number" value={height} min="0" step="any" onChange={(event) => setHeight(event.currentTarget.value)} />
    </label>
    {changes !== undefined && <dl className="design-tests-metrics" aria-live="polite">
      <div><dt>Equivalent clean-air changes per hour</dt><dd>{number.format(changes)}</dd></div>
    </dl>}
    <p>Estimate based on the published {rating.particle.toLowerCase()} test rate and a well-mixed room at your entered volume. <a
      href={rating.source.url} target="_blank" rel="noreferrer">Published test data</a></p>
  </details>;
}
