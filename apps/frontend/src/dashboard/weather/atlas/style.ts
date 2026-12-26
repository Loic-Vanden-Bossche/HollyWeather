import type {
  ExpressionSpecification as Expr,
  LayerSpecification,
  LineLayerSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
  SymbolLayerSpecification,
} from "maplibre-gl";

export const DEM_SOURCE = "atlas-dem";
// Insérer ici le satellite puis la météo, sous le réseau viaire et les annotations.
export const OVERLAY_BEFORE = "atlas-road-halo";

// Propriétés interpolables de la carte. Les calques météo ont leur propre horloge.
export const atlasFades = [
  ["atlas-label-", "labels", "text-opacity", 320],
  ["atlas-border-", "borders", "line-opacity", 360],
  ["atlas-road-", "roads", "line-opacity", 420],
  ["atlas-buildings", "buildings", "fill-extrusion-opacity", 540],
  ["atlas-hillshade", "terrain", "hillshade-exaggeration", 560],
  ["atlas-photo", "photo", "raster-opacity", 640],
  ["atlas-range", "rings", "line-opacity", 360],
] as const;

const source = "atlas-vector";
const tiles = "https://tiles.openfreemap.org";
const french: Expr = [
  "coalesce",
  ["get", "name:fr"],
  ["get", "name:latin"],
  ["get", "name:en"],
  ["get", "name"],
  "",
];
const rank: Expr = ["coalesce", ["get", "rank"], 20];
// À l'échelle régionale, privilégier les villes repères pour dégager la couche radar.
const rankLimit: Expr = [
  "step",
  ["zoom"],
  1,
  3,
  2,
  5,
  3,
  6,
  5,
  7,
  7,
  8,
  11,
  9,
  13,
  12,
  16,
  13,
  24,
  14,
  32,
  15,
  99,
];
const dem: RasterDEMSourceSpecification = {
  type: "raster-dem",
  tiles: ["https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 13,
  attribution:
    '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Relief Mapzen · Copernicus EU-DEM, USGS, NOAA et contributeurs</a>',
};

function zoom(...stops: number[]): Expr {
  return ["interpolate", ["linear"], ["zoom"], ...stops];
}

function classes(...names: string[]): Expr {
  return ["in", ["get", "class"], ["literal", names]];
}

function road(
  id: string,
  filter: Expr,
  minzoom: number,
  color: string,
  width: Expr,
  opacity: number,
): LineLayerSpecification {
  return {
    id,
    type: "line",
    source,
    "source-layer": "transportation",
    minzoom,
    filter: ["all", filter, ["==", ["geometry-type"], "LineString"], ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": color,
      "line-width": width,
      "line-opacity": opacity,
      "line-blur": id === OVERLAY_BEFORE ? zoom(5, 1, 12, 3, 18, 8) : 0,
    },
  };
}

export function atlasStyle(light: boolean): StyleSpecification {
  const tone = (night: string, day: string) => (light ? day : night);
  const ink = tone("#eaf5ff", "#172b45");
  const muted = tone("#c7dbef", "#39516a");
  const halo = tone("#071528", "#f7fbff");
  const urban = tone("#253957", "#d9e0eb");
  const park = tone("#114845", "#b3dfc5");
  const water = tone("#075274", "#94d5eb");
  const trunk = classes("motorway", "trunk");
  const labelPaint = {
    "text-color": muted,
    "text-halo-color": halo,
    "text-halo-blur": 0.45,
    "text-halo-width": 1.65,
  };

  function place(
    id: string,
    filter: Expr,
    minzoom: number,
    maxzoom: number,
    size: Expr,
    weight: "Bold" | "Regular" = "Regular",
  ): SymbolLayerSpecification {
    return {
      id: "atlas-label-" + id,
      type: "symbol",
      source,
      "source-layer": "place",
      minzoom,
      maxzoom,
      filter: ["all", filter, ["<=", rank, rankLimit]],
      layout: {
        "symbol-sort-key": rank,
        "text-field": french,
        "text-font": ["Noto Sans " + weight],
        "text-size": size,
        "text-max-width": 11,
        "text-line-height": 1.12,
        "text-letter-spacing": id === "country" ? 0.13 : 0.012,
        "text-transform": id === "country" ? "uppercase" : "none",
        "text-padding": id === "city" ? 5 : 8,
        "text-pitch-alignment": "viewport",
      },
      paint: { ...labelPaint, "text-color": weight === "Bold" ? ink : muted },
    };
  }

  const layers: LayerSpecification[] = [
    { id: "atlas-base", type: "background", paint: { "background-color": tone("#162b45", "#e7edf1") } },
    {
      id: "atlas-land",
      type: "fill",
      source,
      "source-layer": "landcover",
      paint: {
        "fill-color": [
          "match",
          ["get", "class"],
          ["wood", "forest"],
          tone("#113f43", "#a6d4bb"),
          ["grass", "scrub", "wetland"],
          tone("#173f48", "#c4e3cf"),
          ["ice", "snow"],
          tone("#51758f", "#f7fafb"),
          ["sand", "rock"],
          tone("#41435a", "#eee4ce"),
          tone("#1a3347", "#dae8dd"),
        ],
      },
    },
    {
      id: "atlas-landuse",
      type: "fill",
      source,
      "source-layer": "landuse",
      paint: {
        "fill-color": [
          "match",
          ["get", "class"],
          ["park", "garden", "cemetery", "pitch", "recreation_ground", "playground"],
          park,
          ["commercial", "industrial", "retail", "railway"],
          tone("#303e5a", "#d2dbe6"),
          [
            "residential",
            "suburb",
            "quarter",
            "neighbourhood",
            "school",
            "university",
            "college",
            "hospital",
          ],
          urban,
          "transparent",
        ],
        "fill-opacity": zoom(5, 0.62, 12, 0.87),
      },
    },
    {
      id: "atlas-parks",
      type: "fill",
      source,
      "source-layer": "park",
      paint: { "fill-color": park, "fill-opacity": 0.28 },
    },
    {
      id: "atlas-hillshade",
      type: "hillshade",
      source: "atlas-shading",
      paint: {
        "hillshade-illumination-anchor": "map",
        "hillshade-illumination-direction": 320,
        "hillshade-shadow-color": tone("#02081d", "#66859d"),
        "hillshade-highlight-color": tone("#77b2ce", "#ffffff"),
        "hillshade-accent-color": tone("#122548", "#b1c2cb"),
        "hillshade-exaggeration": zoom(2, 0.38, 7, 0.64, 11, 0.75, 15, 0.36),
      },
    },
    {
      id: "atlas-water",
      type: "fill",
      source,
      "source-layer": "water",
      filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: { "fill-color": water, "fill-outline-color": tone("#2584a7", "#64bfd9") },
    },
    {
      id: "atlas-streams",
      type: "line",
      source,
      "source-layer": "waterway",
      minzoom: 6,
      filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: { "line-color": water, "line-width": zoom(6, 0.65, 12, 1.9, 17, 5) },
    },
    road(
      OVERLAY_BEFORE,
      trunk,
      5,
      tone("#49abff", "#ffffff"),
      zoom(5, 1.75, 10, 3.8, 14, 7, 18, 24),
      light ? 0.95 : 0.33,
    ),
    road(
      "atlas-road-local",
      classes("minor", "service", "living_street"),
      12,
      tone("#7e9ebd", "#ffffff"),
      zoom(12, 0.42, 15, 1.7, 18, 8),
      light ? 0.9 : 0.48,
    ),
    road(
      "atlas-road-secondary",
      classes("secondary", "tertiary"),
      9,
      tone("#87adcf", "#a7bacc"),
      zoom(9, 0.4, 13, 1.25, 18, 11),
      0.66,
    ),
    road(
      "atlas-road-primary",
      classes("primary"),
      7,
      tone("#b0d1ee", "#8babc8"),
      zoom(7, 0.5, 11, 1.1, 14, 2.4, 18, 14),
      0.74,
    ),
    road(
      "atlas-road-highway",
      trunk,
      5,
      tone("#97d1ff", "#547d9f"),
      zoom(5, 0.56, 10, 1.35, 14, 3, 18, 16),
      0.95,
    ),
    {
      id: "atlas-border-region",
      type: "line",
      source,
      "source-layer": "boundary",
      minzoom: 4,
      filter: ["all", ["!=", ["get", "maritime"], 1], ["in", ["get", "admin_level"], ["literal", [4, 6]]]],
      paint: {
        "line-color": tone("#99b6d2", "#6b839b"),
        "line-width": zoom(4, 0.6, 12, 1.3),
        "line-opacity": 0.44,
        "line-dasharray": [4, 3],
      },
    },
    {
      id: "atlas-border-country",
      type: "line",
      source,
      "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: {
        "line-color": tone("#bad6ef", "#547193"),
        "line-width": zoom(1, 0.75, 7, 1.55, 14, 2.3),
        "line-opacity": 0.8,
      },
    },
    {
      id: "atlas-buildings",
      type: "fill-extrusion",
      source,
      "source-layer": "building",
      minzoom: 13,
      filter: ["!=", ["get", "hide_3d"], true],
      paint: {
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 0],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-color": [
          "interpolate",
          ["linear"],
          ["coalesce", ["get", "render_height"], 0],
          0,
          tone("#3a5374", "#eaf1f7"),
          28,
          tone("#6388af", "#bed3e5"),
          100,
          tone("#9ccdf0", "#87adc9"),
        ],
        "fill-extrusion-opacity": zoom(13, 0, 14.4, 0.85, 16, 0.96),
        "fill-extrusion-vertical-gradient": true,
      },
    },
    {
      id: "atlas-label-street",
      type: "symbol",
      source,
      "source-layer": "transportation_name",
      minzoom: 14,
      filter: ["all", ["has", "name"], classes("minor", "primary", "secondary", "tertiary", "trunk")],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 360,
        "text-field": french,
        "text-font": ["Noto Sans Regular"],
        "text-size": zoom(14, 10.5, 18, 13),
      },
      paint: labelPaint,
    },
    {
      id: "atlas-label-water",
      type: "symbol",
      source,
      "source-layer": "water_name",
      layout: {
        "text-field": french,
        "text-font": ["Noto Sans Italic"],
        "text-size": zoom(2, 11, 10, 13, 16, 15),
        "text-letter-spacing": 0.08,
        "text-padding": 10,
        "text-pitch-alignment": "viewport",
      },
      paint: { ...labelPaint, "text-color": tone("#8cd9f1", "#166287") },
    },
    // MapLibre réserve d'abord l'espace aux derniers calques de texte.
    place(
      "district",
      classes("suburb", "quarter", "neighbourhood", "hamlet"),
      12,
      22,
      zoom(12, 10.5, 16, 13),
    ),
    place("village", classes("village"), 11, 18, zoom(11, 11, 14, 13.5)),
    place("town", classes("town"), 7, 17, zoom(7, 11, 10, 12, 14, 15)),
    place("region", classes("state", "province"), 4, 7, zoom(4, 11, 7, 13)),
    place(
      "city",
      ["all", classes("city"), ["!=", ["get", "capital"], 2]],
      3,
      16,
      zoom(3, 11.5, 8, 13, 13, 17),
      "Bold",
    ),
    place(
      "capital",
      ["all", classes("city"), ["==", ["get", "capital"], 2]],
      3,
      16,
      zoom(3, 12, 8, 16.5, 13, 20),
      "Bold",
    ),
    place("country", classes("country"), 1, 6, zoom(1, 10, 5, 14), "Bold"),
  ];

  return {
    version: 8,
    name: light ? "HollyWeather · Jour" : "HollyWeather · Nuit",
    glyphs: tiles + "/fonts/{fontstack}/{range}.pbf",
    sources: {
      // Le TileJSON fournit les URL versionnées et les crédits OpenFreeMap, OpenMapTiles et OSM.
      [source]: { type: "vector", url: tiles + "/planet" },
      [DEM_SOURCE]: { ...dem },
      // MapLibre recommande deux caches distincts pour le maillage et l’ombrage.
      "atlas-shading": { ...dem, maxzoom: 12 },
    },
    sky: {
      "sky-color": tone("#07152f", "#75baf0"),
      "horizon-color": tone("#477ba6", "#ebf6ff"),
      "fog-color": tone("#203d60", "#d9ecf7"),
      "fog-ground-blend": 0.78,
      "horizon-fog-blend": 0.56,
      "sky-horizon-blend": 0.62,
      "atmosphere-blend": zoom(0, 0.84, 5, 0.25, 9, 0),
    },
    light: { anchor: "map", position: [1.5, 320, 55], color: tone("#c4e3ff", "#fff4dc"), intensity: 0.51 },
    layers,
  };
}
