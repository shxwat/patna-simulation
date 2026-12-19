// SI units. Only energy lost along the contact normal folds a panel.
// Approximate the two crush zones as springs in series. Stiffness scales
// sublinearly with mass. A fixed object absorbs none of the work.
export function panelDepth(work, mass, opposingMass) {
  if (!(work > 0 && mass > 0 && Number.isFinite(mass))) return 0;
  const fraction = 1 / (1 + Math.sqrt(mass / opposingMass));
  const speed = Math.sqrt((2 * work * fraction) / mass);
  const excess = Math.max(0, speed - 1.7);
  return Math.min(0.46, (0.036 * excess * excess) / (excess + 2.2));
}
