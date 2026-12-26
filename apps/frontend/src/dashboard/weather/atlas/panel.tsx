import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  CloudSun,
  Droplets,
  Flower2,
  Leaf,
  Layers,
  Map as MapIcon,
  Mountain,
  Radio,
  RotateCcw,
  Search,
  Thermometer,
  Wind,
  X,
  type LucideIcon,
} from "lucide-react";
import { fields, type Field } from "./fields";
import { defaults, type Settings, type Patch } from "./preferences";

const groups = [...new Set(fields.map((f) => f.group))];
const icons: Record<string, LucideIcon> = {
  Atmosphère: Thermometer,
  Précipitations: Droplets,
  Ciel: CloudSun,
  Sol: Mountain,
  Air: Leaf,
  Pollens: Flower2,
};
const options = [
  ["terrain", "Relief et ombrage"],
  ["buildings", "Bâtiments 3D"],
  ["roads", "Réseau routier"],
  ["labels", "Noms des lieux"],
  ["borders", "Frontières"],
  ["rings", "Anneaux de distance"],
] as const;
const fold = (str: string) => str.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").trim();

function Toggle({
  on,
  change,
  label,
  icon: Icon,
}: {
  on: boolean;
  change: () => void;
  label: string;
  icon?: LucideIcon;
}) {
  return (
    <button type="button" className="at-toggle" role="switch" aria-checked={on} onClick={change}>
      {Icon && <Icon size={18} />}
      <span>{label}</span>
      <i />
    </button>
  );
}
function Opacity({ value, name, change }: { value: number; name: string; change: (n: number) => void }) {
  return (
    <label className="at-opacity">
      Opacité
      <input
        type="range"
        min="5"
        max="100"
        step="1"
        aria-label={"Opacité · " + name}
        value={value}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
      <output>{value} %</output>
    </label>
  );
}
export function Panel({
  cfg,
  patch,
  field,
  close,
  light,
  zoom,
  ringSize,
}: {
  cfg: Settings;
  patch: Patch;
  field?: Field;
  close: () => void;
  light: boolean;
  zoom: number;
  ringSize: number;
}) {
  const [layers, change] = useState(true);
  const [group, expand] = useState(field?.group ?? "");
  const [q, query] = useState("");
  const term = fold(q);
  const visible = term
    ? fields.filter((f) => fold(f.name + " " + f.unit + " " + f.group + " " + f.id).includes(term))
    : fields;
  return (
    <aside className="at-panel at-glass" aria-label="Configuration du radar">
      <div className="at-panel-header">
        <button aria-pressed={layers} onClick={() => change(true)}>
          <Layers size={17} /> Couches
        </button>
        <button aria-pressed={!layers} onClick={() => change(false)}>
          <MapIcon size={17} /> Carte
        </button>
        <button className="at-dismiss" aria-label="Masquer le panneau" onClick={close}>
          <ChevronLeft size={18} />
        </button>
      </div>
      {layers ? (
        <div className="at-config">
          <Toggle
            on={cfg.rain}
            change={() => patch({ rain: !cfg.rain })}
            label="Radar de pluie"
            icon={Radio}
          />
          {cfg.rain && (
            <Opacity name="Radar" value={cfg.rainOpacity} change={(rainOpacity) => patch({ rainOpacity })} />
          )}
          <Toggle on={cfg.wind} change={() => patch({ wind: !cfg.wind })} label="Flux du vent" icon={Wind} />
          <div className="at-divider" />
          <div className="at-caption">
            Modèles météo <small>{visible.length}</small>
          </div>
          <div className="at-search">
            <Search size={16} />
            <input
              placeholder="Rechercher une couche"
              aria-label="Rechercher une couche"
              value={q}
              maxLength={70}
              onChange={(e) => query(e.target.value)}
            />
            {q && (
              <button aria-label="Effacer la recherche" onClick={() => query("")}>
                <X size={15} />
              </button>
            )}
          </div>
          {field && (
            <div className="at-chosen">
              <button
                onClick={() => patch({ field: "" })}
                title="Retirer la couche"
                aria-label={"Retirer " + field.name}
              >
                <i style={{ background: "linear-gradient(145deg," + field.colors.join(",") + ")" }} />
                {field.name}
                <X size={16} />
              </button>
              <Opacity name={field.name} value={cfg.opacity} change={(opacity) => patch({ opacity })} />
            </div>
          )}
          {!visible.length && <p>Aucune couche trouvée</p>}
          {groups.map((name) => {
            const list = visible.filter((f) => f.group === name);
            if (!list.length) return null;
            const Icon = icons[name],
              open = !!term || name === group;
            return (
              <div key={name} className="at-group">
                <button aria-expanded={open} disabled={!!term} onClick={() => expand(open ? "" : name)}>
                  <Icon size={17} />
                  {name}
                  <small>{list.length}</small>
                  {!term && <ChevronDown size={15} />}
                </button>
                {open && (
                  <div className="at-fields">
                    {list.map((f) => (
                      <button
                        key={f.id}
                        aria-pressed={field === f}
                        onClick={() => {
                          patch({ field: field === f ? "" : f.id });
                          if (matchMedia("(max-width:760px)").matches) close();
                        }}
                      >
                        <i style={{ background: "linear-gradient(90deg," + f.colors.join(",") + ")" }} />
                        {f.name}
                        {field === f ? <Check size={16} /> : <small>{f.unit}</small>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="at-config">
          <div className="at-caption">Fond de carte</div>
          <div className="at-bases">
            <button aria-pressed={!cfg.photo} onClick={() => patch({ photo: false })}>
              <MapIcon />
              {light ? "Azur" : "Minuit"}
            </button>
            <button aria-pressed={cfg.photo} onClick={() => patch({ photo: true })}>
              <Mountain />
              Satellite
            </button>
          </div>
          {cfg.photo && <p>Sentinel-2 · Mosaïque de 2024</p>}
          <div className="at-divider" />
          {options.map(([key, label]) => (
            <div key={key}>
              <Toggle on={cfg[key]} change={() => patch({ [key]: !cfg[key] })} label={label} />
              {key === "buildings" && cfg.buildings && zoom < 13.5 && (
                <p>Visibles à l’échelle du quartier.</p>
              )}
              {key === "rings" && cfg.rings && (
                <p>
                  Un cercle tous les {ringSize >= 1 ? ringSize + " km" : ringSize * 1000 + " m"} autour de la
                  ville.
                </p>
              )}
            </div>
          ))}
          <div className="at-divider" />
          <button className="at-restore" onClick={() => patch({ ...defaults, tilt: cfg.tilt })}>
            <RotateCcw size={15} /> Réinitialiser les couches
          </button>
        </div>
      )}
    </aside>
  );
}
