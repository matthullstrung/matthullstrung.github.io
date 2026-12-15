// Local coordinates: the nose points down -Z and the engines exhaust toward +Z.
type Point = [number, number, number];
type Facet = { a: Point; b: Point; c: Point; light: Point; end: number };

export const engineX = 0.42;
export const engineZ = 1.06;

const ice: Point = [0.64, 0.85, 1];
const silver: Point = [0.29, 0.45, 0.68];
const steel: Point = [0.095, 0.17, 0.31];
const graphite: Point = [0.018, 0.05, 0.11];
const cyan: Point = [0.04, 0.62, 1.2];
const gold: Point = [1.25, 0.48, 0.095];

function buildHull() {
  const faces: Facet[] = [];
  let area = 0;

  // Sample each surface in proportion to its area. Narrow bevels and seams
  // get a higher density so their silhouettes hold up on small screens.
  function panel(light: Point, vertices: Point[], density = 1) {
    const a = vertices[0];
    for (let i = 2; i < vertices.length; i++) {
      const b = vertices[i - 1], c = vertices[i];
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
      const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];
      area += density * Math.hypot(y*w - z*v, z*u - x*w, x*v - y*u) / 2;
      faces.push({ a, b, c, light, end: area });
    }
  }

  // One half of the airframe. Samples are mirrored across the centerline.
  const nose: Point = [0, 0, -1.86];
  const chine: Point = [0.22, 0, -0.58];
  const shoulder: Point = [0.32, 0.04, 0.06];
  const stern: Point = [0.2, 0, 0.75];
  const bow: Point = [0, 0.12, -0.89];
  const spine: Point = [0, 0.23, 0.04];
  const tail: Point = [0, 0.1, 0.88];
  panel(ice, [nose, chine, bow]);
  panel(steel, [bow, chine, shoulder, spine]);
  panel(silver, [spine, shoulder, stern, tail]);
  panel(graphite, [nose, chine, shoulder, stern, [0,-0.14,0.6]]);
  panel(ice, [nose, [0.17,0.02,-0.54], [0.19,0.02,-0.54]], 2);
  panel(ice, [spine, tail, [0.028,0.11,0.8]], 2);

  // Faceted blue glass and a bright canopy frame.
  const rim: Point = [0.14, 0.145, -0.32];
  const roof: Point = [0, 0.32, -0.27];
  panel(cyan, [bow, rim, roof]);
  panel(steel, [roof, rim, [0.115,0.15,0.02], spine]);
  panel(ice, [bow, rim, [0.158,0.125,-0.32]], 2);
  panel(ice, [rim, spine, [0.117,0.145,0.065]], 2);

  // Swept wings, inset trailing panels, and upswept gold tips.
  const root: Point = [0.24, 0.01, -0.60];
  const tip: Point = [1.54, 0.13, 0.94];
  const ridge: Point = [1.37, 0.075, 0.855];
  const mid: Point = [0.62, 0.045, 0.035];
  panel(ice, [root, tip, ridge, mid]);
  panel(silver, [root, mid, [0.32,0.07,0.55]]);
  panel(steel, [mid, ridge, [1.12,0.04,0.84], [0.6,0.025,0.46]]);
  panel(silver, [[0.61,0.02,0.50],[1.06,0.04,0.84],[0.65,0.01,0.73]]);
  panel(ice, [[0.62,0.02,0.7],[1.06,0.04,0.84],[0.64,0.01,0.76]], 2);
  panel(gold, [[0.75,0.065,0.24], [1.18,0.08,0.76], [0.79,0.065,0.37]], 2);
  panel(gold, [ridge, tip, [1.55,0.23,1.06]], 1.6);
  panel(cyan, [ridge, [1.55,0.23,1.06], [1.41,0.12,0.95]]);

  // Canted fins above the two engine housings.
  const foot: Point = [0.46, 0.13, 0.03];
  const peak: Point = [0.79, 0.59, 0.93];
  const notch: Point = [0.75, 0.54, 1.075];
  panel(silver, [foot, peak, notch, [0.48,0.15,0.8]]);
  panel(ice, [foot, peak, [0.73,0.53,0.86]], 2);
  panel(gold, [peak, notch, [0.68,0.44,0.72]], 1.8);

  const ring = (i: number, radius: number, z: number): Point => {
    const t = i * Math.PI / 8;
    return [engineX + Math.cos(t) * radius, Math.sin(t) * radius, z];
  };
  for (let i = 0; i < 16; i++) {
    const band = (r: number, z: number, r2: number, z2: number, color: Point, weight = 1) =>
      panel(color, [ring(i,r,z), ring(i+1,r,z), ring(i+1,r2,z2), ring(i,r2,z2)], weight);
    band(0.055,-0.42,0.19,0.18, i < 8 ? silver : graphite);
    band(0.19,0.18,0.18,0.82, i === 4 ? ice : i < 8 ? steel : graphite);
    band(0.18,0.82,0.178,0.86,ice);
    band(0.17,0.86,0.134,engineZ,steel);
    band(0.134,engineZ,0.114,engineZ,gold,2.4);
    band(0.095,engineZ,0.067,engineZ,cyan,2);
    band(0.067,engineZ,0,engineZ,ice,1.6);
  }
  return { faces, area };
}

const { faces, area } = buildHull();

// Reuse the sampled panels for a continuous depth mask between the dots.
export function hullTriangles() {
  const vertices: number[] = [];
  for (const { a, b, c } of faces) {
    for (const side of [-1, 1]) {
      for (const [x, y, z] of [a, b, c]) vertices.push(side * x, y, z);
    }
  }
  return new Float32Array(vertices);
}

export function sampleSpaceplane(random: () => number, positions: Float32Array, colors: Float32Array, index: number) {
  const sample = random() * area;
  let low = 0, high = faces.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sample > faces[mid].end) low = mid + 1;
    else high = mid;
  }
  const { a, b, c, light } = faces[low];
  const u = Math.sqrt(random()), v = random();
  for (let k = 0; k < 3; k++) {
    positions[index + k] = (1 - u) * a[k] + u * ((1 - v) * b[k] + v * c[k]);
    colors[index + k] = light[k];
  }
  if (random() < 0.5) positions[index] *= -1;
}
