import { useEffect, useState } from "react";
import { MapPin, Search, House } from "lucide-react";
import { Modal } from "../components/dialogs";
import { defaultPlace, searchPlaces, type Place } from "./data";

export function CityPicker({ choose, close }: { choose: (place: Place) => void; close: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [status, setStatus] = useState("");
  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const cities = await searchPlaces(term, controller.signal);
        if (controller.signal.aborted) return;
        setResults(cities);
        setStatus(cities.length ? "" : "Aucun lieu trouvé.");
      } catch {
        if (!controller.signal.aborted) setStatus("Recherche indisponible. Réessaie dans un instant.");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);
  return (
    <Modal title="Lieu des prévisions" close={close}>
      <form
        className="wx-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (results[0]) choose(results[0]);
        }}
      >
        <label>
          <Search size={18} />
          <input
            autoFocus
            aria-label="Ville ou code postal"
            value={query}
            placeholder="Ville ou code postal"
            maxLength={100}
            type="search"
            onChange={(e) => {
              const text = e.currentTarget.value;
              if (text.trim() !== term) {
                setResults([]);
                setStatus(text.trim().length < 2 ? "" : "Recherche…");
              }
              setQuery(text);
            }}
          />
        </label>
        <p role="status">{status}</p>
        {results.map((p, i) => (
          <button type="button" key={i} onClick={() => choose(p)}>
            <MapPin size={18} />
            <span>
              {p.name}
              <small>{[p.region, p.country].filter(Boolean).join(" · ")}</small>
            </span>
          </button>
        ))}
        <button type="button" onClick={() => choose(defaultPlace)}>
          <House size={18} />
          <span>
            {defaultPlace.name}
            <small>Ville par défaut</small>
          </span>
        </button>
        <p>La ville change les prévisions et le radar. Les capteurs restent ceux de ta station.</p>
      </form>
    </Modal>
  );
}
