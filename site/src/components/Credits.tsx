import type { ModelEntry } from "../lib/data";

const LLAMA_LICENCES: [prefix: string, name: string, href: string][] = [
  [
    "llama31",
    "Llama 3.1 Community License",
    "https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE",
  ],
  [
    "llama32",
    "Llama 3.2 Community License",
    "https://github.com/meta-llama/llama-models/blob/main/models/llama3_2/LICENSE",
  ],
];

/** Place-data credit, and "Built with Llama" when a Llama model is shown (release/LICENCES.md). */
export function Credits({ models }: { models: ModelEntry[] }) {
  const llama = LLAMA_LICENCES.filter(([prefix]) => models.some((m) => m.key.startsWith(prefix)));
  return (
    <div className="credits" id="credits">
      <p>
        Place names and positions: <a href="https://www.geonames.org/">GeoNames</a>, licensed
        under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. The place set
        on this page is derived from it. Models: the open weights named above, used under their
        licences. Type: <a href="https://github.com/EkType/Anek">Anek Latin</a> by Ek Type,
        under the <a href="fonts/OFL-anek-latin.txt">SIL Open Font License 1.1</a>.
      </p>
      {llama.length > 0 && (
        <p>
          Built with Llama:{" "}
          {llama.map(([prefix, name, href], i) => (
            <span key={prefix}>
              {i > 0 && ", "}
              <a href={href}>{name}</a>
            </span>
          ))}
          .
        </p>
      )}
    </div>
  );
}
