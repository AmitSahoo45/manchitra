/** Always visible, not behind a link (design 11). */
export function Limits({ total }: { total: number }) {
  return (
    <section className="section limits" aria-labelledby="limits-title">
      <h2 id="limits-title">What this is, and what it is not</h2>
      <ul>
        <li>
          This is a scatter plot of {total.toLocaleString("en-IN")} place points from GeoNames. It
          is not a map and shows no boundaries.
        </li>
        <li>
          A gold dot is the output of a small decoder we trained on numbers read inside the
          model. It is not something the model said.
        </li>
        <li>
          Every dot is a held-out guess: the decoder never saw that place, or any place in the
          same half-degree square, while it was trained.
        </li>
        <li>
          Every model number sits beside a spelling-only guess on the same places. A model only
          knows something about a place when it beats the letters of the name.
        </li>
        <li>
          Names that two or more places in India share are left out. Population figures and
          positions come from GeoNames and may be wrong for some villages.
        </li>
      </ul>
    </section>
  );
}
