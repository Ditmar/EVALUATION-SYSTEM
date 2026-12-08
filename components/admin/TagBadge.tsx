import { tagKey } from "@/lib/tags";

// Aquí y no en lib/: Tailwind solo escanea app/ y components/ para generar clases.
const TAG_COLORS = [
  "bg-violet-100 text-violet-700",
  "bg-sky-100 text-sky-700",
  "bg-teal-100 text-teal-700",
  "bg-rose-100 text-rose-700",
  "bg-orange-100 text-orange-700",
  "bg-lime-100 text-lime-800",
  "bg-fuchsia-100 text-fuchsia-700",
  "bg-cyan-100 text-cyan-800",
];

/** Color estable por etiqueta, para reconocerla a simple vista en todas las listas. */
export function tagColorClass(tag: string): string {
  let hash = 0;
  for (const ch of tagKey(tag)) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length];
}

export function TagBadge({ tag, children }: { tag: string; children?: React.ReactNode }) {
  return (
    <span className={`badge inline-flex items-center gap-1 ${tagColorClass(tag)}`}>
      #{tag}
      {children}
    </span>
  );
}
