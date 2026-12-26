import { memo } from "react";
import type { landscape } from "./landscape";
import "./panorama.css";

type Scene = ReturnType<typeof landscape>;

// Deux exemplaires de chaque strate se relaient sur exactement une largeur de paysage.
function SkyLayers({ scene }: { scene: Scene }) {
  const { stars, glowX, glowY, glowOpacity, cloudSpeed } = scene;
  return (
    <>
      <ellipse
        className="wx-horizon"
        cx={glowX}
        cy={glowY}
        rx="320"
        ry="174"
        opacity={glowOpacity}
        fill="url(#wx-glow)"
      />
      {stars > 0 && (
        <g fill="#fff" opacity={stars}>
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
      <g fill="url(#wx-cloud-silver)" opacity={scene.cirrus}>
        <g className="wx-high-clouds" style={{ animationDuration: 69 / cloudSpeed + "s" }}>
          <g id="wx-cirrus">
            <path d="M12 73Q80 52 132 54Q196 7 284 47Q328 42 356 63L443 77Q214 92 12 73Z" />
            <path d="M386 106Q426 88 491 87Q565 41 640 86Q687 80 749 99Q626 117 386 106Z" />
            <path d="M150 123Q197 107 239 114Q274 103 333 120L366 126Z" />
          </g>
          <use href="#wx-cirrus" x="760" />
        </g>
      </g>
      <g opacity={scene.cumulus}>
        <g className="wx-low-clouds" style={{ animationDuration: 37 / cloudSpeed + "s" }}>
          <g id="wx-cumulus" fill="url(#wx-cloud-shadow)">
            <path d="M9 115Q39 97 91 93Q114 72 149 80Q207 37 262 84Q312 80 335 101Q401 100 429 118Q234 142 9 115Z" />
            <path d="M363 54Q404 39 471 38Q502 13 533 21Q566 -4 610 22Q646 21 666 39Q724 41 747 55Q594 77 363 54Z" />
            <path d="M507 149Q548 128 591 137Q614 112 647 131Q687 126 726 147Z" />
          </g>
          <use href="#wx-cumulus" x="760" />
        </g>
      </g>
      <g opacity={scene.haze}>
        <g className="wx-haze" style={{ animationDuration: 27 / cloudSpeed + "s" }}>
          <path
            id="wx-stratus"
            fill={scene.cloudTop}
            d="M16 156Q119 140 166 144Q225 134 303 151L359 154Q188 165 16 156Z M402 167Q542 143 676 159L748 166Z M298 90Q348 81 408 89L506 92Z"
          />
          <use href="#wx-stratus" x="760" />
        </g>
      </g>
      <g opacity={scene.gusts} fill="none" stroke="url(#wx-trail)" strokeLinecap="round" strokeWidth="1.25">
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
export const Panorama = memo(function Panorama({ scene }: { scene: Scene }) {
  const { sky, lamps, bright, glowX } = scene;
  return (
    <svg className="wx-art" viewBox="0 0 760 340" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="wx-day" x2="0" y2="1">
          <stop stopColor={sky[0]} />
          <stop offset=".37" stopColor={sky[1]} />
          <stop offset=".62" stopColor={sky[2]} />
          <stop offset="1" stopColor={sky[1]} />
        </linearGradient>
        <linearGradient id="wx-river" x2=".15" y2="1">
          <stop stopColor={sky[2]} />
          <stop offset=".55" stopColor={scene.river} />
          <stop offset="1" stopColor={scene.woods} />
        </linearGradient>
        <linearGradient id="wx-shade">
          <stop stopColor={bright ? "#f2fbff" : "#06152d"} stopOpacity={bright ? 0.72 : 0.61} />
          <stop offset=".54" stopColor={bright ? "#ecf9ff" : "#06152d"} stopOpacity={bright ? 0.45 : 0.44} />
          <stop offset=".88" stopColor={bright ? "#ecf9ff" : "#06152d"} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="wx-cloud-silver" x2="0" y2="1">
          <stop stopColor={scene.cloudTop} stopOpacity=".92" />
          <stop offset="1" stopColor={scene.cloudTop} stopOpacity=".07" />
        </linearGradient>
        <linearGradient id="wx-cloud-shadow" x2="0" y2="1">
          <stop stopColor={scene.cloudTop} stopOpacity=".8" />
          <stop offset=".81" stopColor={scene.cloudBase} stopOpacity=".61" />
          <stop offset="1" stopColor={scene.cloudTop} stopOpacity=".26" />
        </linearGradient>
        <linearGradient id="wx-trail">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#cdf2ff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="wx-glow">
          <stop stopColor={scene.glow} />
          <stop offset="1" stopColor={scene.glow} stopOpacity="0" />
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
      <SkyLayers scene={scene} />
      <path
        d="M0 186Q180 123 310 201T525 192Q580 153 647 177T760 160V340H0"
        fill={scene.hills}
        opacity=".68"
      />
      <path d="M0 208Q143 154 296 201T480 215Q621 179 760 189V340H0" fill={scene.woods} opacity=".77" />
      <g fill={scene.town}>
        <path d="M448 239l98-26 57-7 54-15 56 1 47-29v90H448" />
        {Array.from({ length: 28 }, (_, i) => {
          const x = 482 + i * 10,
            y = 225 - i * 1.35 - ((i * i) % 11);
          return (
            <g key={i} transform={"translate(" + x + " " + y + ")"}>
              <path d="M0 24V0L6 -4L13 0V24" fill={i % 3 ? scene.town : scene.wall} />
              <path d="M-1 0L6 -5L14 0Z" fill={scene.roof} />
              <path d="M2 3h2m2 0h2M2 7h2m2 0h2" stroke={scene.roof} strokeWidth="2" />
              <rect width={i % 3 ? 7 : 12} y="2" height="11" fill="url(#wx-lights)" opacity={lamps * 0.82} />
            </g>
          );
        })}
        <path d="M652 198v-17l10-9v-13h-2l8-26 6 26h-1v16l20 9v14Z" />
        <path d="M665 167v-6m5 6v-6" stroke="#ffdc9a" opacity={lamps} />
      </g>
      <g fill="url(#wx-lamp)" opacity={lamps}>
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
      <ellipse cx={glowX} cy="293" rx="80" ry="47" opacity={scene.glowOpacity} fill="url(#wx-glow)" />
      <g stroke={scene.reflection} strokeWidth="1.45" strokeLinecap="round">
        {ripples.map((d, i) => (
          <path key={i} className="wx-wave" d={d} opacity=".6" style={{ animationDelay: -1.25 * i + "s" }} />
        ))}
      </g>
      <path d="M0 230L355 222L468 226Q652 196 760 214V244Q567 221 431 236L0 273" fill={scene.woods} />
      <g opacity={lamps}>
        <g className="wx-traffic" opacity="0">
          <ellipse rx="12" ry="4" fill="url(#wx-lamp)" />
          <path d="M-3 0H2" stroke="#fff2cb" strokeLinecap="round" />
        </g>
        <g className="wx-traffic wx-traffic-back" opacity="0">
          <path d="M-8 0H1M-22 0h5" stroke="#ffa498" strokeLinecap="round" />
        </g>
      </g>
      <g fill="none" stroke={scene.bridge} transform="translate(202 204) skewY(2)">
        <path d="M0 35H550" strokeWidth="5" />
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            transform={"translate(" + i * 109 + " 0)"}
            d="M0 61V36 Q54 -14 109 36V61M22 21V35 M44 13V35 M66 13V35 M88 21V35"
            strokeWidth="3"
          />
        ))}
        <path d="M0 32H535" stroke="#ffdb92" strokeDasharray="2 12" opacity={lamps} />
      </g>
      <path
        d="M0 196L180 210 246 230 420 258 201 320H0M760 232L650 246 577 266 520 293 412 327 760 340"
        fill={scene.bank}
      />
      {Array.from({ length: 42 }, (_, i) => (
        <g key={i} transform={"translate(" + (568 + i * 5) + " " + (282 - i * 1.19) + ")"} fill={scene.bank}>
          <ellipse rx={(i % 7) + 5} ry={10 + ((i * 7) % 22)} />
        </g>
      ))}
      {scene.wet && <Showers snow={scene.snow} code={scene.code} />}
      <rect width="760" height="340" fill="url(#wx-shade)" />
    </svg>
  );
});
