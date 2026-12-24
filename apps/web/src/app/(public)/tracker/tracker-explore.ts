import { useCallback, useState } from "react";
import type { ExploreToggle } from "./tracker-chrome";

/** Exploring swaps the globe for the flat map, which has borders, place names, drag and zoom. */
export function useExplore(globeAllowed: () => boolean, setFollowing: (value: boolean) => void): { globe: boolean; explore?: ExploreToggle } {
  const [exploring, setExploring] = useState(false);
  const toggle = useCallback(() => { setExploring(value => !value); setFollowing(true); }, [setFollowing]);
  if (!globeAllowed()) return { globe: false };
  return { globe: !exploring, explore: { exploring, toggle } };
}
