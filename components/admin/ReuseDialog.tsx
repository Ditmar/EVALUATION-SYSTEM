"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { useTerms } from "@/components/admin/TermProvider";
import { compareTermsDesc } from "@/lib/terms";

interface Props {
  kind: "exam" | "laboratory";
  itemId: string;
  /** Gestión actual del examen/laboratorio (para sugerir otra como destino). */
  currentTermId: string;
  currentSubjectId: string | null;
}

/**
 * Botón + diálogo para copiar un examen o laboratorio a otra gestión abierta.
 * La copia nace sin publicar (examen) o como borrador (laboratorio).
 */
export function ReuseButton({ kind, itemId, currentTermId, currentSubjectId }: Props) {
  const router = useRouter();
  const { showToast } = useToast();
  const { terms, reload, selectTerm } = useTerms();
  const [open, setOpen] = useState(false);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [termId, setTermId] = useState("");
  const [subjectId, setSubjectId] = useState(currentSubjectId ?? "");
  const [examDate, setExamDate] = useState("");
  const [saving, setSaving] = useState(false);

  const openTerms = (terms ?? []).filter((t) => t.status === "OPEN").sort(compareTermsDesc);

  useEffect(() => {
    if (!open) return;
    setTermId((openTerms.find((t) => t.id !== currentTermId) ?? openTerms[0])?.id ?? "");
    setSubjectId(currentSubjectId ?? "");
    setExamDate("");
    fetch("/api/admin/subjects")
      .then((res) => res.json())
      .then((data) => setSubjects(data.subjects ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function handleReuse() {
    if (!termId) return;
    setSaving(true);
    try {
      const path = kind === "exam" ? `/api/admin/exams/${itemId}/clone` : `/api/admin/laboratories/${itemId}/clone`;
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          termId,
          ...(subjectId ? { subjectId } : {}),
          ...(kind === "exam" && examDate ? { examDate } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "No se pudo reutilizar.", "error");
        return;
      }
      await reload();
      selectTerm(termId);
      showToast(
        kind === "exam" ? "Examen copiado sin publicar. Revísalo y publícalo cuando corresponda." : "Laboratorio copiado como borrador.",
        "success"
      );
      setOpen(false);
      router.push(kind === "exam" ? `/admin/exams/${data.exam.id}` : `/admin/laboratories/${data.laboratory.id}`);
    } finally {
      setSaving(false);
    }
  }

  const noun = kind === "exam" ? "examen" : "laboratorio";

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Reutilizar
      </Button>
      <Modal
        open={open}
        title={`Reutilizar ${noun} en otra gestión`}
        onClose={() => !saving && setOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleReuse} disabled={saving || !termId}>
              {saving ? "Copiando..." : "Crear copia"}
            </Button>
          </>
        }
      >
        {openTerms.length === 0 ? (
          <p>No hay gestiones abiertas. Abre una en “Gestiones” para poder reutilizar este {noun}.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-slate-500">
              Se crea una copia con las mismas preguntas y configuración, sin {kind === "exam" ? "intentos" : "entregas"}. El
              original no cambia.
            </p>
            <div>
              <label className="label text-xs">Gestión destino</label>
              <Select value={termId} onChange={(e) => setTermId(e.target.value)}>
                {openTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                    {t.id === currentTermId ? " (la misma gestión)" : ""}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="label text-xs">Materia</label>
              <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                {!currentSubjectId && <option value="">Sin materia</option>}
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            {kind === "exam" && (
              <div>
                <label className="label text-xs">Nueva fecha del examen (opcional)</label>
                <Input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
