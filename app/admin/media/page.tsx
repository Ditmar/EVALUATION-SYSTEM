import { MediaLibrary } from "@/components/media/MediaLibrary";

export default function AdminMediaPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Imágenes</h1>
        <p className="mt-1 text-sm text-slate-500">
          Tu biblioteca en el CDN. Úsalas en diapositivas como <code className="rounded bg-slate-100 px-1">![texto](asset:id)</code>; al
          reemplazar o editar una imagen, todas las presentaciones que la usan se actualizan.
        </p>
      </div>
      <MediaLibrary mode="manage" />
    </div>
  );
}
