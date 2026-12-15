"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { fragmentShader, makeFlightGeometry, vertexShader } from "./flightGeometry";
import { boostLead, createLaunch, cameraDistance as FLIGHT_DISTANCE, cameraY as FLIGHT_CAMERA_Y, orbitTime, starTime, type Launch } from "./launch";
import { engineX, engineZ, hullTriangles } from "./spaceplane";
import { journeyProgress } from "./journey";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Quaternion,
  Vector2,
  Vector3
} from "three";

const COUNT = 16000;

type SceneTuning = {
  trenchWidth: number;
  wallSpeed: number;
  boostLength: number;
  boostSpread: number;
  boostLag: number;
  directionY: number;
};

const DEFAULT_TUNING: SceneTuning = {
  trenchWidth: 0.84,
  wallSpeed: 0.86,
  boostLength: 0.52,
  boostSpread: 0.3,
  boostLag: 0.22,
  directionY: -0.78
};

function seeded(index: number) {
  const x = Math.sin(index * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function ease(t: number) {
  return t * t * (3 - 2 * t);
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function getSceneScale(aspect: number, trenchWidth = 1) {
  const mobile = aspect < 0.75;
  return {
    railX: (mobile ? 1.25 : Math.min(3.45, 2.05 + aspect * 0.8)) * trenchWidth,
    steerX: (mobile ? 1.05 : Math.min(4.35, 2.35 + aspect * 1.15)) * trenchWidth,
    wallDepth: mobile ? 0.9 : 1.35,
    wallHeight: mobile ? 2.35 : 3.0
  };
}

function usePageScroll() {
  const progress = useRef(0);

  useEffect(() => {
    const update = () => {
      progress.current = Math.min(1, journeyProgress());
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return progress;
}

function useGlobalPointer() {
  const pointer = useRef({ x: 0, y: 0, lastMove: -Infinity, inside: false });

  useEffect(() => {
    const update = (clientX: number, clientY: number) => {
      pointer.current.inside = true;
      pointer.current.lastMove = performance.now();
      pointer.current.x = (clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((clientY / window.innerHeight) * 2 - 1);
    };
    const leave = () => {
      pointer.current.inside = false;
      pointer.current.x = 0;
      pointer.current.y = 0;
    };
    const updatePointer = (event: PointerEvent) => {
      // Touch also fires pointer events. Handle it once, below, so a mouse
      // can keep steering over the controls without a tap doing the same.
      if (event.pointerType !== "touch") update(event.clientX, event.clientY);
    };
    const updateTouch = (event: TouchEvent) => {
      // Touch.target stays where the gesture began. A second thumb on
      // Hyperdrive must not take over from the finger steering the ship.
      const touch = Array.from(event.touches).find(({ target }) =>
        !(target instanceof Element && target.closest(".flight-controls"))
      );
      if (touch) update(touch.clientX, touch.clientY);
      else leave();
    };

    window.addEventListener("blur", leave);
    document.addEventListener("pointerleave", leave);
    window.addEventListener("touchend", updateTouch);
    window.addEventListener("touchcancel", updateTouch);
    window.addEventListener("pointermove", updatePointer, { passive: true });
    window.addEventListener("pointerdown", updatePointer, { passive: true });
    window.addEventListener("touchstart", updateTouch, { passive: true });
    window.addEventListener("touchmove", updateTouch, { passive: true });
    return () => {
      window.removeEventListener("blur", leave);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("touchend", updateTouch);
      window.removeEventListener("touchcancel", updateTouch);
      window.removeEventListener("pointermove", updatePointer);
      window.removeEventListener("pointerdown", updatePointer);
      window.removeEventListener("touchstart", updateTouch);
      window.removeEventListener("touchmove", updateTouch);
    };
  }, []);

  return pointer;
}

function makeExplodePoint(i: number) {
  const u = seeded(i + 400);
  const v = seeded(i + 500);
  const radius = 2.1 + seeded(i + 600) * 4.8;
  const theta = Math.acos(1 - 2 * u);
  const phi = Math.PI * 2 * v;
  return [
    Math.sin(theta) * Math.cos(phi) * radius,
    Math.cos(theta) * radius * 0.72,
    Math.sin(theta) * Math.sin(phi) * radius
  ];
}

function shipOffset(aspect: number, compact: boolean, progress: number, steer: number, limit: number) {
  const turn = ease(clamp01((progress - 0.78) / 0.14));
  const offset = compact ? 0 : aspect * 1.08;
  const travel = Math.min(aspect * (compact ? 0.32 : 0.21), limit * (compact ? 0.25 : 0.11));
  return offset + steer * turn * travel;
}

type SceneProps = { hyperdrive: boolean; inFlight: boolean; onOrbit: () => void };
type FlightProps = SceneProps & { tuning: SceneTuning };

function ParticleSculpture({ tuning, hyperdrive, inFlight, onOrbit, jump }: FlightProps & { jump: RefObject<number> }) {
  const progressRef = usePageScroll();
  const globalPointer = useGlobalPointer();
  const { size, gl } = useThree();
  const stacked = useRef(false);
  useLayoutEffect(() => {
    // Media queries include the scrollbar, but the drawing surface does not.
    // Use the page's layout for both the ship and the planet.
    const syncLayout = () => {
      stacked.current = getComputedStyle(gl.domElement).getPropertyValue("--stacked-scene").trim() === "1";
    };
    syncLayout();
    window.addEventListener("resize", syncLayout);
    return () => window.removeEventListener("resize", syncLayout);
  }, [gl]);
  const ship = useRef<Group>(null);
  const mask = useRef<Mesh>(null);
  const hull = useMemo(hullTriangles, []);
  const steering = useMemo(() => new Vector2(), []);
  const pilotBlend = useRef(0);
  const turnLag = useRef(0);
  const shader = useRef<ShaderMaterial>(null);
  const launch = useRef<Launch | null>(null);
  const geometry = useMemo(() => makeFlightGeometry(makeExplodePoint), []);
  const initialUniforms = useMemo(() => ({
    compact: { value: false },
    time: { value: 0 }, progress: { value: 0 }, pixelRatio: { value: 1 },
    cursor: { value: new Vector2() }, trailingCursor: { value: new Vector2() }, activity: { value: 0 },
    jump: { value: -Infinity }, star: { value: new Vector2() }, pointer: { value: new Vector2() }, viewportSize: { value: new Vector2() }
  }), []);

  useFrame(({ clock, camera }, delta) => {
    if (!shader.current || !ship.current) return;
    const craft = ship.current;
    const uniforms = shader.current.uniforms;
    const progress = mix(uniforms.progress.value, progressRef.current, 1 - Math.exp(-delta * 14));
    uniforms.progress.value = progress;
    uniforms.time.value = clock.elapsedTime;
    uniforms.pixelRatio.value = gl.getPixelRatio();
    uniforms.viewportSize.value.set(size.width, size.height);
    const target = globalPointer.current;
    const elapsed = performance.now() - target.lastMove;
    const strength = target.inside ? Math.exp(-Math.max(0, elapsed - 65) / 290) : 0;
    if (uniforms.activity.value < 0.001 && strength > 0) {
      uniforms.cursor.value.copy(target);
      uniforms.trailingCursor.value.copy(target);
    }
    uniforms.activity.value = mix(uniforms.activity.value, strength, 1 - Math.exp(-delta * 18));
    if (target.inside) {
      uniforms.cursor.value.lerp(target, 1 - Math.exp(-delta * 32));
      uniforms.trailingCursor.value.lerp(target, 1 - Math.exp(-delta * 6));
    }
    uniforms.pointer.value.lerp(target, 1 - Math.exp(-delta * 3));
    const aspect = size.width / Math.max(1, size.height);
    if (!hyperdrive) launch.current = null;
    else launch.current ??= createLaunch(craft, aspect, clock.elapsedTime);
    const path = launch.current;
    const seconds = path ? clock.elapsedTime - path.time : 0;
    jump.current = path ? seconds - starTime : -Infinity;
    uniforms.jump.value = jump.current;
    if (mask.current) mask.current.visible = progress >= 0.675 && jump.current < 0;

    const interactive = ease(clamp01((progress - 0.755) / 0.16));
    const bounds = getSceneScale(aspect, tuning.trenchWidth);
    const compact = stacked.current;
    uniforms.compact.value = compact;
    pilotBlend.current = clamp01(pilotBlend.current + delta * (inFlight ? 1.8 : -2.6));
    const pilot = ease(pilotBlend.current);
    steering.lerp(target, 1 - Math.exp(-delta * 7));
    const dx = target.x - steering.x;
    const dy = target.y - steering.y;
    if (path) {
      turnLag.current = 0;
      uniforms.progress.value = 1;
      uniforms.star.value.copy(path.star);
      craft.scale.setScalar(path.sample(seconds, craft.position, craft.quaternion));
    } else {
      const hover = ease(clamp01((progress - 0.915) / 0.085));
      // On Contact, bank into the drift and ease back as the ship catches
      // up. Both plumes follow that same turn, even on fast pointer moves.
      const drift = uniforms.pointer.value;
      const lean = Math.tanh((steering.x - drift.x) * 3);
      turnLag.current = mix(dx, 0.42 * lean, hover * (1 - pilot)) * interactive;
      const x = shipOffset(aspect, compact, progress, mix(steering.x, drift.x * 0.8, hover), bounds.steerX);
      const y = mix(mix(tuning.directionY - (compact ? 0.73 : 0), compact ? -1.64 : -1.12, interactive),
        (compact ? -1.54 + drift.y * 0.075 : -0.68 + drift.y * 0.22) + 0.065 * Math.sin(clock.elapsedTime * 1.4), hover);
      const pitch = mix(1.06, 0.16, interactive) + hover * (0.49 + 0.12 * steering.y) + 0.06 * Math.sin(clock.elapsedTime * 0.8);
      const yaw = -Math.atan2(x, camera.position.z) + 0.49 * (1 - interactive) + hover * (0.45 - 0.22 * steering.x);
      const bank = mix(-0.21 * (1 - interactive) - 0.36 * steering.x * interactive,
        -0.19 - 0.12 * steering.x - 0.23 * lean, hover);
      const scale = (compact ? Math.min(0.58, aspect * 1.13) : Math.min(0.95, aspect * 0.54)) * (1 - 0.16 * interactive);

      // Map the pointer to the plane through the ship, reserving room for
      // the wingtips and the top and bottom controls.
      const halfHeight = Math.tan(43 * Math.PI / 360) * FLIGHT_DISTANCE;
      const flightScale = Math.min(0.64, aspect * 0.59);
      const limitX = halfHeight * aspect * 0.94 - flightScale * 1.95;
      const flightX = Math.min(limitX, Math.max(-limitX, steering.x * halfHeight * aspect));
      const flightY = FLIGHT_CAMERA_Y + Math.max(-0.56, Math.min(0.56, steering.y)) * halfHeight;
      const flightYaw = -Math.atan2(flightX, FLIGHT_DISTANCE) - 0.22 * Math.tanh(dx * 3);
      const flightPitch = 0.15 + Math.atan2(flightY - FLIGHT_CAMERA_Y, FLIGHT_DISTANCE) + 0.24 * Math.tanh(dy * 3);
      const flightBank = -0.58 * Math.tanh(dx * 4) - 0.12 * steering.x;
      craft.rotation.set(mix(pitch, flightPitch, pilot), mix(yaw, flightYaw, pilot), mix(bank, flightBank, pilot), "YXZ");
      craft.position.set(mix(x, flightX, pilot), mix(y, flightY, pilot), craft.position.z * Math.exp(-delta * 12));
      craft.scale.setScalar(mix(scale, flightScale, pilot));
    }

    const intro = ease(clamp01(clock.elapsedTime / 3.2));
    const follow = 1 - Math.exp(-delta * 4);
    camera.position.x = mix(mix(camera.position.x, -0.92 * (1 - intro), follow), 0, pilot);
    camera.position.y = mix(mix(camera.position.y, mix(0.36, -0.08 - interactive * 0.45, intro), follow), FLIGHT_CAMERA_Y, pilot);
    camera.position.z = mix(mix(camera.position.z, mix(8.25, 7.1 - progress * 1.45, intro), follow), FLIGHT_DISTANCE, pilot);
    camera.lookAt(0.52 * (1 - intro) * (1 - pilot), mix(mix(0.1, -0.62, intro), FLIGHT_CAMERA_Y, pilot), -0.4);
    if (seconds >= orbitTime) {
      uniforms.progress.value = 0;
      progressRef.current = 0;
      pilotBlend.current = 0;
      onOrbit();
    }
  }, -1);

  return (
    <>
      <group ref={ship}>
        {/* The hull dots render at clip depth 0. Write depth just behind
            them before drawing the transparent background particle fields. */}
        <mesh ref={mask}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[hull, 3]} />
          </bufferGeometry>
          <shaderMaterial side={DoubleSide} colorWrite={false}
            vertexShader={`
              void main() {
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
                gl_Position.z = 0.1 * gl_Position.w;
              }
            `}
            fragmentShader="void main() { gl_FragColor = vec4(0.); }" />
        </mesh>
        <points geometry={geometry} frustumCulled={false}>
          <shaderMaterial ref={shader} uniforms={initialUniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
            transparent depthWrite={false} blending={AdditiveBlending} />
        </points>
        <BoosterTrail tuning={tuning} jump={jump} turnLag={turnLag} />
      </group>
      <EngineWake launch={launch} />
    </>
  );
}

type JumpProps = { jump: RefObject<number> };

function backdrop(jump: number) {
  return 1 - ease(clamp01((jump + 0.86) / 0.84));
}

function ParticleGlow({ jump }: JumpProps) {
  const progressRef = usePageScroll();
  const ref = useRef<Points>(null);
  const matRef = useRef<PointsMaterial>(null);
  const data = useMemo(() => {
    const count = 1400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const geometry = new BufferGeometry();
    const cyan = new Color("#69f0ff");
    const violet = new Color("#9d7cff");
    const amber = new Color("#ffd184");

    for (let i = 0; i < count; i += 1) {
      const index = i * 3;
      const sourceIndex = Math.floor(seeded(i + 3100) * COUNT);
      positions.set(makeExplodePoint(sourceIndex), index);
      const color = seeded(i + 3200) < 0.65 ? cyan : seeded(i + 3300) < 0.75 ? amber : violet;
      colors[index] = color.r;
      colors[index + 1] = color.g;
      colors[index + 2] = color.b;
    }

    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return { geometry };
  }, []);

  useFrame(({ clock }) => {
    const progress = progressRef.current;
    const appear = ease(clamp01((progress - 0.2) / 0.26));
    const clear = ease(clamp01((progress - 0.5) / 0.18));
    const trench = ease(clamp01((progress - 0.82) / 0.12)) * backdrop(jump.current);
    const active = Math.max(appear * (1 - clear), trench);
    if (ref.current) {
      ref.current.rotation.y = clock.elapsedTime * 0.025 + progress * 0.6;
      ref.current.rotation.x = Math.sin(clock.elapsedTime * 0.2) * 0.04;
      ref.current.visible = active > 0.02;
    }
    if (matRef.current) {
      matRef.current.opacity = appear * (1 - clear) * 0.15 + trench * 0.19;
      matRef.current.size = 0.028 + progress * 0.01;
    }
  });

  return (
    <points ref={ref} geometry={data.geometry}>
      <pointsMaterial
        ref={matRef}
        vertexColors
        transparent
        opacity={0}
        size={0.1}
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}

function TunnelField({ tuning, jump }: JumpProps & { tuning: SceneTuning }) {
  const progressRef = usePageScroll();
  const { size } = useThree();
  const ref = useRef<Points>(null);
  const glowRef = useRef<Points>(null);
  const matRef = useRef<PointsMaterial>(null);
  const glowMatRef = useRef<PointsMaterial>(null);
  const data = useMemo(() => {
    const count = 14400;
    const rows = 72;
    const columns = count / 2 / rows;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const geometry = new BufferGeometry();
    const bounds = getSceneScale(size.width / Math.max(1, size.height), tuning.trenchWidth);
    const cold = new Color("#6fd7ff");
    const violet = new Color("#9d7cff");
    const blue = new Color("#517cff");

    for (let i = 0; i < count; i += 1) {
      const index = i * 3;
      const side = i < count / 2 ? -1 : 1;
      const local = i % (count / 2);
      const row = local % rows;
      const column = Math.floor(local / rows);
      positions[index] = side * (bounds.railX + 0.08 + seeded(i + 1400) * bounds.wallDepth * 0.88);
      positions[index + 1] = -bounds.wallHeight * 0.84 + (row / (rows - 1)) * bounds.wallHeight * 1.68 + (seeded(i + 1500) - 0.5) * 0.035;
      positions[index + 2] = -0.45 - (column / Math.max(1, columns - 1)) * 20.4 + (seeded(i + 1600) - 0.5) * 0.055;

      const color = seeded(i + 1800) < 0.5 ? cold : seeded(i + 1900) < 0.82 ? violet : blue;
      colors[index] = color.r;
      colors[index + 1] = color.g;
      colors[index + 2] = color.b;
    }

    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return { geometry, count };
  }, [size.width, size.height, tuning.trenchWidth]);

  useFrame((_, delta) => {
    const progress = progressRef.current;
    const active = ease(clamp01((progress - 0.82) / 0.12)) * backdrop(jump.current);
    if (!active && !ref.current?.visible) return;
    const attr = data.geometry.getAttribute("position") as Float32BufferAttribute;
    const positions = attr.array as Float32Array;

    for (let i = 0; i < data.count; i += 1) {
      const index = i * 3;
      positions[index + 2] += delta * active * tuning.wallSpeed;
      if (positions[index + 2] > 3.2) {
        positions[index + 2] -= 22;
      }
    }

    attr.needsUpdate = true;
    if (ref.current) ref.current.visible = active > 0.02;
    if (glowRef.current) glowRef.current.visible = active > 0.02;
    if (matRef.current) matRef.current.opacity = active * 0.84;
    if (glowMatRef.current) glowMatRef.current.opacity = active * 0.16;
  });

  return (
    <>
      <points ref={glowRef} geometry={data.geometry}>
        <pointsMaterial
          ref={glowMatRef}
          vertexColors
          transparent
          opacity={0}
          size={0.07}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
      <points ref={ref} geometry={data.geometry}>
        <pointsMaterial
          ref={matRef}
          vertexColors
          transparent
          opacity={0}
          size={0.027}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
    </>
  );
}

function TrenchAtmosphere({ jump }: JumpProps) {
  const progressRef = usePageScroll();
  const { size } = useThree();
  const ref = useRef<Points>(null);
  const glowRef = useRef<Points>(null);
  const matRef = useRef<PointsMaterial>(null);
  const glowMatRef = useRef<PointsMaterial>(null);

  const data = useMemo(() => {
    const count = 1150;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const geometry = new BufferGeometry();
    const aspect = size.width / Math.max(1, size.height);
    const cyan = new Color("#8adfff");
    const violet = new Color("#a88aff");
    const blue = new Color("#668dff");
    const rose = new Color("#ec9cff");

    for (let i = 0; i < count; i += 1) {
      const index = i * 3;
      const z = 2.4 - seeded(i + 6100) * 12.6;
      const distance = 6.3 - z;
      const halfHeight = Math.tan((43 * Math.PI) / 360) * distance;
      positions[index] = (seeded(i + 6200) - 0.5) * halfHeight * aspect * 1.9;
      positions[index + 1] = (seeded(i + 6300) - 0.5) * halfHeight * 1.9;
      positions[index + 2] = z;

      const tone = seeded(i + 6400);
      const color = tone < 0.4 ? cyan : tone < 0.72 ? violet : tone < 0.9 ? blue : rose;
      colors[index] = color.r;
      colors[index + 1] = color.g;
      colors[index + 2] = color.b;
    }

    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return { geometry, count, aspect };
  }, [size.width, size.height]);

  useFrame((_, delta) => {
    const progress = progressRef.current;
    const active = ease(clamp01((progress - 0.82) / 0.12)) * backdrop(jump.current);
    if (!active && !ref.current?.visible) return;
    const attr = data.geometry.getAttribute("position") as Float32BufferAttribute;
    const positions = attr.array as Float32Array;

    for (let i = 0; i < data.count; i += 1) {
      const index = i * 3;
      positions[index + 2] += delta * active * 0.78;

      if (positions[index + 2] > 3.25) {
        const z = -10.2;
        const distance = 6.3 - z;
        const halfHeight = Math.tan((43 * Math.PI) / 360) * distance;
        positions[index] = (seeded(i + Math.floor(progress * 10000) + 6500) - 0.5) * halfHeight * data.aspect * 1.9;
        positions[index + 1] = (seeded(i + Math.floor(progress * 10000) + 6600) - 0.5) * halfHeight * 1.9;
        positions[index + 2] = z;
      }
    }

    attr.needsUpdate = true;
    if (ref.current) ref.current.visible = active > 0.02;
    if (glowRef.current) glowRef.current.visible = active > 0.02;
    if (matRef.current) matRef.current.opacity = active * 0.42;
    if (glowMatRef.current) glowMatRef.current.opacity = active * 0.18;
  });

  return (
    <>
      <points ref={glowRef} geometry={data.geometry}>
        <pointsMaterial
          ref={glowMatRef}
          vertexColors
          transparent
          opacity={0}
          size={0.035}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
      <points ref={ref} geometry={data.geometry}>
        <pointsMaterial
          ref={matRef}
          vertexColors
          transparent
          opacity={0}
          size={0.02}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
    </>
  );
}

// Sample the actual nozzle positions at fixed intervals. A slow frame can
// skip part of the climb without leaving a gap in either ribbon of dust.
function EngineWake({ launch }: { launch: RefObject<Launch | null> }) {
  const ref = useRef<Points>(null);
  const material = useRef<ShaderMaterial>(null);
  const last = useRef<Launch | null>(null);
  const data = useMemo(() => {
    const geometry = new BufferGeometry();
    const samples = 2400;
    const count = samples * 4;
    const positions = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    const grains = new Float32BufferAttribute(new Float32Array(count * 2), 2);
    for (let j = 0; j < count; j++) grains.setXY(j, j / count * starTime, seeded(j + 45));
    geometry.setAttribute("position", positions);
    geometry.setAttribute("grain", grains);
    const point = new Vector3();
    const origin = new Vector3();
    const rotation = new Quaternion();
    function trace(path: Launch) {
      for (let i = 0; i < samples; i++) {
        const scale = path.sample(i / samples * starTime, origin, rotation);
        for (let j = i * 4; j < (i + 1) * 4; j++) {
          const radius = 0.012 + 0.155 * seeded(j) ** 3;
          const angle = seeded(j + count) * Math.PI * 2;
          point.set((j % 2 ? engineX : -engineX) + Math.cos(angle) * radius, Math.sin(angle) * radius, engineZ);
          point.multiplyScalar(scale).applyQuaternion(rotation).add(origin);
          positions.setXYZ(j, point.x, point.y, point.z);
        }
      }
      positions.needsUpdate = true;
    }
    const uniforms = { seconds: { value: 0 }, pixelRatio: { value: 1 } };
    return { geometry, uniforms, trace };
  }, []);

  useFrame(({ clock, gl }) => {
    if (!ref.current) return;
    const path = launch.current;
    const t = path ? clock.elapsedTime - path.time : 0;
    ref.current.visible = !!path && t < starTime + 0.72;
    if (!path || !ref.current.visible) return;
    if (path !== last.current) {
      data.trace(path);
      last.current = path;
    }
    if (material.current) {
      material.current.uniforms.seconds.value = t;
      material.current.uniforms.pixelRatio.value = gl.getPixelRatio();
    }
  });

  return (
    <points ref={ref} geometry={data.geometry} frustumCulled={false}>
      <shaderMaterial ref={material} uniforms={data.uniforms} transparent depthWrite={false} blending={AdditiveBlending}
        vertexShader={`
          uniform float seconds;
          uniform float pixelRatio;
          attribute vec2 grain;
          varying vec4 light;
          void main() {
            float age = seconds - grain.x;
            float fade = step(0., age) * (1. - smoothstep(0., 0.72, age));
            vec3 color = grain.y > 0.86 ? vec3(1.,0.74,0.40) : vec3(0.38,0.73,1.);
            light = vec4(color, fade * (0.3 + grain.y * 0.7));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            gl_PointSize = (1.5 + grain.y * 1.2) * pixelRatio;
          }
        `}
        fragmentShader={`
          varying vec4 light;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.;
            gl_FragColor = vec4(light.rgb, light.a * (1. - smoothstep(0.,1.,d)));
          }
        `} />
    </points>
  );
}

// Both exhaust plumes share the ship's local transform, including bank and launch.
function BoosterTrail({ tuning, jump, turnLag }: {
  tuning: SceneTuning;
  jump: RefObject<number>;
  turnLag: RefObject<number>;
}) {
  const progress = usePageScroll();
  const group = useRef<Group>(null);
  const core = useRef<PointsMaterial>(null);
  const glow = useRef<PointsMaterial>(null);
  const smoothedProgress = useRef(0);
  const geometry = useMemo(() => {
    const count = 1100;
    const positions = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    const colors = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    const geometry = new BufferGeometry();
    for (let i = 0; i < count; i++) {
      const tone = seeded(i + 2500);
      colors.setXYZ(i, 0.13 + 0.8 * tone, 0.41 + 0.57 * tone, 1);
    }
    geometry.setAttribute("position", positions);
    geometry.setAttribute("color", colors);
    return geometry;
  }, []);

  useFrame(({ clock }, delta) => {
    if (!group.current || !core.current || !glow.current) return;
    const time = clock.elapsedTime;
    const stretch = ease(clamp01((jump.current + boostLead) / 0.42));
    if (jump.current >= 0) smoothedProgress.current = 0;
    smoothedProgress.current = mix(smoothedProgress.current, progress.current, 1 - Math.exp(-delta * 14));
    const active = ease(clamp01((smoothedProgress.current - 0.632) / 0.055)) * (1 - ease(clamp01((jump.current + 0.2) / 0.2)));
    group.current.visible = active > 0;
    if (!group.current.visible) return;

    const length = tuning.boostLength * (0.68 + 0.68 * ease(clamp01((progress.current - 0.76) / 0.16)) + stretch * 6);
    const positions = geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const t = (seeded(i + 2200) + time * (1.6 + seeded(i + 2700))) % 1;
      const angle = seeded(i + 2300) * Math.PI * 2;
      const radius = Math.sqrt(seeded(i + 2100)) * tuning.boostSpread * 0.27 * (1 - t * 0.95);
      const bend = -turnLag.current * tuning.boostLag * t * t;
      positions.setXYZ(i, (i % 2 ? engineX : -engineX) + Math.cos(angle) * radius + bend,
        Math.sin(angle) * radius, engineZ + t * length * (0.15 + seeded(i + 2400) * 0.85));
    }
    positions.needsUpdate = true;
    // Keep the flare readable as perspective shrinks the nozzles.
    core.current.size = 0.021 + 0.016 * stretch;
    glow.current.size = 0.072 + 0.032 * stretch;
    core.current.opacity = active * (0.64 + stretch * 0.36);
    glow.current.opacity = active * (0.06 + stretch * 0.05);
  });

  return (
    <group ref={group}>
      {/* The live jets start in front of the hull's background mask.
          Only the older wake should disappear when the ship crosses it. */}
      <points geometry={geometry} frustumCulled={false}>
        <pointsMaterial ref={core} vertexColors transparent fog={false} depthTest={false} depthWrite={false} blending={AdditiveBlending} />
      </points>
      <points geometry={geometry} frustumCulled={false}>
        <pointsMaterial ref={glow} vertexColors transparent fog={false} depthTest={false} depthWrite={false} blending={AdditiveBlending} />
      </points>
    </group>
  );
}

function Field(props: FlightProps) {
  const jump = useRef(-starTime);
  return (
    <>
      <fog attach="fog" args={["#010309", 5, 13]} />
      <ParticleGlow jump={jump} />
      <TunnelField tuning={props.tuning} jump={jump} />
      <TrenchAtmosphere jump={jump} />
      <ParticleSculpture {...props} jump={jump} />
    </>
  );
}

function TuningSlider({
  label,
  value,
  min,
  max,
  step,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="scene-tuning-control">
      <span>
        {label}
        <b>{value.toFixed(2)}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function SceneTuningPanel({
  tuning,
  onChange
}: {
  tuning: SceneTuning;
  onChange: (key: keyof SceneTuning, value: number) => void;
}) {
  return (
    <aside className="scene-tuning" aria-label="Scene tuning controls">
      <p>Live scene tuning</p>
      <TuningSlider label="Trench width" value={tuning.trenchWidth} min={0.65} max={1.4} step={0.01} onChange={(value) => onChange("trenchWidth", value)} />
      <TuningSlider label="Wall speed" value={tuning.wallSpeed} min={0.35} max={1.55} step={0.01} onChange={(value) => onChange("wallSpeed", value)} />
      <TuningSlider label="Boost length" value={tuning.boostLength} min={0.22} max={0.85} step={0.01} onChange={(value) => onChange("boostLength", value)} />
      <TuningSlider label="Boost spread" value={tuning.boostSpread} min={0.1} max={0.62} step={0.01} onChange={(value) => onChange("boostSpread", value)} />
      <TuningSlider label="Boost lag" value={tuning.boostLag} min={0} max={0.65} step={0.01} onChange={(value) => onChange("boostLag", value)} />
      <TuningSlider label="Direction height" value={tuning.directionY} min={-1.15} max={-0.25} step={0.01} onChange={(value) => onChange("directionY", value)} />
    </aside>
  );
}

export default function DotSpaceExperience(props: SceneProps) {
  const [tuning, setTuning] = useState(DEFAULT_TUNING);
  const [tuneMode, setTuneMode] = useState(false);

  useEffect(() => {
    setTuneMode(new URLSearchParams(window.location.search).get("tune") === "1");
  }, []);

  return (
    <>
      <Canvas
        className="dot-canvas"
        aria-hidden="true"
        camera={{ position: [0, 0, 7.1], fov: 43, near: 0.1, far: 40 }}
        dpr={[1, 1.65]}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <Field tuning={tuning} {...props} />
      </Canvas>
      {tuneMode ? (
        <SceneTuningPanel
          tuning={tuning}
          onChange={(key, value) => setTuning((current) => ({ ...current, [key]: value }))}
        />
      ) : null}
    </>
  );
}
