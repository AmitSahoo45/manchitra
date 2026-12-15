# Spelling floor: block split, eval pool

13,802 places (city, town, village), 5 folds over 1,161 blocks of 0.5 degrees. Median error in km with a 95% interval (bootstrap over blocks).

| Decoder | All places | city | town | village | within 100 km |
|---|---|---|---|---|---|
| spelling, ridge | 539 (525 to 560) | 583 | 553 | 536 | 2.6% |
| spelling, gbt | 623 (601 to 645) | 677 | 642 | 616 | 2.0% |
| centre of India | 874 (817 to 953) | 810 | 1002 | 848 | 0.4% |
| centre of state | 132 (123 to 141) | 162 | 154 | 128 | 35.2% |

Floor (the better spelling decoder): spelling, ridge, median 539 km.

The floor grid was widened after this table (owner decision, 14 Dec). A rerun with the widened grid (15 Dec) gives identical predictions, so the table stands. Task 8 reports give their own floor beside each accuracy number.
