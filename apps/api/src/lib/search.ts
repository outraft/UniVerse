/**
 * Case- and accent-insensitive matching that handles Turkish letters, so that
 * "yilmaz" finds "Yılmaz" and "istanbul" finds "İstanbul". The same folding is
 * applied to the column (in SQL) and to the search term (in JS).
 */
import { sql, type AnyColumn, type SQL } from "drizzle-orm";

const FROM = "İIıŞşĞğÜüÖöÇç";
const TO = "iiissgguuoocc";

export function fold(s: string): string {
  return [...s]
    .map((ch) => {
      const i = FROM.indexOf(ch);
      return i === -1 ? ch : TO[i];
    })
    .join("")
    .toLowerCase();
}

export function matches(column: AnyColumn, term: string): SQL {
  const escaped = fold(term).replace(/[\\%_]/g, "\\$&"); // % and _ are literal text here
  return sql`lower(translate(${column}, ${FROM}, ${TO})) like ${`%${escaped}%`}`;
}
