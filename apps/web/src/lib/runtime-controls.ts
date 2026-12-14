/** The public half of the emergency controls, shared by the server, the API and the tracker page. */
export interface RuntimeControls {
  noMap: boolean;
  simplifiedTracker: boolean;
  killedFeatures: { weather: boolean; soundscape: boolean };
}

export const NORMAL_CONTROLS: RuntimeControls = {
  noMap: false,
  simplifiedTracker: false,
  killedFeatures: { weather: false, soundscape: false },
};

/** What the public site applies when the stored record cannot be read. */
export const SAFE_CONTROLS: RuntimeControls = {
  noMap: true,
  simplifiedTracker: true,
  killedFeatures: { weather: true, soundscape: true },
};

/** Returns the switches from an API response, or null when the body is not one. */
export function parseRuntimeControls(value: unknown): RuntimeControls | null {
  const body = value as Partial<RuntimeControls> | null;
  const killed = body?.killedFeatures;
  const flags = [body?.noMap, body?.simplifiedTracker, killed?.weather, killed?.soundscape];
  if (!flags.every(flag => typeof flag === "boolean")) return null;
  const [noMap, simplifiedTracker, weather, soundscape] = flags as [boolean, boolean, boolean, boolean];
  return { noMap, simplifiedTracker, killedFeatures: { weather, soundscape } };
}
