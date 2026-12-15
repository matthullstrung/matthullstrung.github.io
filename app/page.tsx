"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import PageNav, { Arrow } from "../components/PageNav";
import { approach, linkedin } from "../components/portfolio";
import { flightStart, journeyEnd, journeyProgress, stops } from "../components/journey";

const DotSpaceExperience = dynamic(() => import("../components/DotSpaceExperience"), { ssr: false });

const labels = ["Introduction", ...approach.map(p => p.label), "Contact"];

function scrollToStop(index: number, animate: boolean) {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo({ top: stops[index] * max / journeyEnd, behavior: animate ? "smooth" : "instant" });
}

export default function Home() {
  const [motion, setMotion] = useState(false);
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState(0);
  const [launching, setLaunching] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const supported = !!document.createElement("canvas").getContext("webgl2");
    const sync = () => setMotion(supported && !preference.matches);
    setAvailable(supported);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const update = () => {
      const fraction = journeyProgress();
      stage.current?.style.setProperty("--orbit", String(Math.max(0, 1 - fraction * 5)));
      const next = fraction < 0.18 ? 0 : fraction < 0.49 ? 1 : fraction < 0.76 ? 2 :
        fraction < 0.935 ? 3 : fraction < flightStart || !motion ? 4 : 5;
      setPhase(next);
      if (next !== 5) setLaunching(false);
    };
    const launch = () => scrollToStop(5, motion);
    const consoleWindow = window as Window & { launch?: () => void };
    consoleWindow.launch = launch;
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      delete consoleWindow.launch;
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [motion]);

  const inFlight = phase === 5 && motion;
  const piloting = inFlight && !launching;
  const backToTop = phase === 4 && !motion;

  const returnToOrbit = () => {
    scrollToStop(0, false);
    setLaunching(false);
    setPhase(0);
  };

  useEffect(() => {
    if (!piloting) return;
    setCountdown(0);
    let lastInput = performance.now();
    const reset = () => {
      lastInput = performance.now();
      setCountdown(0);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      setLaunching(true);
    };
    const timer = window.setInterval(() => {
      if (document.hidden) return reset();
      const left = Math.ceil(10 - (performance.now() - lastInput) / 1000);
      if (left <= 0) setLaunching(true);
      else setCountdown(left <= 3 ? left : 0);
    }, 150);
    const events = ["pointermove", "pointerdown", "touchmove", "scroll", "focus"];
    for (const event of events) window.addEventListener(event, reset, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, reset);
      window.removeEventListener("keydown", onKey);
    };
  }, [piloting]);

  const step = approach[phase - 1];

  return (
    <main className="journey">
      <div ref={stage} className={`stage phase-${phase}${inFlight ? " flying" : ""}${launching ? " launching" : ""}${motion ? "" : " still"}`}>
        <div className="sky" aria-hidden="true" />
        <div className="planet-poster" aria-hidden="true" />
        {motion && <DotSpaceExperience inFlight={inFlight} hyperdrive={launching} onOrbit={returnToOrbit} />}
        <div className="shade" aria-hidden="true" />
        <PageNav />
        {inFlight ? (
          <div className="flight-zone" aria-hidden="true" />
        ) : <div className="story" key={phase}>
          {phase === 0 ? (
            <>
              <p className="eyebrow">Product-minded AI engineer</p>
              <h1>Matt<br />Hullstrung<span>.</span></h1>
              <p className="summary">Builder. Product thinker. Problem solver.</p>
              <div className="actions">
                <button className="primary" onClick={() => scrollToStop(1, motion)}>How I work <Arrow direction="down" /></button>
                <a href={linkedin}>LinkedIn <Arrow /></a>
              </div>
            </>
          ) : step ? (
            <>
              <p className="eyebrow">{step.label}</p>
              <h1>{step.title}<span>.</span></h1>
              <p className="summary">{step.summary}</p>
            </>
          ) : (
            <>
              <p className="eyebrow">Contact</p>
              <h1>Let’s talk<span>.</span></h1>
              <p className="summary">What problem are you trying to solve? I’d love to hear what you’re building and where AI might help.</p>
              <div className="actions">
                <a className="primary" href={linkedin}>LinkedIn <Arrow /></a>
                <Link href="/experience/">More about me <Arrow direction="right" /></Link>
              </div>
            </>
          )}
        </div>}
        {inFlight ? (
          <footer key="flight" className="controls flight-controls">
            <button className="circle" aria-label="Back to contact" onClick={() => scrollToStop(4, motion)}>
              <Arrow direction="up" />
            </button>
            <div className="flight-instructions" aria-live="polite">
              <strong>{launching ? "Hyperdrive" : "Free flight"}</strong>
              {!launching && (countdown ? <span>Launching in {countdown}…</span> :
                <><span className="mouse-tip">Move your cursor to steer</span><span className="touch-tip">Drag to steer</span></>)}
            </div>
            {!launching && (
              <button className="primary" onClick={() => setLaunching(true)}>
                Hyperdrive <kbd>Space</kbd><Arrow direction="right" />
              </button>
            )}
          </footer>
        ) : <footer key="navigation" className="controls">
          <button className="next-stop" onClick={() => scrollToStop(backToTop ? 0 : phase + 1, motion)}>
            <span className="circle"><Arrow direction={backToTop ? "up" : "down"} /></span>
            {phase === 0 ? "Scroll to explore" : backToTop ? "Back to top" : phase === 4 ? "Take the controls" : phase === 3 ? "Let’s talk" : "Keep exploring"}
          </button>
          <nav className="chapters" aria-label="Jump to section">
            <span>0{phase + 1}</span>
            {labels.map((label, index) => (
              <button key={label} aria-label={label} title={label} aria-current={phase === index ? "step" : undefined} onClick={() => scrollToStop(index, motion && index !== 4)} />
            ))}
            <span>05</span>
          </nav>
          {available && (
            <button className="circle motion" aria-label={motion ? "Pause animation" : "Play animation"} title={motion ? "Pause animation" : "Play animation"} onClick={() => setMotion(!motion)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d={motion ? "M4 3h2.5v10H4zm5.5 0H12v10H9.5z" : "M4 2l10 6-10 6z"} />
              </svg>
            </button>
          )}
        </footer>}
      </div>
    </main>
  );
}
