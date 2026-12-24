import { useEffect, useState } from "react";
import type { createTranslator } from "@santa-tracker/localization";
import type { RouteNode } from "@/lib/locations";
import { localTimeAt } from "@/lib/tracker-local-time";
import { STOP_SELECT_EVENT } from "@/lib/tracker-map-adapter";
import { useStopCard } from "@/lib/use-stop-card";
import { PlaceNote, PlacePhoto } from "./tracker-layouts";

type Translator = ReturnType<typeof createTranslator>;

/** Only the flat map has stops to tap; leaving it unmounts the popup and forgets the selection. */
export function MapStopPopup({ onMap, ...props }: { onMap: boolean[]; nodes: RouteNode[]; translator: Translator }) {
  return onMap.every(Boolean) ? <StopPopup {...props} /> : null;
}

/** The name and card of a visited stop the visitor tapped on the map. */
function StopPopup({ nodes, translator }: { nodes: RouteNode[]; translator: Translator }) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const select = (event: Event) => setId((event as CustomEvent<string | null>).detail);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setId(null); };
    document.addEventListener(STOP_SELECT_EVENT, select);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener(STOP_SELECT_EVENT, select);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const node = nodes.find(item => item.id === id);
  if (!node) return null;
  return <StopDetails node={node} translator={translator} close={() => setId(null)} />;
}

function StopDetails({ node, translator, close }: { node: RouteNode; translator: Translator; close: () => void }) {
  const card = useStopCard(node);
  const arrived = Date.parse(node.schedule?.arrival_utc ?? "");
  return <section className="tt-stop-popup" role="dialog" aria-label={node.location.name}>
    <button type="button" className="tt-stop-popup-close" onClick={close} aria-label={translator.t("tracker.stop.close")}>×</button>
    <h2>{node.location.name}</h2>
    <p>{node.location.region}</p>
    {Number.isFinite(arrived) && <p>{translator.t("tracker.stop.visited", { time: localTimeAt(node, arrived) })}</p>}
    {card?.photo && <PlacePhoto key={node.id} photo={card.photo} place={node.location.name} />}
    {card && <PlaceNote card={card} />}
  </section>;
}
