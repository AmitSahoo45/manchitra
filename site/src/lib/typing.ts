/**
 * What the opening's prompt shows at each tick: each name typed, held and cleared, then `last`
 * typed, where the prompt stops. With `again` (a town picked after the opening), only `last` is
 * typed, from a cleared prompt.
 */
export function typingSteps(names: string[], last: string, again: boolean): string[] {
  const steps: string[] = again ? [""] : [];
  for (const name of again ? [last] : [...names, last]) {
    for (let i = 1; i <= name.length; i++) steps.push(name.slice(0, i));
    if (name === last) break;
    for (let h = 0; h < 4; h++) steps.push(name);
    steps.push("");
  }
  return steps;
}
