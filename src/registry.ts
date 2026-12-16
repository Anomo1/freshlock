export interface KnownSource {
  match: RegExp;
  source: string;
  note: string;
}

const raw = (path: string) => `https://raw.githubusercontent.com/${path}`;

/**
 * Data files that many projects copy, found by file name. `freshlock init` downloads
 * them and compares, because a matching name alone proves nothing.
 */
export const KNOWN_SOURCES: KnownSource[] = [
  { match: /public_suffix_list[^/]*\.(dat|txt)$/i, source: "https://publicsuffix.org/list/public_suffix_list.dat", note: "Public Suffix List" },
  { match: /tlds?[^/]*\.txt$/i, source: "https://data.iana.org/TLD/tlds-alpha-by-domain.txt", note: "IANA top-level domains" },
  { match: /(cacert|ca-bundle)[^/]*\.(pem|crt)$/i, source: "https://curl.se/ca/cacert.pem", note: "Mozilla CA certificates" },
  { match: /disposable[^/]*\.(txt|conf)$/i, source: raw("disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf"), note: "Disposable email domains" },
  { match: /countr(y|ies)[^/]*\.json$/i, source: raw("mledoze/countries/master/countries.json"), note: "Countries (mledoze)" },
  { match: /countr(y|ies)[^/]*\.csv$/i, source: raw("datasets/country-codes/main/data/country-codes.csv"), note: "Country codes (ISO 3166)" },
  { match: /currenc(y|ies)[^/]*\.csv$/i, source: raw("datasets/currency-codes/main/data/codes-all.csv"), note: "Currency codes (ISO 4217)" },
  { match: /languages?[^/]*full[^/]*\.csv$/i, source: raw("datasets/language-codes/main/data/language-codes-full.csv"), note: "Language codes (ISO 639-2)" },
  { match: /languages?[^/]*\.csv$/i, source: raw("datasets/language-codes/main/data/language-codes.csv"), note: "Language codes (ISO 639-1)" },
  { match: /languages?\.ya?ml$/i, source: raw("github-linguist/linguist/main/lib/linguist/languages.yml"), note: "Programming languages (Linguist)" },
  { match: /(tz|time[-_]?zones?)[^/]*\.json$/i, source: raw("vvo/tzdb/main/raw-time-zones.json"), note: "Time zones (vvo/tzdb)" },
  { match: /user[-_]?agents?[^/]*\.json$/i, source: raw("intoli/user-agents/main/src/user-agents.json.gz"), note: "User agents (intoli)" },
  { match: /emojis?[^/]*\.json$/i, source: raw("github/gemoji/master/db/emoji.json"), note: "Emoji (GitHub gemoji)" },
  { match: /(mime[-_]?(types?|db)|db)\.json$/i, source: raw("jshttp/mime-db/master/db.json"), note: "MIME types (mime-db)" },
  { match: /(spdx|licenses?)[^/]*\.json$/i, source: raw("spdx/license-list-data/main/json/licenses.json"), note: "SPDX licenses" },
  { match: /caniuse[^/]*\.json$/i, source: raw("Fyrd/caniuse/main/data.json"), note: "Can I use" },
  { match: /airports?[^/]*\.csv$/i, source: "https://davidmegginson.github.io/ourairports-data/airports.csv", note: "Airports (OurAirports)" },
  { match: /oui[^/]*\.csv$/i, source: "https://standards-oui.ieee.org/oui/oui.csv", note: "MAC address vendors (IEEE)" },
  { match: /(satellites?|omm)[^/]*\.json$/i, source: "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json", note: "Active satellites (CelesTrak)" },
];

export function suggestSource(file: string): KnownSource | null {
  const name = file.slice(file.lastIndexOf("/") + 1);
  return KNOWN_SOURCES.find(({ match }) => match.test(name)) ?? null;
}
