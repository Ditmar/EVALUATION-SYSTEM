"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { LaboratoryStatusControl } from "@/components/admin/LaboratoryStatusControl";
import { LaboratorySubmissionsTable } from "@/components/admin/LaboratorySubmissionsTable";
import { ReuseButton } from "@/components/admin/ReuseDialog";
import { TagEditor } from "@/components/admin/TagEditor";

const STATUS_LABEL = { DRAFT: "Borrador", PUBLISHED: "Publicado", ARCHIVED: "Archivado" } as const;
const STATUS_TONE = { DRAFT: "gray", PUBLISHED: "green", ARCHIVED: "yellow" } as const;

interface LaboratoryDetail {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  version: number;
  totalPoints: number;
  durationMinutes: number | null;
  subject: { id: string; name: string };
  term: { id: string; label: string; status: "OPEN" | "CLOSED" };
  clonedFrom: { id: string; title: string; termLabel: string } | null;
  tags: string[];
}

export default function LaboratoryDetailPage({ params }: { params: { labId: string } }) {
  const [laboratory, setLaboratory] = useState<LaboratoryDetail | null>(null);
  const [role, setRole] = useState<"TEACHER" | "ASSISTANT" | null>(null);

  useEffect(() => {
    fetch(`/api/admin/laboratories/${params.labId}`)
      .then((res) => res.json())
      .then((data) => setLaboratory(data.laboratory));
    fetch("/api/admin/auth/me")
      .then((res) => res.json())
      .then((data) => setRole(data.role ?? null))
      .catch(() => setRole(null));
  }, [params.labId]);

  if (!laboratory) {
    return (
      <div className="flex items-center gap-2 text-slate-500">
        <Spinner /> Cargando laboratorio...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{laboratory.title}</h1>
          <p className="text-sm text-slate-500">
            {laboratory.subject.name} · {laboratory.totalPoints} puntos
            {laboratory.durationMinutes ? ` · ${laboratory.durationMinutes} minutos` : ""} · versión {laboratory.version}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge tone={laboratory.term.status === "OPEN" ? "blue" : "gray"}>
              Gestión {laboratory.term.label}
              {laboratory.term.status === "CLOSED" ? " (cerrada)" : ""}
            </Badge>
            {laboratory.clonedFrom && role === "TEACHER" && (
              <span>
                Reutilizado de{" "}
                <Link href={`/admin/laboratories/${laboratory.clonedFrom.id}`} className="text-brand-600 hover:underline">
                  {laboratory.clonedFrom.title} ({laboratory.clonedFrom.termLabel})
                </Link>
              </span>
            )}
          </div>
          {role !== null && (
            <div className="mt-2">
              <TagEditor
                endpoint={`/api/admin/laboratories/${laboratory.id}`}
                initialTags={laboratory.tags}
                editable={role === "TEACHER"}
              />
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          {role === "TEACHER" ? (
            <>
              <ReuseButton
                kind="laboratory"
                itemId={laboratory.id}
                currentTermId={laboratory.term.id}
                currentSubjectId={laboratory.subject.id}
              />
              <Link href={`/admin/laboratories/${laboratory.id}/edit`}>
                <Button variant="secondary">Editar</Button>
              </Link>
              <LaboratoryStatusControl laboratoryId={laboratory.id} initialStatus={laboratory.status} />
            </>
          ) : (
            <Badge tone={STATUS_TONE[laboratory.status]}>{STATUS_LABEL[laboratory.status]}</Badge>
          )}
        </div>
      </div>

      {laboratory.term.status === "CLOSED" ? (
        <Card className="text-sm text-amber-700">
          La gestión {laboratory.term.label} está cerrada; los estudiantes ya no pueden ver ni responder este laboratorio. Puedes
          seguir revisando y calificando sus entregas.
        </Card>
      ) : laboratory.status !== "PUBLISHED" && (
        <Card className="text-sm text-amber-700">
          Este laboratorio aún no está publicado; los estudiantes matriculados en {laboratory.subject.name} no podrán verlo hasta que
          lo publiques.
        </Card>
      )}

      <div>
        <h2 className="mb-3 font-medium text-slate-900">Entregas de estudiantes</h2>
        <LaboratorySubmissionsTable laboratoryId={laboratory.id} />
      </div>
    </div>
  );
}
