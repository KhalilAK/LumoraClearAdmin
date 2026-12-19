import { useEffect, useRef, useState } from "react";
import type { ItemEdit } from "../api/client";
import { AppSimulator } from "../components/AppSimulator";
import { ColorField } from "../components/ColorField";
import { CheckIcon } from "../components/Icons";
import type { PhoneFrameHandle } from "../components/PhoneFrame";
import { ItemEditor, type Item, type Where } from "../components/ItemEditor";
import { ReorderList } from "../components/ReorderList";
import { Segmented } from "../components/Segmented";
import { Skeleton } from "../components/Skeleton";
import { BOX_COLORS, BOX_SLIDERS, COLOR_GROUPS, COLOR_LABELS, DEFAULT_BOX, ORDERS, SCREENS, type Field } from "../config/editor";
import { APP_PREVIEW_ORIGIN } from "../config/preview";
import { useTheme } from "../context/ThemeContext";
import { darkPalette, lightPalette } from "../theme/colors";
import { designFrom, recordOf, useAppEdits, type Mode, type Value } from "../utils/useAppEdits";

const DEFAULT_COLORS = { light: lightPalette, dark: darkPalette };

// What was clicked in the preview. Sent by the app's AdminEditBridge.tsx.
interface Selection {
  contentKeys: string[];
  textColors: string[];
  backgroundColors: string[];
  card: boolean;
  section: string | null;
  item?: Item | null; // missing from older versions of the app
}

// The app itself, next to the settings for whatever was clicked in it. Edits
// show in the preview right away and reach the real app on Save.
export function EditPage() {
  const { refetchColors } = useTheme();
  const { canDesign, versions, draftIsCurrent, saveDraft, restore, saved, edits, canUndo, saving, justSaved, error, set, undo, discard, save } = useAppEdits();
  const [mode, setMode] = useState<Mode>("light");
  const [screen, setScreen] = useState<string | null>("dashboard");
  const [clicksEdit, setClicksEdit] = useState(true);
  // Whether the app in the preview is new enough to support click-to-edit.
  const [canClick, setCanClick] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  // Wording the app came with, for text that was never customized.
  const [original, setOriginal] = useState<Record<string, string>>({});
  const [where, setWhere] = useState<Where>("here");
  const [wording, setWording] = useState<string[]>([]); // all of the app's wording
  const [wordingQuery, setWordingQuery] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const frameRef = useRef<PhoneFrameHandle>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Records the preview has been sent. It ignores the saved version of those
  // until it reloads, so they have to be sent again on every change.
  const sentRef = useRef(new Set<string>());
  // Sending colors also switches the app's theme, and the app reports every
  // switch back. So they're only sent when they changed or a switch is wanted;
  // answering each report would flip the theme back and forth forever.
  const sentColorsRef = useRef<Partial<Record<Mode, string>>>({});
  const switchThemeRef = useRef(false);
  const appStartedRef = useRef(false);

  const read = (path: string): Value | undefined => (path in edits ? edits[path] : (saved?.[path] ?? original[path])) ?? undefined;
  const text = (path: string) => String(read(path) ?? "");
  const change = (path: string, value: Value) => set({ [path]: value }, original);
  const changeCount = Object.keys(edits).length;

  const getItem = (key: string) => (read(`item/${key}`) ?? {}) as ItemEdit;
  function setItem(key: string, edit: ItemEdit) {
    const kept = Object.entries(edit).filter(([, value]) => value !== undefined && (typeof value !== "object" || Object.keys(value).length > 0));
    change(`item/${key}`, kept.length ? Object.fromEntries(kept) : null);
  }
  const getText = (wordingKey: string) => read(`texts/${wordingKey}`) as string | undefined;
  const setText = (wordingKey: string, value: string) => change(`texts/${wordingKey}`, value === wordingKey ? null : value);
  function setItemText(key: string, wordingKey: string, value: string) {
    if (where === "everywhere") return setText(wordingKey, value);
    const edit = getItem(key);
    const others = { ...edit.text };
    delete others[wordingKey];
    const unchanged = value === (getText(wordingKey) ?? wordingKey);
    setItem(key, { ...edit, text: unchanged ? others : { ...others, [wordingKey]: value } });
  }

  function post(type: string, data: object) {
    frameRef.current?.postMessage({ type: `LUMORACLEAR_${type}`, ...data }, APP_PREVIEW_ORIGIN);
  }

  function syncPreview() {
    if (!saved) return;
    const sent = sentRef.current;
    for (const path of Object.keys(edits)) sent.add(recordOf(path) === "design/live" ? "design" : path.startsWith("content/") ? path.split("/").slice(0, 2).join("/") : path.startsWith("order/") ? path : path.split("/")[0]);

    const all = { ...original, ...saved, ...edits };
    const pick = (record: string) =>
      Object.fromEntries(
        Object.entries(all)
          .filter(([path]) => path.startsWith(`${record}/`))
          .map(([path, value]) => [path.slice(record.length + 1), value])
      );

    if (sent.has("design")) {
      post("PREVIEW_DESIGN", { design: designFrom(Object.fromEntries(Object.entries(all).filter(([, value]) => value !== null))) });
    }
    for (const record of sent) {
      const [kind, name] = record.split("/");
      if (kind === "content") post("PREVIEW_PAGE_CONTENT", { pageKey: name, content: pick(record) });
      if (record === "order/dashboard") post("PREVIEW_DASHBOARD_LAYOUT", { order: all[record] });
      else if (kind === "order") post("PREVIEW_PAGE_LAYOUT", { pageKey: name, order: all[record] });
    }
    if (sent.has("box")) {
      for (const m of ["light", "dark"]) post("PREVIEW_CARD_STYLE", { mode: m, style: pick(`box/${m}`) });
    }
    // Only the theme being viewed. The other is sent when it's switched to.
    if (sent.has("colors")) {
      const colors = pick(`colors/${mode}`);
      const key = JSON.stringify(colors);
      if (switchThemeRef.current || sentColorsRef.current[mode] !== key) {
        switchThemeRef.current = false;
        sentColorsRef.current[mode] = key;
        post("PREVIEW_THEME", { mode, colors });
      }
    }
  }

  useEffect(syncPreview, [edits, mode, saved, original]);

  useEffect(() => {
    if (canClick) post("EDIT_MODE", { enabled: clicksEdit });
  }, [canClick, clicksEdit]);

  const onMessage = useRef<(event: MessageEvent) => void>(() => {});
  onMessage.current = (event) => {
    if (!APP_PREVIEW_ORIGIN || event.origin !== APP_PREVIEW_ORIGIN || !frameRef.current?.isSource(event)) return;
    const data = event.data;
    switch (data?.type) {
      // Sent by every version of the app.
      case "LUMORACLEAR_CURRENT_CONTENT_PAGE":
        setScreen(data.pageKey);
        syncPreview();
        break;

      // Sent when the app starts, and when its screen, theme or edit mode changes.
      case "LUMORACLEAR_EDIT_PAGE": {
        setCanClick(true);
        if (data.pageKey !== screen) setSelection(null);
        setScreen(data.pageKey);
        if (data.editing !== clicksEdit) post("EDIT_MODE", { enabled: clicksEdit });
        if (data.pageKey && !sentRef.current.has(`content/${data.pageKey}`)) {
          const texts = Object.entries(data.content as Record<string, string>);
          setOriginal((prev) => ({ ...prev, ...Object.fromEntries(texts.map(([key, value]) => [`content/${data.pageKey}/${key}`, value])) }));
        }
        const starting = !appStartedRef.current;
        appStartedRef.current = true;
        if (starting) sentColorsRef.current = {}; // it may have missed what was sent while loading
        if (data.theme !== mode) {
          // Switched inside the app while using it normally: follow it. The
          // preview is updated once the new mode is set.
          if (!clicksEdit && !data.editing && !(starting && sentRef.current.has("colors"))) {
            setMode(data.theme);
            break;
          }
          sentRef.current.add("colors");
          switchThemeRef.current = true;
        }
        syncPreview();
        break;
      }

      case "LUMORACLEAR_EDIT_SELECT":
        if (data.item?.key !== selection?.item?.key) setWhere("here");
        setSelection(data);
        // On small screens the settings are below the preview.
        if (data.contentKeys.length !== 1 && panelRef.current && panelRef.current.getBoundingClientRect().top > window.innerHeight * 0.75) {
          panelRef.current.scrollIntoView({ behavior: "smooth" });
        }
        break;

      case "LUMORACLEAR_EDIT_TEXTS":
        setWording(data.texts);
        break;

      case "LUMORACLEAR_EDIT_TEXT":
        if (data.itemKey) {
          if (canDesign) setItemText(data.itemKey, data.original, String(data.value));
        } else if (SCREENS[data.pageKey]?.fields.some((f) => f.key === data.contentKey)) {
          change(`content/${data.pageKey}/${data.contentKey}`, String(data.value));
        }
        break;
    }
  };
  useEffect(() => {
    const listener = (event: MessageEvent) => onMessage.current(event);
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, []);

  function switchMode(next: Mode) {
    sentRef.current.add("colors"); // the app only changes theme along with colors
    switchThemeRef.current = true;
    setMode(next);
  }

  async function saveAll() {
    const records = await save();
    if (records.some((record) => record.startsWith("colors/"))) refetchColors(); // this site uses them too
  }

  const config = screen ? SCREENS[screen] : undefined;
  const order = screen ? ORDERS[screen] : undefined;

  const colorField = (key: string, label: string, id: string) => {
    const path = `colors/${mode}/${key}`;
    return <ColorField key={id} fieldKey={id} label={label} value={text(path)} onChange={(v) => change(path, v)} />;
  };
  const textFields = (fields: Field[], prefix: string) => (
    <div className="field-stack">
      {fields.map((field) => {
        const path = `content/${screen}/${field.key}`;
        return <TextField key={field.key} id={`${prefix}-${field.key}`} label={field.label} value={text(path)} onChange={(v) => change(path, v)} />;
      })}
    </div>
  );
  const boxFields = (prefix: string) => (
    <div className="field-stack">
      {BOX_SLIDERS.map((field) => {
        const path = `box/${mode}/${field.key}`;
        const id = `${prefix}-${field.key}`;
        return (
          <div key={field.key}>
            <label className="field-label slider-label" htmlFor={id}>
              {field.label}
              <output>{text(path)}</output>
            </label>
            <input
              id={id}
              type="range"
              className="slider"
              min={field.min}
              max={field.max}
              step={field.step}
              value={Number(read(path))}
              onChange={(e) => change(path, Number(e.target.value))}
            />
          </div>
        );
      })}
      {BOX_COLORS.map((field) => {
        const path = `box/${mode}/${field.key}`;
        return <ColorField key={field.key} fieldKey={`${prefix}-${field.key}`} label={field.label} value={text(path)} onChange={(v) => change(path, v)} />;
      })}
    </div>
  );
  const orderList = (selectedKey?: string) => {
    if (!order) return null;
    const path = `order/${order.key}`;
    const full = (read(path) ?? []) as string[];
    const movable = full.filter((key) => order.items[key]);
    return (
      <ReorderList
        items={movable.map((key) => ({ key, label: order.items[key] }))}
        selectedKey={selectedKey}
        onMove={(from, to) => {
          if (to < 0 || to >= movable.length || from === to) return;
          const next = [...movable];
          next.splice(to, 0, ...next.splice(from, 1));
          change(path, [...next, ...full.filter((key) => !order.items[key])]);
        }}
      />
    );
  };
  const reset = (record: string, defaults: object) => (
    <button
      className="btn-secondary"
      onClick={() => set(Object.fromEntries(Object.entries(defaults).map(([key, value]) => [`${record}/${key}`, value])), original)}
    >
      Reset to default
    </button>
  );

  const selectedFields = config?.fields.filter((f) => selection?.contentKeys.includes(f.key)) ?? [];
  const selectedItem = selection && (selection.section ?? order?.itemForText?.[selection.contentKeys[0]]);
  const selectedColors = selection
    ? [
        ...selection.textColors.map((key) => ({ key, kind: "Text color" })),
        ...selection.backgroundColors.map((key) => ({ key, kind: "Background" })),
      ].filter((c) => COLOR_LABELS[c.key])
    : [];
  const item = canDesign ? selection?.item : null;
  const nothingToEdit = !item && selectedFields.length === 0 && selectedColors.length === 0 && !selection?.card && !selectedItem;

  const query = wordingQuery.trim().toLowerCase();
  const foundWording = query.length < 2 ? null : wording.filter((original) => `${original} ${getText(original) ?? ""}`.toLowerCase().includes(query)).slice(0, 30);

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Edit app</h1>
          <p className="page-subtitle">
            {canClick ? "Click anything in the preview to change it." : "Changes show in the preview as you make them."} Nothing reaches users until you publish.
          </p>
        </div>
      </div>

      <div className="edit-bar">
        <div className="edit-controls">
          {canClick && (
            <>
            <select
              className="text-input"
              aria-label="Screen"
              value={screen && SCREENS[screen] ? screen : ""}
              onChange={(e) => post("EDIT_OPEN_SCREEN", { pageKey: e.target.value })}
            >
              {!config && <option value="">Other screen</option>}
              {Object.entries(SCREENS).map(([key, { title }]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
            <Segmented
              label="What clicking in the preview does"
              value={clicksEdit ? "edit" : "use"}
              onChange={(next) => setClicksEdit(next === "edit")}
              options={[
                { value: "edit", label: "Edit" },
                { value: "use", label: "Use app" },
              ]}
            />
            </>
          )}
          <Segmented<Mode>
            label="Theme"
            value={mode}
            onChange={switchMode}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </div>
        <div className="editor-actions">
          <span role="status" className="meta-text">
            {changeCount > 0 ? (
              `${changeCount} unpublished ${changeCount === 1 ? "change" : "changes"}${draftIsCurrent ? ", draft saved" : ""}`
            ) : justSaved ? (
              <span className="status status-success">
                <CheckIcon size={14} />
                Published
              </span>
            ) : null}
          </span>
          <button className="btn-secondary" onClick={undo} disabled={!canUndo || saving}>
            Undo
          </button>
          <button className="btn-secondary" onClick={discard} disabled={changeCount === 0 || saving}>
            Discard
          </button>
          {canDesign && (
            <button className="btn-secondary" onClick={saveDraft} disabled={changeCount === 0 || saving || draftIsCurrent}>
              Save draft
            </button>
          )}
          <button className="btn-primary" onClick={saveAll} disabled={changeCount === 0 || saving}>
            {saving ? "Saving…" : "Publish"}
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="edit-layout">
        <section className="edit-preview" aria-label="Live preview">
          <AppSimulator
            frameRef={frameRef}
            reloadKey={reloadKey}
            onReload={() => {
              appStartedRef.current = false;
              setSelection(null);
              setReloadKey((k) => k + 1);
            }}
            onLoad={() => {
              sentColorsRef.current = {};
              syncPreview();
            }}
          />
        </section>

        <div className="edit-panel" ref={panelRef}>
          {!saved && !error && (
            <div className="card skeleton-list">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} height={44} />
              ))}
            </div>
          )}

          {saved && canClick && (
            <section className="card" aria-live="polite">
              {!selection ? (
                <p className="edit-hint">
                  {clicksEdit ? "Click some text, a button or a box in the preview. Its settings show up here." : "The preview works like the real app. Switch back to Edit to change things."}
                </p>
              ) : (
                <div className="field-stack">
                  {!item && selectedFields.length === 0 && <h2 className="card-title">{selection.card ? "Box" : selectedItem ? "Section" : "Background"}</h2>}
                  {nothingToEdit && <p className="edit-hint">This part can't be changed here. If a popup is in the way, choose Use app, close it, then go back to Edit.</p>}
                  {selectedFields.length > 0 && textFields(selectedFields, "selected")}
                  {item && (
                    <ItemEditor
                      key={item.key}
                      item={item}
                      mode={mode}
                      showTexts={selectedFields.length === 0}
                      where={where}
                      onWhere={setWhere}
                      getItem={getItem}
                      setItem={setItem}
                      getText={getText}
                      setText={setItemText}
                      onSelectOuter={() => post("EDIT_SELECT_OUTER", {})}
                    />
                  )}
                  {selectedColors.length > 0 && (
                    <details className="edit-nested" open={!item}>
                      <summary>App-wide colors used here</summary>
                      <div className="color-grid">
                        {selectedColors.map(({ key, kind }) => colorField(key, `${kind}: ${COLOR_LABELS[key]}`, `selected-${kind}-${key}`))}
                      </div>
                      <p className="meta-text">These change everywhere in the app that uses them.</p>
                    </details>
                  )}
                  {selectedItem && (
                    <div>
                      <h3 className="field-label">Position on this screen</h3>
                      {orderList(selectedItem)}
                    </div>
                  )}
                  {selection.card && (
                    <details className="edit-nested">
                      <summary>Box corners, border and shadow</summary>
                      {boxFields("selected-box")}
                    </details>
                  )}
                </div>
              )}
            </section>
          )}

          {saved && (
            <>
              {canClick && <h2 className="edit-all-title">All settings</h2>}
              <details className="card edit-group" open={!canClick}>
                <summary>Text on this screen{config && <span className="meta-text">{config.title}</span>}</summary>
                {config ? textFields(config.fields, "all") : <p className="edit-hint">This screen has no text to edit.</p>}
              </details>
              {canClick && canDesign && (
                <details className="card edit-group" onToggle={(e) => e.currentTarget.open && post("EDIT_LIST_TEXTS", {})}>
                  <summary>
                    All wording<span className="meta-text">Including pop-ups and error messages</span>
                  </summary>
                  <div className="field-stack">
                    <input
                      className="text-input"
                      type="search"
                      aria-label="Search wording"
                      placeholder="Search wording"
                      value={wordingQuery}
                      onChange={(e) => setWordingQuery(e.target.value)}
                    />
                    {foundWording ? (
                      foundWording.map((original) => (
                        <TextField key={original} id={`wording-${original}`} label={original} value={getText(original) ?? original} onChange={(v) => setText(original, v)} />
                      ))
                    ) : (
                      <p className="edit-hint">Type part of a message to find it. Changes apply everywhere it's used.</p>
                    )}
                    {foundWording?.length === 0 && <p className="edit-hint">Nothing matches.</p>}
                  </div>
                </details>
              )}
              <details className="card edit-group">
                <summary>
                  Colors<span className="meta-text">{mode === "light" ? "Light theme" : "Dark theme"}</span>
                </summary>
                {COLOR_GROUPS.map((group) => (
                  <fieldset key={group.title} className="field-group">
                    <legend>{group.title}</legend>
                    <div className="color-grid">{group.fields.map((f) => colorField(f.key, f.label, `all-${f.key}`))}</div>
                  </fieldset>
                ))}
                {reset(`colors/${mode}`, DEFAULT_COLORS[mode])}
              </details>
              <details className="card edit-group">
                <summary>
                  Box style<span className="meta-text">{mode === "light" ? "Light theme" : "Dark theme"}</span>
                </summary>
                {boxFields("all-box")}
                {reset(`box/${mode}`, DEFAULT_BOX[mode])}
              </details>
              {order && (
                <details className="card edit-group">
                  <summary>Order on this screen{config && <span className="meta-text">{config.title}</span>}</summary>
                  {orderList()}
                </details>
              )}
              {versions.length > 0 && (
                <details className="card edit-group">
                  <summary>
                    Older versions<span className="meta-text">{versions.length}</span>
                  </summary>
                  <p className="edit-hint">Restoring shows that version in the preview. Nothing changes for users until you publish it.</p>
                  <ul className="version-list">
                    {versions.map((version, i) => (
                      <li key={version.id}>
                        <span>
                          {new Date(version.created_at).toLocaleString()}
                          <span className="meta-text">{version.note ?? (i === 0 ? "Live now" : "")}</span>
                        </span>
                        <button className="btn-secondary" onClick={() => restore(version.id)} disabled={saving}>
                          Restore
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Longer copy gets a taller box.
function TextField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  // Decided once, because swapping the box while someone types loses focus.
  const [long] = useState(() => value.length > 45 || /message|description/i.test(id));
  const shared = { id, className: "text-input", value, placeholder: "The app's default text" };
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {long ? <textarea {...shared} rows={3} onChange={(e) => onChange(e.target.value)} /> : <input {...shared} type="text" onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}
