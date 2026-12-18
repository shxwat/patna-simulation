// Map bake only. Inputs and outputs use metres, x north, z east.
// Preserve the inner district from Patna Junction through Gandhi Maidan
// and west along Boring Road. Ease into each outer scale over 300 m so a
// straight road never acquires a corner at the boundary of a district.
const transition = 300;
function excess(d, ratio) {
  if (d <= 0) return d;
  if (d >= transition) return d * ratio + transition * (1 - ratio) / 2;
  const t = d / transition;
  // Integral of 1 - (1-ratio)*smoothstep(t). Its derivative stays positive.
  return d * (1 - (1 - ratio) * t * t * (1 - t / 2));
}
function axis(low, high, minus, plus) {
  return v => v < low ? low - excess(low - v, minus)
    : v > high ? high + excess(v - high, plus) : v;
}
export const north = axis(-2300, 150, .4, .49);
export const east = axis(-3300, 900, .42, .34);
