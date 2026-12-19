import { useEffect, useRef, useState } from "react";
import { api, ApiError, type ThemeColorRow, type ThemeColorsResponse } from "../api/client";
import { darkPalette, lightPalette } from "../theme/colors";
import { useTheme } from "../context/ThemeContext";
import { Skeleton } from "../components/Skeleton";
import type { PhoneFrameHandle } from "../components/PhoneFrame";
import { ColorField } from "../components/ColorField";
import { Segmented } from "../components/Segmented";
import { EditorHeader } from "../components/EditorHeader";
import { AppSimulator } from "../components/AppSimulator";
import { APP_PREVIEW_ORIGIN } from "../config/preview";

type Mode = "light" | "dark";

// Grouped by what the color is used for, so the right one is easy to find.
const FIELD_GROUPS: { title: string; fields: Record<string, string> }[] = [
  {
    title: "Brand",
    fields: { baseColor: "Base color", buttonColor: "Button", tint: "Tint (rare accent)" },
  },
  {
    title: "Backgrounds",
    fields: { background: "Page", secondaryBackground: "Page, secondary", boxBackground: "Boxes and cards", shadow: "Shadow" },
  },
  {
    title: "Text",
    fields: { text: "Main text", secondaryText: "Secondary text", invertText: "Text on filled surfaces" },
  },
  {
    title: "Status",
    fields: { paid: "Bill paid", pending: "Bill pending", error: "Error", errorLightLight: "Error background" },
  },
];

const FIELD_ORDER = FIELD_GROUPS.flatMap((group) => Object.keys(group.fields));

function defaultsFor(mode: Mode) {
  return mode === "light" ? lightPalette : darkPalette;
}

function toEditable(row: ThemeColorRow | null, mode: Mode): Record<string, string> {
  const base = defaultsFor(mode);
  const out: Record<string, string> = {};
  for (const key of FIELD_ORDER) {
    out[key] = (row?.[key as keyof ThemeColorRow] as string) ?? base[key as keyof typeof base];
  }
  return out;
}

export function ColorScheme() {
  const { refetchColors } = useTheme();
  const [mode, setMode] = useState<Mode>("light");
  const [previewMode, setPreviewMode] = useState<"static" | "live">("static");
  const [liveReloadKey, setLiveReloadKey] = useState(0);
  const liveFrameRef = useRef<PhoneFrameHandle>(null);
  const [remote, setRemote] = useState<ThemeColorsResponse | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>(toEditable(null, "light"));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    api
      .getThemeColors()
      .then((res) => {
        setRemote(res);
        setDraft(toEditable(res[mode], mode));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load theme colors"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pushes the in-progress (unsaved) draft into the live app simulator so
  // edits show up immediately, instead of only after Save. No-ops if the
  // simulator isn't open (ref is unset) — the Expo app applies this in
  // memory only, per its own ThemeContext postMessage listener.
  function sendLivePreview() {
    liveFrameRef.current?.postMessage({ type: "LUMORACLEAR_PREVIEW_THEME", mode, colors: draft }, APP_PREVIEW_ORIGIN);
  }

  useEffect(() => {
    if (previewMode === "live") sendLivePreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, mode, previewMode]);

  function switchMode(next: Mode) {
    setMode(next);
    setDraft(toEditable(remote?.[next] ?? null, next));
    setSavedAt(null);
  }

  function updateField(key: string, value: string) {
    setDraft((d) => ({ ...d, [key]: value }));
    setSavedAt(null);
  }

  function resetToDefaults() {
    setDraft(toEditable(null, mode));
    setSavedAt(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.putThemeColors(mode, draft);
      setRemote((r) => ({ ...(r ?? { light: null, dark: null }), [mode]: updated }) as ThemeColorsResponse);
      setSavedAt(Date.now());
      refetchColors(); // so this site's own chrome picks up the change immediately
      // Reload the live simulator so it drops the in-memory preview override
      // and re-fetches the real saved value — confirms the save actually took.
      setLiveReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save theme colors");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <Segmented<Mode>
        label="Theme"
        value={mode}
        onChange={switchMode}
        options={[
          { value: "light", label: "Light theme" },
          { value: "dark", label: "Dark theme" },
        ]}
      />

      {error && <div className="error-banner">{error}</div>}

      {loading && (
        <div className="edit-preview-layout">
          <section className="card">
            <Skeleton width="30%" style={{ marginBottom: 16 }} />
            <div className="color-grid">
              {FIELD_ORDER.map((key) => (
                <Skeleton key={key} height={70} />
              ))}
            </div>
          </section>
          <section className="card">
            <Skeleton width="30%" height={20} style={{ marginBottom: 12 }} />
            <Skeleton height={140} />
          </section>
        </div>
      )}

      {!loading && (
        <div className="edit-preview-layout">
          <section className="card">
            <EditorHeader
              title={`${mode === "light" ? "Light" : "Dark"} palette`}
              saving={saving}
              saved={savedAt !== null}
              onSave={save}
              onReset={resetToDefaults}
            />

            {FIELD_GROUPS.map((group) => (
              <fieldset key={group.title} className="field-group">
                <legend>{group.title}</legend>
                <div className="color-grid">
                  {Object.entries(group.fields).map(([key, label]) => (
                    <ColorField key={key} fieldKey={key} label={label} value={draft[key]} onChange={(v) => updateField(key, v)} />
                  ))}
                </div>
              </fieldset>
            ))}
          </section>

          <section className="card">
            <div className="editor-header">
              <h2 className="card-title">Preview</h2>
              <Segmented<"static" | "live">
                label="Preview type"
                value={previewMode}
                onChange={setPreviewMode}
                options={[
                  { value: "static", label: "Sample" },
                  { value: "live", label: "Live app" },
                ]}
              />
            </div>

            {previewMode === "static" && <Preview colors={draft} />}

            {previewMode === "live" && (
              <AppSimulator
                frameRef={liveFrameRef}
                reloadKey={liveReloadKey}
                onReload={() => setLiveReloadKey((k) => k + 1)}
                onLoad={sendLivePreview}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Preview({ colors }: { colors: Record<string, string> }) {
  return (
    <div
      style={{
        borderRadius: 10,
        padding: 20,
        background: `linear-gradient(180deg, ${colors.background}, ${colors.secondaryBackground})`,
      }}
    >
      <div
        style={{
          background: colors.boxBackground,
          borderRadius: 10,
          padding: 16,
          boxShadow: `2px 2px 4px ${colors.shadow}`,
          maxWidth: 360,
        }}
      >
        <div style={{ color: colors.text, fontWeight: 700, fontSize: 18, marginBottom: 4 }}>Sample card</div>
        <div style={{ color: colors.secondaryText, fontSize: 12, marginBottom: 16 }}>Secondary / meta text</div>

        <div className="preview-strip">
          <button
            style={{
              padding: "10px 18px",
              borderRadius: 8,
              border: "none",
              background: `linear-gradient(120deg, ${colors.buttonColor}, ${colors.baseColor})`,
              color: colors.invertText,
              fontWeight: 600,
              fontSize: 15,
            }}
          >
            Primary button
          </button>

          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <span style={{ width: 10, height: 10, borderRadius: 10, background: colors.pending, display: "inline-block" }} />
            <span style={{ color: colors.text }}>Pending</span>
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <span style={{ width: 10, height: 10, borderRadius: 10, background: colors.paid, display: "inline-block" }} />
            <span style={{ color: colors.text }}>Paid</span>
          </span>
        </div>

        <div
          style={{
            marginTop: 16,
            padding: "10px 14px",
            borderRadius: 8,
            background: colors.errorLightLight,
            color: colors.error,
            fontSize: 13,
          }}
        >
          Error state sample
        </div>
      </div>
    </div>
  );
}
