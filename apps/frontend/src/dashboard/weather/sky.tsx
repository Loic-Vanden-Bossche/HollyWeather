import { useId } from "react";
import "./sky.css";

type WeatherCode = number | null | undefined;

// Codes WMO exposés par Open-Meteo, y compris les orages forts (97).
const labels: Record<number, string> = {
  0: "Ensoleillé",
  1: "Peu nuageux",
  2: "Partiellement nuageux",
  3: "Couvert",
  45: "Brouillard",
  48: "Brouillard givrant",
  51: "Bruine légère",
  53: "Bruine",
  55: "Bruine dense",
  56: "Bruine verglaçante",
  57: "Forte bruine verglaçante",
  61: "Pluie faible",
  63: "Pluie",
  65: "Pluie forte",
  66: "Pluie verglaçante",
  67: "Forte pluie verglaçante",
  71: "Neige faible",
  73: "Neige",
  75: "Neige forte",
  77: "Neige en grains",
  80: "Faibles averses",
  81: "Averses",
  82: "Violentes averses",
  85: "Averses de neige",
  86: "Fortes averses de neige",
  95: "Orage",
  96: "Orage avec grêle",
  97: "Orage fort",
  99: "Orage et forte grêle",
};

export function condition(code: WeatherCode, day = true): string {
  if (!day && code === 0) return "Nuit claire";
  if (!day && code === 1) return "Nuit peu nuageuse";
  return code == null ? "Indisponible" : (labels[code] ?? "Indisponible");
}

function Sun({ id }: { id: string }) {
  return (
    <>
      <radialGradient id={id} cx="35%" cy="24%" r="80%">
        <stop stopColor="#fff8a9" />
        <stop offset=".52" stopColor="#ffd351" />
        <stop offset="1" stopColor="#ff962c" />
      </radialGradient>
      <path
        className="hw-sky-rays"
        stroke="#ffba38"
        strokeWidth="5.5"
        d="M50 6v10M50 84v10M6 50h10M84 50h10M19 19l7 7M74 74l7 7M19 81l7-7M74 26l7-7"
      />
      <circle cx="50" cy="50" r="26.5" fill={`url(#${id})`} />
    </>
  );
}

function Moon({ id }: { id: string }) {
  return (
    <>
      <linearGradient id={id} x1=".2" y1="0" x2=".8" y2="1">
        <stop stopColor="#fff7c0" />
        <stop offset=".55" stopColor="#ffdc84" />
        <stop offset="1" stopColor="#fba644" />
      </linearGradient>
      <path
        d="M42 13C20 16 6 36 11 58A40 40 0 0 0 86 65Q88 60 83 61C52 66 34 39 45 17Q47 12 42 13Z"
        fill={`url(#${id})`}
      />
      <path
        className="hw-sky-stars"
        fill="#ffda77"
        d="M67 8Q69 23 81 24Q69 26 67 40Q65 26 53 24Q65 22 67 8ZM85 35Q86 43 93 44Q86 45 85 53Q84 45 77 44Q84 43 85 35Z"
      />
    </>
  );
}

const cloud = "M26 74a19 19 0 0 1-1-38C34 13 68 13 75 40a17 17 0 0 1 1 34Z";

function cloudPosition(code: number) {
  if (code === 1) return "translate(36 41) scale(.63)";
  if (code === 2) return "translate(11 22) scale(.92)";
  if (code === 3) return "translate(0 11)";
  if (code === 45 || code === 48) return "translate(0 -8)";
  if (code >= 80 && code < 90) return "translate(16 2) scale(.82)";
  return "translate(0 -13)";
}

function Cloud({ id, code }: { id: string; code: number }) {
  const storm = code >= 95;

  return (
    <g transform={cloudPosition(code)}>
      <radialGradient id={id} cx="42%" cy="14%" r="94%">
        <stop stopColor={storm ? "#d8e6ff" : "#ffffff"} />
        <stop offset=".48" stopColor={storm ? "#9aaed2" : "#e4f2ff"} />
        <stop offset=".87" stopColor={storm ? "#7283af" : "#abc8e8"} />
        <stop offset="1" stopColor={storm ? "#576791" : "#8eafd7"} />
      </radialGradient>
      {code === 3 && <path transform="translate(24 -11) scale(.78)" fill="#7998be" d={cloud} />}
      <g className="hw-sky-cloud">
        <path d={cloud} fill={`url(#${id})`} className="hw-sky-edge" />
        <path
          d="M29 36C38 16 67 20 72 41C62 23 41 25 29 36ZM11 57C9 42 27 33 37 46C26 40 16 44 11 57Z"
          fill="white"
          opacity={storm ? ".31" : ".78"}
        />
      </g>
    </g>
  );
}

function Fog({ icy }: { icy: boolean }) {
  return (
    <g stroke={icy ? "#7bcaff" : "#95abc4"} strokeWidth="6">
      <path className="hw-sky-mist" d="M9 60h50m12 0h19M18 84h40m12 0h8" />
      <path d="M26 72h58" />
    </g>
  );
}

const flake = "M0-8V8M-7-4L7 4M-7 4L7-4";

function Showers({ code }: { code: number }) {
  const snow = [71, 73, 75, 85, 86].includes(code);
  const ice = [56, 57, 66, 67].includes(code);
  const light = [51, 56, 61, 66, 71, 80, 85].includes(code);
  const heavy = [55, 57, 65, 67, 75, 82, 86].includes(code);
  const drops = light ? 2 : heavy ? 4 : 3;
  const drizzle = code < 60;

  return (
    <g strokeWidth="6">
      {Array.from({ length: drops }, (_, i) => (
        <g
          key={i}
          transform={`translate(${50 + (i - (drops - 1) / 2) * (heavy ? 19 : 23)} ${i % 2 ? 84 : 78})`}
        >
          <g className="hw-sky-drop">
            {snow || (ice && i === 0) ? (
              <path d={flake} strokeWidth="4" className="hw-sky-ice" />
            ) : code === 77 ? (
              <path d="M0 0h.1" className="hw-sky-ice" strokeWidth="9" />
            ) : (
              <path d={drizzle ? "M1 -3l-2 5" : "M3 -8l-6 15"} stroke="#3daaff" />
            )}
          </g>
        </g>
      ))}
    </g>
  );
}

function Thunder({ id, code }: { id: string; code: number }) {
  const hail = code === 96 || code === 99;
  return (
    <>
      <linearGradient id={id} x2=".2" y2="1">
        <stop stopColor="#fff699" />
        <stop offset=".6" stopColor="#ffc328" />
        <stop offset="1" stopColor="#ff9417" />
      </linearGradient>
      <g className="hw-sky-drop">
        {hail ? (
          <path d="M26 75h.1M71 79h.1" className="hw-sky-ice" strokeWidth={code === 99 ? 13 : 9} />
        ) : (
          <path
            d={code === 97 ? "M24 71l-4 9M76 71l-7 16" : "M25 71l-3 6M76 71l-3 6"}
            stroke="#3daaff"
            strokeWidth="6"
          />
        )}
      </g>
      <path
        className="hw-sky-bolt"
        d="M50 46H65L53 66H64L38 96L46 74H34Z"
        fill={`url(#${id})`}
        stroke="#ffc641"
        strokeWidth="2"
      />
    </>
  );
}

type SkyProps = { code: WeatherCode; day?: boolean; size?: number; animate?: boolean };

export function SkyIcon({ code, day = true, size = 36, animate = true }: SkyProps) {
  const id = "sky-" + useId().replace(/:/g, "");
  const Orb = day ? Sun : Moon;
  return (
    <svg
      role="img"
      aria-label={condition(code, day)}
      className={animate ? "hw-sky hw-sky-motion" : "hw-sky"}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {code == null || !labels[code] ? (
        <path
          d="M16 50a34 34 0 1 0 68 0a34 34 0 1 0-68 0M40 40a10 10 0 1 1 14 9q-4 2-4 7M50 68v.1"
          stroke="currentColor"
          opacity=".58"
          strokeWidth="6"
        />
      ) : (
        <>
          {(code <= 2 || (code >= 80 && code < 90)) && (
            <g transform={code === 0 ? undefined : code === 1 ? "scale(.8)" : "scale(.62)"}>
              <Orb id={id + "-orb"} />
            </g>
          )}
          {code !== 0 && <Cloud id={id + "-cloud"} code={code} />}
          {(code === 45 || code === 48) && <Fog icy={code === 48} />}
          {code > 50 && code < 90 && <Showers code={code} />}
          {code >= 95 && <Thunder id={id + "-bolt"} code={code} />}
        </>
      )}
    </svg>
  );
}
