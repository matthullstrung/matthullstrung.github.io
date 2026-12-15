import { BufferGeometry, Float32BufferAttribute } from "three";
import { cameraDistance, starTime } from "./launch";
import { sampleSpaceplane } from "./spaceplane";

// Each point keeps the same identity through the rings, the expanding cloud,
// and the ship. Scroll controls position, so reversing it retraces the flight.
export const vertexShader = `
  uniform float time;
  uniform float progress;
  // Seconds from the instant the craft reaches the star.
  uniform float jump;
  uniform vec2 star;
  attribute vec3 cloud;
  attribute vec3 ship;
  attribute vec3 hull;
  uniform float pixelRatio;
  uniform vec2 pointer;
  uniform vec2 cursor;
  uniform vec2 trailingCursor;
  uniform float activity;
  uniform vec2 viewportSize;
  attribute float seed;
  varying vec3 tint;
  varying float visibility;

  mat2 spin(float a) {
    return mat2(cos(a),sin(a),-sin(a),cos(a));
  }

  void main() {
    float drift = fract(seed * 283.61);
    float scatter = smoothstep(0.025 + drift * 0.085, 0.31 + drift * 0.06, progress);
    float assemble = smoothstep(0.39 + drift * 0.09, 0.61 + drift * 0.065, progress);
    bool ring = length(position) > 1.01;
    vec3 p = position;
    float radius = length(p);
    p.xz = spin(time * (ring ? 0.075 / radius : 0.045)) * p.xz;
    p.yz = spin(0.31 + pointer.y * 0.045 + sin(time * 0.24)*0.012) * p.yz;
    p.xy = spin(0.38 + pointer.x * 0.045) * p.xy;

    float grain = 0.24 + 0.85 * seed * seed;
    vec3 ice = vec3(0.45, 0.73, 1.);
    vec3 light = normalize(vec3(-0.78, 0.59, 0.09));
    if (ring) {
      float lines = 0.67 + 0.25*sin(radius*148.) + 0.12*sin(radius*396.);
      float behind = smoothstep(0.98, 1.0, length(p.xy));
      float shadow = smoothstep(0.91,1.09,length(p - light * min(0.,dot(light,p))));
      vec3 dust = mix(vec3(1.,0.76,0.53),vec3(0.63,0.81,1.),smoothstep(1.43,2.28,radius));
      tint = dust * grain * lines * (0.36 + shadow * 0.78);
      if(p.z < 0.) tint *= jump > 0. ? behind : max(scatter,behind);
    } else {
      float rim = pow(1. - abs(p.z), 3.);
      float sun = max(0., dot(light, p));
      float bands = 0.72 + 0.11*sin(position.y*32.) + 0.07*sin(position.y*174.) + 0.08*sin(position.y*71.);
      vec3 surface = mix(vec3(0.16,0.37,0.75), vec3(0.94,0.98,1.),sun);
      tint = (surface * (0.13 + sun * 0.98) * bands + ice * rim * 0.48) * grain;
      if(p.z < 0.) tint *= 0.12;
    }

    bool compact = viewportSize.x < 761. && viewportSize.y > viewportSize.x;
    float size = compact ? min(viewportSize.x * 0.24,viewportSize.y*0.128) :
      min(viewportSize.x * 0.154,viewportSize.y * 0.28);
    vec2 center = compact ? vec2(0.54,0.315) : vec2(0.765,0.514);
    vec2 offset = (p.xy + pointer*0.045) * size;
    vec2 orbit = (center + offset / viewportSize)*2. - 1.;

    // Rotate the cloud in depth, keeping its center clear of the copy.
    vec3 dust = cloud;
    dust.xz = spin(time * 0.055 + progress * 1.8) * dust.xz;
    dust.xy = spin(sin(dust.z*1.2 + time*0.25) * 0.14) * dust.xy;
    float depth = 1. / (1. - dust.z * 0.075);
    vec2 spread = (dust.xy * 0.53 + pointer * dust.z * 0.026) * size * depth;
    vec2 field = 2. * (center + spread / viewportSize) - 1.;
    vec2 flight = mix(orbit, field, scatter);
    vec3 craft = ship + 0.003 * sin(vec3(2.1,3.6,5.3)*time + seed*628.);
    vec4 projected = projectionMatrix * modelViewMatrix * vec4(craft, 1.);
    flight = mix(flight, projected.xy/projected.w, assemble);

    // Work in CSS pixels so the wake stays circular on wide and tall screens.
    // Nearer particles respond faster, leaving a soft trail through the cloud.
    float wake = 0.;
    if (activity > 0.001 && assemble < 1.) {
      vec2 trail = (cursor - trailingCursor) * viewportSize * 0.5;
      vec2 offsetPx = (flight - cursor) * viewportSize * 0.5;
      float reach = clamp(size * 0.72, 74., 158.);
      float lag = clamp(0.65 - depth * 0.44 + drift * 0.28, 0., 0.75);
      offsetPx += trail * lag;
      float distancePx = length(offsetPx);
      float response = mix(ring ? 0.24 : 0.12, 1., scatter);
      wake = (1. - smoothstep(0., reach, distancePx)) * response * (1. - assemble) * activity;
      vec2 radial = offsetPx / max(9., distancePx);
      vec2 swirl = vec2(-radial.y, radial.x);
      vec2 nudge = (radial * 0.34 + swirl * 0.19) * reach * (0.55 + drift * 0.55);
      nudge += trail * min(0.25, reach * 0.32 / max(1., length(trail)));
      flight += 2. * nudge * wake / viewportSize;
    }
    gl_Position = vec4(flight, 0., 1.);
    visibility = 1.;
    float sparkle = step(0.993,seed) * (1. + sin(time*1.7+seed*8900.));
    float scale = clamp(size / 205.,0.54,1.55);
    gl_PointSize = (1.1 + seed * 1.25 + sparkle*1.9) * scale * pixelRatio;
    vec3 orbitTint = tint * (1. + sparkle);
    float orbitSize = gl_PointSize;
    vec3 color = seed > 0.84 ? vec3(1.,0.76,0.48) : mix(ice,vec3(1.),drift);
    float pulse = 0.83 + 0.17*sin(time*1.5 + seed*521.);
    tint = mix(tint, color * grain * depth * pulse, scatter) * (1.0 + sparkle);
    tint += ice * wake * grain * 0.95;
    gl_PointSize *= 1. + 0.48 * wake;
    // As the points converge, compensate for the increase in density.
    float density = compact ? 0.84 : clamp(size / 260., 0.55, 1.);
    tint = mix(tint, hull * grain * density, assemble);
    gl_PointSize = mix(gl_PointSize, (1.1 + seed * 0.88) * scale * pixelRatio, assemble);

    // Thin out the hull as it recedes. Subpixel points would otherwise
    // accumulate into a white patch before the ship reaches the star.
    if (jump >= -${starTime}) {
      float distanceFade = pow(min(1., ${cameraDistance} / projected.w), 1.55);
      visibility = distanceFade * (1. - smoothstep(-0.27, 0., jump));
    }
    if (jump > -0.025) {
      // A single little four-point glint, drawn from the hull particles.
      float flash = smoothstep(-0.025, 0.105, jump) * (1. - smoothstep(0.17, 0.64, jump));
      if (drift < 0.024 && jump < 0.64) {
        float ray = fract(seed * 1763.3);
        float reach = ray * ray;
        vec2 glint = vec2(reach, cloud.y * 0.009 * (1. - reach));
        glint = spin(floor(drift / 0.006) * 1.5707963) * glint;
        glint.x *= 0.72;
        glint = spin(0.26 - 0.75 * jump) * glint;
        gl_Position.xy = star + glint * min(0.245 * viewportSize.y, 0.32 * viewportSize.x) * flash / viewportSize;
        gl_PointSize = (1.1 + seed * 1.65) * pixelRatio;
        tint = mix(ice,vec3(1.,0.88,0.62),seed);
        visibility = flash * (1. - reach) * 0.66;
      }
      if (jump > 0.34) {
        // Let the glint shed a curling spray of ice and gold. Each grain
        // coasts to its own resting place on the globe or the rings.
        float start = 0.34 + fract(drift + 0.44) * 0.54;
        float fly = clamp((jump - start) / (0.99 + 0.16 * seed), 0., 1.);
        if (fly > 0.) {
          float travel = 1. - pow(1. - fly, 3.);
          float loose = sin(fly * 3.14159265) * (1. - fly);
          vec2 arm = (orbit - star) * viewportSize;
          float curl = star.x > 0. ? 0.95 + radius * 0.58 : -0.52 - radius * 0.25;
          // On phones the globe is below the star. Sweep inward to keep
          // the spray in view while it falls into the rings.
          if (compact) curl = -sign(star.x) * (0.45 + radius * 0.31);
          arm = spin((1. - travel) * curl) * arm;
          vec2 plume = cloud.xy * size * (ring ? 0.16 : 0.44);
          gl_Position.xy = star + (arm * travel + plume * loose) / viewportSize;
          float settle = smoothstep(0.32, 1., fly);
          gl_PointSize = orbitSize * (0.8 + 0.2 * settle);
          vec3 dustTint = (ring ? vec3(1.,0.73,0.44) : ice) * grain * 0.68;
          tint = mix(dustTint, orbitTint, settle);
          visibility = smoothstep(0., 0.17, fly);
        }
      }
    }
  }
`;

export const fragmentShader = `
  varying vec3 tint;
  varying float visibility;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.;
    gl_FragColor = vec4(tint, visibility * (1. - smoothstep(0.09,1.,d)));
  }
`;

export function makeFlightGeometry(makeCloudPoint: (i: number) => number[]) {
  let state = 43;
  const rand = () => (state = state * 16807 % 2147483647) / 2147483647;
  let shipState = 91;
  const shipRand = () => (shipState = shipState * 16807 % 2147483647) / 2147483647;
  const count = 175000;
  const points = new Float32Array(count * 3);
  const cloud = new Float32Array(count * 3);
  const ship = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const hull = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    let y, radius;
    if (i < 95000) {
      y = rand() * 2 - 1;
      radius = Math.sqrt(1 - y * y);
    } else {
      const band = rand();
      radius = band < 0.12 ? 1.18 + rand() * 0.23
        : band < 0.66 ? 1.42 + rand() * 0.39
        : band < 0.95 ? 1.87 + rand() * 0.32
        : band < 0.98 ? 2.24 + rand() * 0.016 : 2.36 + rand() * 0.008;
      y = (rand() - 0.5) * (rand() < 0.96 ? 0.012 : 0.17);
    }
    points.set([Math.cos(angle) * radius, y, Math.sin(angle) * radius], i * 3);
    seeds[i] = rand();
    cloud.set(makeCloudPoint(i), i * 3);
    sampleSpaceplane(shipRand, ship, hull, i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("seed", new Float32BufferAttribute(seeds, 1));
  geometry.setAttribute("cloud", new Float32BufferAttribute(cloud, 3));
  geometry.setAttribute("ship", new Float32BufferAttribute(ship, 3));
  geometry.setAttribute("hull", new Float32BufferAttribute(hull, 3));
  return geometry;
}
