// Quantities are equal sixth-sized pieces; points are only a final-page translation.
export const WHOLE = 6;
export function sixths(pieces) {
  if (!Number.isInteger(pieces) || pieces < 0) {
    throw new RangeError(
      "Sixth-sized pieces must be a nonnegative whole number.",
    );
  }
  return `${pieces}⁄6`;
}
export function fraction(pieces) {
  const wholes = Math.floor(pieces / WHOLE),
    rest = pieces % WHOLE;
  return `${wholes || (rest ? "" : "0")}${["", "⅙", "⅓", "½", "⅔", "⅚"][rest]}`;
}
export function words(pieces) {
  const whole = Math.floor(pieces / WHOLE),
    rest = pieces % WHOLE;
  const parts = [
    "",
    "one sixth",
    "one third",
    "one half",
    "two thirds",
    "five sixths",
  ];
  if (!pieces) return "an empty whole";
  if (!whole) return parts[rest];
  const wholeWords =
    whole === 1 ? "one whole" : whole === 2 ? "two wholes" : `${whole} wholes`;
  return `${wholeWords}${rest ? ` and ${parts[rest]}` : ""}`;
}
export function canAdd(total, amount, capacity = WHOLE) {
  return Number.isInteger(amount) && amount > 0 && total + amount <= capacity;
}
