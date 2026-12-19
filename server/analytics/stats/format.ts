export function fmt(value: number, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs < 0.001 || abs >= 1e6)) return value.toExponential(2);
  return value.toFixed(digits);
}

export function fmtP(p: number) {
  if (!Number.isFinite(p)) return "—";
  if (p < 0.001) return "< 0.001";
  return p.toFixed(3);
}

export function interpretD(d: number) {
  const abs = Math.abs(d);
  if (!Number.isFinite(abs)) return "not estimated";
  if (abs < 0.2) return "negligible";
  if (abs < 0.5) return "small";
  if (abs < 0.8) return "moderate";
  return "large";
}

export function interpretR(r: number) {
  const abs = Math.abs(r);
  if (!Number.isFinite(abs)) return "not estimated";
  if (abs < 0.1) return "negligible";
  if (abs < 0.3) return "weak";
  if (abs < 0.5) return "moderate";
  return "strong";
}

export function interpretEta(eta: number) {
  if (!Number.isFinite(eta)) return "not estimated";
  if (eta < 0.01) return "negligible";
  if (eta < 0.06) return "small";
  if (eta < 0.14) return "moderate";
  return "large";
}

export function interpretAlpha(alpha: number) {
  if (!Number.isFinite(alpha)) return "not estimated";
  if (alpha < 0.6) return "Below 0.6 poor";
  if (alpha < 0.7) return "0.6-0.7 acceptable";
  return "above 0.7 good";
}
