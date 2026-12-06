import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";

export function homeDepotKeywordFilename(catalogFilename: string) {
  return `${catalogFilename}.keywords.sqlite`;
}

export function searchHomeDepotKeywords(filename: string, term: string, after: number, limit: number, completedAt: string) {
  if ((statSync(filename, { throwIfNoEntry: false })?.mtimeMs ?? 0) < Date.parse(completedAt)) return undefined;
  const words = term.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? [];
  if (!words.length) return [];
  const prefixTerms = words.map((word) => `"${word}"*`).join(" AND ");
  const sql = `SELECT rowid FROM keywords WHERE keywords MATCH '${prefixTerms}'
    AND rowid > ${after} ORDER BY rowid LIMIT ${limit};`;
  const search = spawnSync("sqlite3", ["-batch", "-readonly", filename, sql], { encoding: "utf8", timeout: 15000 });
  if (search.error || search.status !== 0) return undefined;
  return search.stdout.split(/\s/).filter((value) => /^[1-9]\d{8}$/.test(value)).map(Number);
}
