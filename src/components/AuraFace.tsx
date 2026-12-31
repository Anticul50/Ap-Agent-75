import { useEffect, useRef } from "react";

/**
 * Chipul Aurei. Gura se mișcă numai cât vorbește, urmând silabele estimate, nu sunetul propriu-zis.
 * Fără animații (Setări → Aspect sau cererea telefonului), chipul doar își schimbă expresia.
 */
export function AuraFace({ mood }: { mood: "calm" | "asculta" | "gandeste" | "vorbeste" }) {
  const mouth = useRef<SVGPathElement>(null);
  const eyes = useRef<SVGGElement>(null);
  useEffect(() => {
    const draw = (open: number) => {
      const w = 13 - open * 3;
      const smile = mood === "asculta" ? 3.5 : 5;
      mouth.current?.setAttribute("d", `M ${50 - w} 66 Q 50 ${66 + smile * (1 - open)} ${50 + w} 66 Q 50 ${66 + smile * (1 - open) + 1.5 + open * 15} ${50 - w} 66 Z`);
    };
    const still = document.documentElement.classList.contains("ap-calm") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    draw(still && mood === "vorbeste" ? 0.5 : 0);
    if (still) return;
    let id = 0;
    let blink = performance.now() + 2500;
    let now = 0; // cât e deschisă gura
    let goal = 0;
    let change = 0;
    const tick = (t: number) => {
      if (mood === "vorbeste" && t > change) {
        goal = goal > 0.35 ? Math.random() * 0.15 : 0.45 + Math.random() * 0.55; // cam 5 silabe pe secundă
        change = t + 80 + Math.random() * 70;
      } else if (mood !== "vorbeste") goal = 0;
      now += (goal - now) * 0.35;
      draw(now);
      const shut = t > blink && t < blink + 130;
      if (t > blink + 130) blink = t + 2200 + Math.random() * 3000;
      const look = mood === "gandeste" ? Math.sin(t / 500) * 3 : 0;
      eyes.current?.setAttribute("transform", `translate(${look} ${mood === "gandeste" ? -3 : 0}) translate(0 42) scale(1 ${shut ? 0.1 : mood === "asculta" ? 1.15 : 1}) translate(0 -42)`);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [mood]);
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="ap-keep-colors absolute inset-0 w-full h-full rounded-full">
      <defs>
        <radialGradient id="ap-face" cx="50%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ffd9c2" />
          <stop offset="1" stopColor="#f2a98a" />
        </radialGradient>
        <linearGradient id="ap-hair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c3aed" />
          <stop offset="1" stopColor="#3b0f7a" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="50" fill="#1b1238" />
      <path d="M18 100 C16 40 26 12 50 12 C74 12 84 40 82 100 Z" fill="url(#ap-hair)" />
      <path d="M34 100 C35 88 42 84 42 78 L58 78 C58 84 65 88 66 100 Z" fill="#eb9d7e" />
      <ellipse cx="50" cy="52" rx="24" ry="29" fill="url(#ap-face)" />
      <path d="M25 50 C25 26 40 20 56 22 C50 32 36 34 29 52 Z" fill="url(#ap-hair)" />
      <path d="M54 22 C68 22 76 32 75 52 C72 40 64 32 54 29 Z" fill="url(#ap-hair)" />
      <g stroke="#4a2347" strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d={mood === "gandeste" ? "M35 34 Q40 30 45 33" : "M35 36 Q40 33 45 35.5"} />
        <path d="M55 35.5 Q60 33 65 36" />
      </g>
      <g ref={eyes}>
        {[40, 60].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="43" rx="4.6" ry="3.8" fill="#fff" />
            <circle cx={x} cy="43" r="2.7" fill="#5b21b6" />
            <circle cx={x + 0.9} cy="42" r="0.9" fill="#fff" />
          </g>
        ))}
      </g>
      <path d="M50 48 Q48.4 54 50.8 55" stroke="#d98566" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <circle cx="33.5" cy="56" r="3.6" fill="#f58f7c" opacity=".45" />
      <circle cx="66.5" cy="56" r="3.6" fill="#f58f7c" opacity=".45" />
      <path ref={mouth} fill="#a02848" stroke="#8c2340" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}
