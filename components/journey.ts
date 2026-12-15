// The original flight occupies four viewport heights. A fifth gives Contact
// room to stay in view before the optional controls take over.
export const flightStart = 1.2;
export const journeyEnd = 1.25;
export const stops = [0, 0.33, 0.70, 0.855, 1.06, journeyEnd];

export function journeyProgress() {
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  return journeyEnd * Math.min(1, Math.max(0, window.scrollY / max));
}
