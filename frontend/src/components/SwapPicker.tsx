import { useEffect, useRef, useState } from "react";
import { api, ApiError, type AppImage, type Swap } from "../api/client";
import featherFont from "../assets/Feather.ttf";
import glyphs from "../assets/Feather.json";
import { prepareImage } from "../utils/prepareImage";

interface Props {
  from: string; // the original icon's name, or "image"
  swap: Swap | undefined;
  onChange: (swap: Swap | null) => void;
}

const codes = glyphs as Record<string, number>;

// The same icon font the app uses, loaded the first time it's needed.
let fontReady: Promise<unknown> | null = null;
const loadFont = () => (fontReady ??= new FontFace("Feather", `url(${featherFont})`).load().then((font) => document.fonts.add(font)));

const Glyph = ({ name }: { name: string }) => (
  <span className="feather" aria-hidden="true">
    {String.fromCharCode(codes[name])}
  </span>
);

// Picks what to show instead of an icon or picture: another icon, or an upload.
export function SwapPicker({ from, swap, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [uploads, setUploads] = useState<AppImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    mounted.current = true;
    loadFont().catch(() => {});
    api
      .getImages()
      .then((list) => mounted.current && setUploads(list))
      .catch(() => {}); // uploading still works, and says what's wrong if not
    return () => {
      mounted.current = false;
    };
  }, []);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const image = await api.addImage(await prepareImage(file));
      // If something else was selected meanwhile, it's still in the uploads.
      if (!mounted.current) return;
      setUploads((prev) => [image, ...prev.filter((other) => other.id !== image.id)]);
      latest.current({ image: image.id });
    } catch (err) {
      if (mounted.current) setError(err instanceof ApiError || err instanceof Error ? err.message : "The picture wasn't uploaded");
    }
    if (mounted.current) setUploading(false);
  }

  const current = swap?.icon ?? (swap?.image ? null : from);
  const words = query.trim().toLowerCase().split(/\s+/);
  const found = Object.keys(codes).filter((name) => words.every((word) => name.includes(word)));

  return (
    <div className="field-stack">
      <div className="item-actions">
        <button type="button" className="btn-secondary" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? "Uploading…" : "Upload a picture"}
        </button>
        {swap && (
          <button type="button" className="btn-secondary" onClick={() => onChange(null)}>
            Use the original
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          aria-label="Picture to upload"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be chosen again
            if (file) upload(file);
          }}
        />
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}

      {uploads.length > 0 && (
        <div>
          <h3 className="field-label">Your uploads</h3>
          <div className="pick-grid pick-images">
            {uploads.map(({ id }, i) => (
              <button key={id} type="button" className="pick" aria-label={`Upload ${i + 1}`} aria-pressed={swap?.image === id} onClick={() => onChange({ image: id })}>
                <img src={api.imageUrl(id)} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="edit-nested" open={from !== "image"}>
        <summary>Choose an icon</summary>
        <div className="field-stack">
          <input className="text-input" type="search" aria-label="Search icons" placeholder="Search icons" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="pick-grid pick-icons">
            {found.map((name) => (
              <button
                key={name}
                type="button"
                className="pick"
                title={name}
                aria-label={name}
                aria-pressed={name === current}
                onClick={() => onChange(name === from ? null : { icon: name })}
              >
                <Glyph name={name} />
              </button>
            ))}
          </div>
          {found.length === 0 && <p className="edit-hint">No icon matches.</p>}
        </div>
      </details>
    </div>
  );
}
