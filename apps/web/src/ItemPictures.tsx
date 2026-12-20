import { useEffect, useRef, useState } from "react";
import type { HistoryEntry } from "./history.ts";
import { t } from "./i18n.ts";
import { loadPicture } from "./pictures.ts";

// The pictures of a reading in its result (backlog 8.12 b): the picture it was read in, when kept (8.12 a), and the
// pictures of the item a person adds by hand (its label, its pack, where it was found), kept on this device with the
// reading and deleted with it. Added only while Keep the pictures is on; those kept before stay shown.

interface Props {
  /** The history's entry of the reading shown; its id above 0 when the browser keeps it. */
  entry: HistoryEntry;
  /** Keep the pictures is on, so pictures can be added. */
  keep: boolean;
  onAdd: (file: File) => void;
  onDelete: (added: number) => void;
}

export function ItemPictures({ entry, keep, onAdd, onDelete }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const added = entry.added ?? [];
  const any = entry.picture || added.length > 0;
  if (!any && (!keep || entry.id <= 0)) return null;
  return (
    <section className="item-pictures" aria-labelledby="item-pictures-title">
      <h3 id="item-pictures-title">{t("Pictures of the item")}</h3>
      <div className="item-pictures-list">
        {entry.picture && (
          <figure>
            <Kept id={entry.id} alt={t("The picture it was read in")} />
            <figcaption>{t("The picture it was read in")}</figcaption>
          </figure>
        )}
        {added.map((n) => (
          <figure key={n}>
            <Kept id={entry.id} added={n} alt={t("Picture {n} of the item", { n: String(n) })} />
            <figcaption>
              <button type="button" className="link" onClick={() => onDelete(n)} aria-label={t("Delete picture {n}", { n: String(n) })}>
                {t("Delete")}
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
      {keep && entry.id > 0 && (
        <div className="check-row">
          <button type="button" className="btn" onClick={() => input.current?.click()}>{t("Add a picture of the item")}</button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label={t("Add a picture of the item")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAdd(file);
              e.target.value = "";
            }}
          />
          <span className="hint">{t("Its label, its pack, where it was found: kept reduced on this device with the reading.")}</span>
        </div>
      )}
    </section>
  );
}

/** A picture kept, read from the device when shown; it opens at its kept size in a new tab. */
function Kept({ id, added, alt }: { id: number; added?: number; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    void loadPicture(id, added).then((blob) => {
      if (gone || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, added]);
  if (!url) return <span className="item-picture" aria-hidden="true" />;
  return (
    <a href={url} target="_blank" rel="noopener">
      <img className="item-picture" src={url} alt={alt} />
    </a>
  );
}
