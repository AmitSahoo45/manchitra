/** The method, in the order it happens. */
export function HowItWorks() {
  return (
    <section className="section how" aria-labelledby="how-title">
      <h2 id="how-title">How we tested</h2>
      <ol className="steps">
        <li>
          <h3>The prompt</h3>
          <p>
            Each model reads the plain text “In India, there is a place called” followed by the
            name. Nothing else. We never ask it a question.
          </p>
        </li>
        <li>
          <h3>The numbers</h3>
          <p>
            At the end of the name, every layer of the model holds a long list of numbers. We keep
            them for every layer.
          </p>
        </li>
        <li>
          <h3>The decoder</h3>
          <p>
            A ridge regression learns to turn those numbers into a latitude and a longitude. Places
            are split into five groups by half-degree square, so each guess is for a place the
            decoder never saw, nor any place in the same square. The layer is chosen on 5,000
            separate places.
          </p>
        </li>
        <li>
          <h3>The check</h3>
          <p>
            The same is done with the letters of the name alone, using the best of three decoders.
            A model knows something about a place only when it beats that guess.
          </p>
        </li>
      </ol>
    </section>
  );
}
