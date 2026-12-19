import { useState } from "react";
import type { ItemEdit, Swap } from "../api/client";
import type { Mode } from "../utils/useAppEdits";
import { ColorField } from "./ColorField";
import { Segmented } from "./Segmented";
import { SwapPicker } from "./SwapPicker";

// Any text, box, button, icon or image clicked in the preview. Sent by the
// app's AdminEditBridge.tsx; `style` is how it looks right now.
export interface Item {
  key: string;
  kind: "text" | "box" | "gradient" | "image" | "icon" | "input";
  texts: string[]; // the original wording
  from?: string; // set when it can be swapped: the original icon's name, or "image"
  canHide: boolean;
  hasOuter: boolean;
  style: Record<string, string | number>;
}

export type Where = "here" | "everywhere";

interface Props {
  item: Item;
  mode: Mode;
  showTexts: boolean; // false when this text already has its own field
  where: Where;
  onWhere: (where: Where) => void;
  getItem: (key: string) => ItemEdit;
  setItem: (key: string, edit: ItemEdit) => void;
  getText: (original: string) => string | undefined; // the wording used everywhere
  setText: (itemKey: string, original: string, value: string) => void;
  onSelectOuter: () => void;
}

const NAMES = { text: "Text", box: "Box", gradient: "Box", image: "Image", icon: "Icon", input: "Text box" };
const WEIGHTS = { "400": "Regular", "500": "Medium", "600": "Semibold", "700": "Bold", "800": "Extra bold" };
const SIDES = ["Top", "Right", "Bottom", "Left"];

function toHex(color: string): string {
  const parts = color
    .match(/rgba?\(([^)]+)\)/)?.[1]
    .split(",")
    .map(Number);
  if (!parts) return color;
  const alpha = parts[3] ?? 1;
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return `#${parts.slice(0, 3).map(hex).join("")}${alpha < 1 ? hex(alpha * 255) : ""}`;
}

export function ItemEditor({ item, mode, showTexts, where, onWhere, getItem, setItem, getText, setText, onSelectOuter }: Props) {
  // The last part of a key is the item itself, wherever it's used.
  const base = item.key.split(".").pop()!;
  const shared = item.key !== base;
  const target = where === "here" ? item.key : base;
  const edit = getItem(target);
  const hidden = (where === "here" ? getItem(item.key).hidden : undefined) ?? getItem(base).hidden ?? false;
  const edited = Object.keys(edit).length > 0 || (where === "everywhere" && item.texts.some((original) => getText(original) !== undefined));

  const look = (part: "style" | Mode, name: string) => (where === "here" ? getItem(item.key)[part]?.[name] : undefined) ?? getItem(base)[part]?.[name];
  const setPart = (part: "style" | Mode, name: string, value: string | number) => setItem(target, { ...edit, [part]: { ...edit[part], [name]: value } });

  const number = (name: string, label: string, min: number, max: number, step = 1) => (
    <NumberField
      key={`${target}-${name}`}
      id={`item-${name}`}
      label={label}
      min={min}
      max={max}
      step={step}
      value={Number(look("style", name) ?? item.style[name])}
      onChange={(value) => setPart("style", name, value)}
    />
  );
  const color = (name: string, label: string) => (
    <ColorField
      key={name}
      fieldKey={`item-${name}`}
      label={label}
      value={String(look(mode, name) ?? toHex(String(item.style[name])))}
      onChange={(value) => setPart(mode, name, value)}
    />
  );
  const choice = (name: string, label: string, value: string, options: Record<string, string>) => (
    <div>
      <label className="field-label" htmlFor={`item-${name}`}>
        {label}
      </label>
      <select id={`item-${name}`} className="text-input" value={value} onChange={(e) => setPart("style", name, e.target.value)}>
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );

  const { from } = item;
  const swap = from ? ((where === "here" ? getItem(item.key).swap?.[from] : undefined) ?? getItem(base).swap?.[from]) : undefined;
  const isPicture = swap ? !!swap.image : item.kind === "image";
  // Pictures show in their own colors, unless the app or an edit gives them one.
  const ownColor = look(mode, "color");
  const tinted = !!from && (ownColor !== undefined || (!swap && !!item.style.color));
  const withoutColor = (colors: ItemEdit["light"]) => Object.fromEntries(Object.entries(colors ?? {}).filter(([name]) => name !== "color"));
  const setOneColor = (value: string | null) =>
    setItem(target, {
      ...edit,
      light: value ? { ...edit.light, color: value } : withoutColor(edit.light),
      dark: value ? { ...edit.dark, color: value } : withoutColor(edit.dark),
    });
  function setSwap(next: Swap | null) {
    const { [from!]: _old, ...others } = edit.swap ?? {};
    const changed = { ...edit, swap: next ? { ...others, [from!]: next } : others };
    // A color picked for the last icon would hide the new picture's own colors.
    setItem(target, next?.image ? { ...changed, light: withoutColor(edit.light), dark: withoutColor(edit.dark) } : changed);
  }

  const words = item.kind === "text" || item.kind === "input";
  const boxy = item.kind === "box" || item.kind === "gradient" || item.kind === "input";
  const align = String(look("style", "textAlign") ?? item.style.textAlign).replace("start", "left").replace("end", "right");

  return (
    <div className="field-stack">
      <div className="item-head">
        <h2 className="card-title">{NAMES[item.kind]}</h2>
        {item.hasOuter && (
          <button type="button" className="btn-secondary" onClick={onSelectOuter}>
            Select the box around it
          </button>
        )}
      </div>

      {(shared || (showTexts && item.texts.length > 0)) && (
        <Segmented<Where>
          label="Where to change it"
          value={where}
          onChange={onWhere}
          options={[
            { value: "here", label: "Only here" },
            { value: "everywhere", label: "Everywhere it's used" },
          ]}
        />
      )}
      {from && item.kind === "icon" && shared && where === "everywhere" && (
        <p className="meta-text">A new icon or picture replaces this icon all over the app. Size and color change every icon.</p>
      )}

      {from && <SwapPicker from={from} swap={swap} onChange={setSwap} />}

      {showTexts &&
        item.texts.map((original, i) => {
          const here = where === "here" ? getItem(item.key).text?.[original] : undefined;
          return (
            <div key={original}>
              <label className="field-label" htmlFor={`item-text-${i}`}>
                {item.texts.length > 1 ? `Wording ${i + 1}` : "Wording"}
              </label>
              <textarea
                id={`item-text-${i}`}
                className="text-input"
                rows={original.length > 45 ? 3 : 1}
                value={here ?? getText(original) ?? original}
                onChange={(e) => setText(item.key, original, e.target.value)}
              />
              {/\{\d+\}/.test(original) && <p className="meta-text">The app fills in {"{1}"}, {"{2}"} and so on. Keep them where that should appear.</p>}
            </div>
          );
        })}

      {(words || item.kind === "icon") && (
        <div className="number-grid">
          {number("fontSize", "Size", 8, 72)}
          {words && choice("fontWeight", "Weight", String(look("style", "fontWeight") ?? item.style.fontWeight), WEIGHTS)}
          {words && choice("textAlign", "Alignment", align, { left: "Left", center: "Center", right: "Right" })}
        </div>
      )}

      <div className="color-grid">
        {(words || (item.kind === "icon" && !isPicture) || (item.kind === "image" && from && !isPicture) || (isPicture && tinted)) && color("color", "Color")}
        {boxy && color("backgroundColor", "Background")}
        {boxy && color("borderColor", "Border color")}
      </div>

      {from && isPicture && (swap || !item.style.color) && (
        <label className="check-row">
          <input type="checkbox" checked={tinted} onChange={(e) => setOneColor(e.target.checked ? toHex(String(item.style.color || "#3b82f6")) : null)} />
          Show it in one color
        </label>
      )}

      {(boxy || item.kind === "image") && (
        <div className="number-grid">
          {from === "image" && number("width", "Width", 8, 600)}
          {from === "image" && number("height", "Height", 8, 600)}
          {number("borderRadius", "Rounded corners", 0, 200)}
          {number("borderWidth", "Border thickness", 0, 20)}
          {number("opacity", "Opacity", 0.1, 1, 0.05)}
        </div>
      )}

      <details className="edit-nested">
        <summary>Spacing</summary>
        <div className="field-stack">
          {boxy && (
            <fieldset className="field-group">
              <legend>Inside</legend>
              <div className="number-grid">{SIDES.map((side) => number(`padding${side}`, side, 0, 200))}</div>
            </fieldset>
          )}
          <fieldset className="field-group">
            <legend>Outside</legend>
            <div className="number-grid">{SIDES.map((side) => number(`margin${side}`, side, -100, 200))}</div>
          </fieldset>
        </div>
      </details>

      <div className="item-actions">
        {(item.canHide || hidden) && (
          <button type="button" className="btn-secondary" onClick={() => setItem(target, { ...edit, hidden: hidden ? (getItem(base).hidden && target !== base ? false : undefined) : true })}>
            {hidden ? "Show in the app" : "Hide in the app"}
          </button>
        )}
        {edited && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setItem(target, {});
              if (where === "everywhere") for (const original of item.texts) setText(item.key, original, original);
            }}
          >
            Reset this item
          </button>
        )}
      </div>
      {hidden && <p className="meta-text">Hidden. It shows faded here so you can bring it back. People using the app don't see it.</p>}
    </div>
  );
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

// Keeps what's being typed (like an empty box) until it's a usable number.
function NumberField({ id, label, value, min, max, step, onChange }: NumberFieldProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        className="text-input"
        min={min}
        max={max}
        step={step}
        value={typed ?? value}
        onChange={(e) => {
          const next = e.target.valueAsNumber;
          setTyped(e.target.value);
          if (next >= min && next <= max) onChange(next);
        }}
        onBlur={() => setTyped(null)}
      />
    </div>
  );
}
