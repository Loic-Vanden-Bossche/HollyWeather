import { memo } from "react";
import "./panorama.css";

// Deux exemplaires de chaque strate se relaient sur exactement une largeur de paysage.
function SkyLayers({ day, code }: { day: boolean; code: number }) {
  const covered = code >= 3;
  const mist = code === 45 || code === 48;
  return (
    <>
      <ellipse className="wx-horizon" cx="564" cy="147" rx="253" ry="155" fill="url(#wx-glow)" />
      {!day && !covered && (
        <g fill="#fff">
          {[0, 1, 2].map((layer) => (
            <g key={layer} className="wx-starlight" style={{ animationDelay: -1.7 * layer + "s" }}>
              {Array.from({ length: 30 }, (_, j) => {
                const i = layer * 30 + j;
                return (
                  <circle
                    key={i}
                    cx={(i * 193) % 758}
                    cy={(i * i * 43 + 17 * i) % 164}
                    r={i % 8 ? 0.7 : 1.35}
                    opacity={0.29 + (i % 5) * 0.15}
                  />
                );
              })}
            </g>
          ))}
          <path className="wx-meteor" opacity="0" d="M602 25l55-18-51 20Z" fill="url(#wx-trail)" />
        </g>
      )}
      <g fill="url(#wx-cloud-silver)" opacity={covered ? 0.56 : code ? 0.42 : 0.13}>
        <g className="wx-high-clouds">
          <g id="wx-cirrus">
            <path d="M12 73Q80 52 132 54Q196 7 284 47Q328 42 356 63L443 77Q214 92 12 73Z" />
            <path d="M386 106Q426 88 491 87Q565 41 640 86Q687 80 749 99Q626 117 386 106Z" />
            <path d="M150 123Q197 107 239 114Q274 103 333 120L366 126Z" />
          </g>
          <use href="#wx-cirrus" x="760" />
        </g>
      </g>
      <g opacity={covered ? 0.8 : code ? 0.51 : 0.14}>
        <g className="wx-low-clouds">
          <g id="wx-cumulus" fill="url(#wx-cloud-shadow)">
            <path d="M9 115Q39 97 91 93Q114 72 149 80Q207 37 262 84Q312 80 335 101Q401 100 429 118Q234 142 9 115Z" />
            <path d="M363 54Q404 39 471 38Q502 13 533 21Q566 -4 610 22Q646 21 666 39Q724 41 747 55Q594 77 363 54Z" />
            <path d="M507 149Q548 128 591 137Q614 112 647 131Q687 126 726 147Z" />
          </g>
          <use href="#wx-cumulus" x="760" />
        </g>
      </g>
      <g opacity={mist ? 0.65 : covered ? 0.3 : 0.16}>
        <g className="wx-haze">
          <path
            id="wx-stratus"
            fill={day ? "#f5fcff" : "#c0dbff"}
            d="M16 156Q119 140 166 144Q225 134 303 151L359 154Q188 165 16 156Z M402 167Q542 143 676 159L748 166Z M298 90Q348 81 408 89L506 92Z"
          />
          <use href="#wx-stratus" x="760" />
        </g>
      </g>
      <g fill="none" stroke="url(#wx-trail)" strokeLinecap="round" strokeWidth="1.25">
        <path className="wx-gust" opacity="0" d="M529 104q44-9 101-5t84-4m-155 15q36-6 69-2" />
        <path className="wx-gust wx-gust-low" opacity="0" d="M626 140q63-10 115 0t89 2m-183 4q34-4 63 0" />
      </g>
    </>
  );
}

// Une tuile répétée sur chaque plan fait défiler toutes les gouttes en deux animations.
function Showers({ snow, code }: { snow: boolean; code: number }) {
  const light = code === 51 || code === 53 || code === 61 || code === 71 || code === 80;
  const drops = Array.from(
    { length: light ? 12 : 23 },
    (_, i) =>
      "M" + (4 + ((i * 67) % 172)) + " " + (4 + ((i * i * 13 + i * 41) % 101)) + (snow ? "v.5" : "v10"),
  ).join("");
  return (
    <g transform={snow ? undefined : "skewX(-17)"} className={snow ? "wx-snow" : "wx-rain"}>
      <pattern id="wx-drops" width="180" height="120" patternUnits="userSpaceOnUse">
        <path d={drops} stroke="#eef8ff" strokeLinecap="round" strokeWidth={snow ? 3 : 1.2} />
      </pattern>
      <g fill="url(#wx-drops)">
        <rect className="wx-showers" x="-45" y="-120" width="960" height="472" opacity=".56" />
        <g transform="translate(88 0)">
          <rect
            className="wx-showers wx-showers-far"
            x="-132"
            y="-120"
            width="1040"
            height="472"
            opacity=".28"
          />
        </g>
      </g>
    </g>
  );
}

// Les reflets sont réunis par plan plutôt que d’animer chaque trait séparément.
const ripples = [0, 1, 2].map((layer) =>
  Array.from({ length: 24 }, (_, i) => {
    const n = i * 3 + layer;
    return "M" + (340 + ((n * 71) % 420)) + " " + (238 + ((n * 13) % 92)) + "h" + (4 + (n % 15));
  }).join(""),
);

// Illustration vectorielle de la vallée et du fleuve. Le ciel change avec la météo.
export const Panorama = memo(function Panorama({ day, code }: { day: boolean; code: number | null }) {
  const wet = code != null && code >= 51;
  const overcast = code != null && code >= 3;
  const snow = code != null && ((code >= 71 && code <= 77) || code === 85 || code === 86);
  const sky = day
    ? overcast
      ? ["#344f6d", "#84a1b6", "#d1dce0"]
      : ["#145697", "#43a7e5", "#fae2b9"]
    : overcast
      ? ["#0c1932", "#284361", "#8298b0"]
      : ["#0c1942", "#274e96", "#f39985"];
  return (
    <svg className="wx-art" viewBox="0 0 760 340" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="wx-day" x2="0" y2="1">
          <stop stopColor={sky[0]} />
          <stop offset=".48" stopColor={sky[1]} />
          <stop offset=".74" stopColor={sky[2]} />
          <stop offset="1" stopColor={sky[1]} />
        </linearGradient>
        <linearGradient id="wx-river" x2=".15" y2="1">
          <stop stopColor={sky[2]} />
          <stop offset=".55" stopColor={sky[1]} />
          <stop offset="1" stopColor={sky[0]} />
        </linearGradient>
        <linearGradient id="wx-shade">
          <stop stopColor="#04142b" stopOpacity=".73" />
          <stop offset=".5" stopColor="#051938" stopOpacity=".42" />
          <stop offset=".91" stopColor="#061831" stopOpacity=".04" />
        </linearGradient>
        <linearGradient id="wx-cloud-silver" x2="0" y2="1">
          <stop stopColor={day ? "#f6fcff" : "#adcdff"} stopOpacity=".7" />
          <stop offset="1" stopColor="#abcfff" stopOpacity=".03" />
        </linearGradient>
        <linearGradient id="wx-cloud-shadow" x2="0" y2="1">
          <stop stopColor={overcast ? "#132e54" : "#e4f7ff"} stopOpacity=".12" />
          <stop offset=".78" stopColor={overcast ? "#0e294c" : "#bcdfff"} stopOpacity=".56" />
          <stop offset="1" stopColor={day ? "#f1fbff" : "#adc8ed"} stopOpacity=".29" />
        </linearGradient>
        <linearGradient id="wx-trail">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#cdf2ff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="wx-glow">
          <stop stopColor={day && !overcast ? "#fff2bc" : "#b5dfff"} stopOpacity=".65" />
          <stop offset="1" stopColor="#b5dfff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wx-lamp">
          <stop stopColor="#fff5c6" />
          <stop offset=".28" stopColor="#ffcc72" stopOpacity=".8" />
          <stop offset="1" stopColor="#ffc767" stopOpacity="0" />
        </radialGradient>
        <pattern id="wx-lights" width="13" height="8" patternUnits="userSpaceOnUse">
          <path d="M1 3h3m5 1h2" stroke="#ffd99b" strokeWidth="1.6" />
        </pattern>
      </defs>
      <rect width="760" height="340" fill="url(#wx-day)" />
      <SkyLayers day={day} code={code ?? 0} />
      <path d="M0 186Q180 123 310 201T525 192Q580 153 647 177T760 160V340H0" fill="#4a668b" opacity=".54" />
      <path d="M0 208Q143 154 296 201T480 215Q621 179 760 189V340H0" fill="#294968" opacity=".7" />
      <g fill="#203c57">
        <path d="M448 239l98-26 57-7 54-15 56 1 47-29v90H448" />
        {Array.from({ length: 28 }, (_, i) => {
          const x = 482 + i * 10,
            y = 225 - i * 1.35 - ((i * i) % 11);
          return (
            <g key={i} transform={"translate(" + x + " " + y + ")"}>
              <path d="M0 24V0L6 -4L13 0V24" />
              {(!day || (overcast && i % 3 === 0)) && (
                <rect
                  width={i % 3 ? 7 : 12}
                  y="2"
                  height="11"
                  fill="url(#wx-lights)"
                  opacity={day ? 0.35 : 0.74}
                />
              )}
            </g>
          );
        })}
        <path d="M652 198v-17l10-9v-13h-2l8-26 6 26h-1v16l20 9v14Z" />
        <path d="M665 167v-6m5 6v-6" stroke="#ffdc9a" />
      </g>
      <g fill="url(#wx-lamp)" opacity={day ? 0.55 : 1}>
        {[0, 1, 2].map((layer) => (
          <g key={layer} className="wx-starlight" style={{ animationDelay: -2.35 * layer + "s" }}>
            {[0, 1, 2, 3].map((i) => {
              const n = i * 3 + layer;
              return <circle key={i} cx={477 + 25 * n} cy={222 - 2.8 * n + ((n * 7) % 9)} r={(n % 3) + 3} />;
            })}
          </g>
        ))}
      </g>
      <path d="M250 249Q460 220 760 232V340H200" fill="url(#wx-river)" />
      <g stroke={day ? "#e9ffff" : "#ffe9cc"} strokeWidth="1.45" strokeLinecap="round">
        {ripples.map((d, i) => (
          <path key={i} className="wx-wave" d={d} opacity=".6" style={{ animationDelay: -1.25 * i + "s" }} />
        ))}
      </g>
      <path d="M0 230L355 222L468 226Q652 196 760 214V244Q567 221 431 236L0 273" fill="#122d46" />
      <g className="wx-traffic" opacity="0">
        <ellipse rx="12" ry="4" fill="url(#wx-lamp)" />
        <path d="M-3 0H2" stroke="#fff2cb" strokeLinecap="round" />
      </g>
      <g className="wx-traffic wx-traffic-back" opacity="0">
        <path d="M-8 0H1M-22 0h5" stroke="#ffa498" strokeLinecap="round" />
      </g>
      <g fill="none" stroke="#11283e" transform="translate(202 204) skewY(2)">
        <path d="M0 35H550" strokeWidth="5" />
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            transform={"translate(" + i * 109 + " 0)"}
            d="M0 61V36 Q54 -14 109 36V61M22 21V35 M44 13V35 M66 13V35 M88 21V35"
            strokeWidth="3"
          />
        ))}
        {!day && <path d="M0 32H535" stroke="#ffdb92" strokeDasharray="2 12" />}
      </g>
      <path
        d="M0 196L180 210 246 230 420 258 201 320H0M760 232L650 246 577 266 520 293 412 327 760 340"
        fill="#0c253b"
      />
      {Array.from({ length: 42 }, (_, i) => (
        <g key={i} transform={"translate(" + (568 + i * 5) + " " + (282 - i * 1.19) + ")"} fill="#0c253b">
          <ellipse rx={(i % 7) + 5} ry={10 + ((i * 7) % 22)} />
        </g>
      ))}
      {wet && <Showers snow={snow} code={code} />}
      <rect width="760" height="340" fill="url(#wx-shade)" />
    </svg>
  );
});
