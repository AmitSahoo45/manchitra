# Context: glossary

Terms used across code, results and the site. One meaning each.

| Term | Meaning |
|---|---|
| Place | One GeoNames populated place in India, with one position. |
| Namesake group | Places in India that share a name. |
| Main set | Places whose name is unique in India. |
| Tier | City, town or village, by population. |
| Pool | `dev` or `eval`. |
| Prompt | The text given to the model. It ends with the place name. |
| Activation | The vector read at the last token of the name, at one layer. |
| Layer | A depth in the model. Layer 0 is the input embedding. |
| Probe | The linear decoder from activation to position. |
| Spelling floor | The best decoder that sees only the letters of the name, trained on the same places: ridge, gradient boosting or nearest names, whichever is best (in a state's numbers, whichever is best in that state). |
| Gain | Floor error minus probe error, on the same places. |
| Block | A 0.5 degree cell. The unit that is held out. |
| Held-out prediction | A prediction for a place the decoder did not train on. |
| Blank spot | A state where a model's gain is near zero. |
| Family | Indian-built or global. |
| Scorecard | The table of models with their numbers. |
| Site bundle | The files the site loads. |
