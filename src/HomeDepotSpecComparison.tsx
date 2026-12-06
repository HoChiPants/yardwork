import { useId, useState } from "react";
import type { HomeDepotProductDetails, HomeDepotProjectReference } from "./homeDepotCatalogSchema";
import { homeDepotReferenceKey } from "./homeDepotCatalogSchema";

type Specification = HomeDepotProductDetails["specifications"][number];

const unitSuffix = /\s+\((?:a|amp|amps|v|vac|vdc|w|kw|ma|mm|cm|in\.?|ft\.?|oz\.?|lb\.?|lbs\.?|gal\.?|cfm|psi|sq\.? ft\.?|cu\.? ft\.?)\)$/iu;

function specificationFields(specifications: Specification[]) {
  const fields = new Map<string, Specification[]>();
  for (const spec of specifications) {
    const key = spec.name.normalize("NFKC").trim().replace(/\s+/gu, " ").replace(unitSuffix, "").toLowerCase();
    const values = fields.get(key) ?? [];
    if (!values.some(({ group, name, value }) => group === spec.group && name === spec.name && value === spec.value)) values.push(spec);
    fields.set(key, values);
  }
  return fields;
}

function sameReportedValues(first: Specification[] = [], second: Specification[] = []) {
  const reported = ({ name, value }: Specification) => JSON.stringify([
    value.trim().replace(/\s+/gu, " "), name.match(unitSuffix)?.[0].trim() ?? "",
  ]);
  const left = new Set(first.map(reported));
  const right = new Set(second.map(reported));
  return left.size === right.size && [...left].every((value) => right.has(value));
}

export function HomeDepotSpecComparison({ references }: { references: HomeDepotProjectReference[] }) {
  const [leftKey, setLeftKey] = useState("");
  const [rightKey, setRightKey] = useState("");
  const [filter, setFilter] = useState("");
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const comparisonId = useId();
  const choices = references.flatMap((reference) => {
    const specifications = "internetNumber" in reference ? reference.product?.specifications : reference.specifications;
    if (!specifications?.length) return [];
    const identity = "internetNumber" in reference ? `Internet #${reference.internetNumber}` : `Store ${reference.store} · SKU ${reference.storeSku}`;
    return [{ key: homeDepotReferenceKey(reference), name: reference.name, identity, specifications }];
  });
  if (choices.length < 2) return null;

  const left = choices.find(({ key }) => key === leftKey) ?? choices[0];
  const right = choices.find(({ key }) => key === rightKey && key !== left.key) ?? choices[left.key === choices[0].key ? 1 : 0];
  const leftFields = specificationFields(left.specifications);
  const rightFields = specificationFields(right.specifications);
  const search = filter.trim().toLowerCase();
  const matchingFields = [...new Set([...leftFields.keys(), ...rightFields.keys()])].filter((key) => key.includes(search)).sort();
  const fields = differencesOnly ? matchingFields.filter((key) => !sameReportedValues(leftFields.get(key), rightFields.get(key))) : matchingFields;

  return <details className="home-depot-spec-comparison">
    <summary>Compare saved specifications</summary>
    {choices.length > 2 && <div className="home-depot-spec-options">
      <div className="field">
        <label htmlFor={`${comparisonId}-first`}>First product</label>
        <select id={`${comparisonId}-first`} value={left.key} onChange={(event) => setLeftKey(event.currentTarget.value)}>
          {choices.map(({ key, name, identity }) => <option key={key} value={key} disabled={key === right.key}>{name} · {identity}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${comparisonId}-second`}>Second product</label>
        <select id={`${comparisonId}-second`} value={right.key} onChange={(event) => setRightKey(event.currentTarget.value)}>
          {choices.map(({ key, name, identity }) => <option key={key} value={key} disabled={key === left.key}>{name} · {identity}</option>)}
        </select>
      </div>
    </div>}
    <label className="field">Filter specification names
      <input type="search" value={filter} onChange={(event) => setFilter(event.currentTarget.value)} />
    </label>
    <label className="checkbox-field">
      <input type="checkbox" checked={differencesOnly} onChange={(event) => setDifferencesOnly(event.currentTarget.checked)} />
      Show differing or missing values
    </label>
    {fields.length ? <div className="home-depot-spec-table" role="region" aria-label="Saved specification comparison" tabIndex={0}>
      <table>
        <thead><tr><th scope="col">Field</th>
          <th scope="col">{left.name}<small>{left.identity}</small></th>
          <th scope="col">{right.name}<small>{right.identity}</small></th>
        </tr></thead>
        <tbody>{fields.map((key) => {
          const pair = [leftFields.get(key), rightFields.get(key)];
          return <tr key={key}>
            <th scope="row">{(pair[0] ?? pair[1])?.[0].name.replace(unitSuffix, "")}</th>
            {pair.map((values, side) => <td key={side}>
              {values ? values.map(({ group, name, value }) => <div key={JSON.stringify([group, name, value])}>
                {value}<small>{group}{unitSuffix.test(name) && ` · ${name}`}</small>
              </div>) : <span aria-label="No saved value">—</span>}
            </td>)}
          </tr>;
        })}</tbody>
      </table>
    </div> : <p role="status">{matchingFields.length ? "The matching specifications have the same values." : "No saved specification names match."}</p>}
  </details>;
}
