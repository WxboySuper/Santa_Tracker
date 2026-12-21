"use client";

import { useCallback, useEffect, useState } from "react";
import { createTranslator, type MessageKey } from "@santa-tracker/localization";
import { adminCsrfHeaders } from "@/lib/admin-csrf";
import { parseRuntimeControls, type RuntimeControls } from "@/lib/runtime-controls";

const t = createTranslator().t;
const URL = "/api/admin/emergency-controls";

export const CONTROLS: { label: MessageKey; on: (c: RuntimeControls) => boolean; flip: (c: RuntimeControls) => RuntimeControls }[] = [
  { label: "admin.controls.noMap", on: c => c.noMap, flip: c => ({ ...c, noMap: !c.noMap }) },
  { label: "admin.controls.simplified", on: c => c.simplifiedTracker, flip: c => ({ ...c, simplifiedTracker: !c.simplifiedTracker }) },
  { label: "admin.controls.weather", on: c => c.killedFeatures.weather, flip: c => ({ ...c, killedFeatures: { ...c.killedFeatures, weather: !c.killedFeatures.weather } }) },
  { label: "admin.controls.soundscape", on: c => c.killedFeatures.soundscape, flip: c => ({ ...c, killedFeatures: { ...c.killedFeatures, soundscape: !c.killedFeatures.soundscape } }) },
];

interface Loaded { values: RuntimeControls; etag: string }

async function read(response: Response): Promise<Loaded> {
  const values = response.ok ? parseRuntimeControls(await response.json()) : null;
  if (!values) throw new Error("bad response");
  return { values, etag: response.headers.get("etag") ?? "" };
}

/** The state a flip would put the switch in, in words. */
const target = (values: RuntimeControls, control: (typeof CONTROLS)[number]) => t(control.on(values) ? "admin.controls.off" : "admin.controls.on");

/** Saves one flipped switch. Rejects when the stored record changed since it was loaded. */
export async function saveControl(loaded: Loaded, control: (typeof CONTROLS)[number]): Promise<Loaded> {
  return read(await fetch(URL, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json", "If-Match": loaded.etag, ...adminCsrfHeaders() },
    body: JSON.stringify({ ...control.flip(loaded.values), reason: `${t(control.label)}: switched ${target(loaded.values, control)} from /admin` }),
  }));
}

/** The tracker's emergency switches: each change is confirmed, saved and written to the audit record. */
export default function TrackerControls() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoaded(await read(await fetch(URL, { credentials: "include" })));
      setStatus("");
    } catch {
      // Old values must not pass for current ones, and clearing them brings up the retry button.
      setLoaded(null);
      setStatus(t("admin.controls.failed"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function toggle(control: (typeof CONTROLS)[number]) {
    if (!loaded || !window.confirm(t("admin.controls.confirm", { control: t(control.label), state: target(loaded.values, control) }))) return;
    setSaving(true);
    try {
      setLoaded(await saveControl(loaded, control));
      setStatus(t("admin.controls.saved"));
    } catch {
      // Also covers a change made in another session: show what is stored now.
      await load();
      setStatus(t("admin.controls.failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="tracker-controls-title" className="mb-6 rounded-xl border border-red-300/30 bg-red-950/30 p-5">
      <h2 id="tracker-controls-title" className="mb-4 text-xl font-bold">{t("admin.controls.title")}</h2>
      {!loaded && !status && <p role="status">{t("admin.controls.loading")}</p>}
      {!loaded && status && <button type="button" onClick={() => void load()} className="rounded bg-gray-600 px-4 py-2">{t("admin.controls.retry")}</button>}
      {loaded && (
        <div className="grid gap-4 sm:grid-cols-2">
          {CONTROLS.map(control => (
            <label key={control.label} className="flex min-h-16 items-center justify-between gap-4 rounded-lg bg-white/5 p-4">
              <span className="font-semibold">{t(control.label)}</span>
              <input type="checkbox" role="switch" className="h-6 w-11 accent-red-500" checked={control.on(loaded.values)} disabled={saving} onChange={() => void toggle(control)} />
            </label>
          ))}
        </div>
      )}
      {status && <p className="mt-3" role="status">{status}</p>}
    </section>
  );
}
