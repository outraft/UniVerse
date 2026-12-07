/**
 * Who counts as a university student: an address under *.edu.tr, or under a
 * domain listed in EXTRA_STUDENT_DOMAINS. Ownership of the address is then
 * proven with an emailed code.
 */

/** Display names for common universities; others are shown by their domain. */
const KNOWN: Record<string, string> = {
  "boun.edu.tr": "Boğaziçi University",
  "itu.edu.tr": "Istanbul Technical University",
  "metu.edu.tr": "Middle East Technical University",
  "hacettepe.edu.tr": "Hacettepe University",
  "ankara.edu.tr": "Ankara University",
  "ege.edu.tr": "Ege University",
  "deu.edu.tr": "Dokuz Eylül University",
  "yildiz.edu.tr": "Yıldız Technical University",
  "marmara.edu.tr": "Marmara University",
  "istanbul.edu.tr": "Istanbul University",
  "gazi.edu.tr": "Gazi University",
};

/**
 * Maps an email to its university domain, or null if it is not a student one.
 * Subdomains collapse onto the university: ogr.itu.edu.tr -> itu.edu.tr.
 * Expects a lowercased, already format-validated address.
 */
export function universityDomain(email: string, extraDomains: string[]): string | null {
  const domain = email.slice(email.lastIndexOf("@") + 1);
  const extra = extraDomains.map((d) => d.toLowerCase()).find((d) => domain === d || domain.endsWith(`.${d}`));
  if (extra) return extra;
  const labels = domain.split(".");
  return labels.length >= 3 && domain.endsWith(".edu.tr") ? labels.slice(-3).join(".") : null;
}

export const universityName = (domain: string) => KNOWN[domain] ?? domain;
