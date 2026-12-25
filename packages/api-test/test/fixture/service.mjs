// The fixture's service: the lines a /price trace must name.
export function price(qty) {
  if (qty <= 0) {
    return 0;
  }
  return qty * 1200;
}
