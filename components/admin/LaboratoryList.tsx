"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { termQuery, useTerms } from "@/components/admin/TermProvider";
import { TermNotice } from "@/components/admin/TermNotice";
import { FilterBar, useListFilter } from "@/components/admin/ListFilter";
import { TagBadge } from "@/components/admin/TagBadge";
import { tagKey } from "@/lib/tags";

interface LaboratorySummary {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  totalPoints: number;
  durationMinutes: number | null;
  subject: { id: string; name: string };
  questionCount: number;
  automaticCount: number;
  manualCount: number;
  aiCount: number;
  submissionCount: number;
  clonedFromId: string | null;
  tags: string[];
}

const STATUS_LABEL: Record<LaboratorySummary["status"], string> = {
  DRAFT: "Borrador",
  PUBLISHED: "Publicado",
  ARCHIVED: "Archivado",
};

const STATUS_TONE: Record<LaboratorySummary["status"], "gray" | "green" | "yellow"> = {
  DRAFT: "gray",
  PUBLISHED: "green",
  ARCHIVED: "yellow",
};

export function LaboratoryList() {
  const { terms, selectedTerm } = useTerms();
  const [laboratories, setLaboratories] = useState<LaboratorySummary[] | null>(null);
  const subjectFilter = useListFilter(
    "admin.labs.subject",
    laboratories,
    (lab) => [lab.subject].flatMap((s) => (s ? [{ key: s.id, name: s.name }] : [])),
    "Sin materia"
  );
  // Encadenado: las etiquetas (y sus conteos) son las de la materia elegida.
  const tagFilter = useListFilter(
    "admin.labs.tag",
    subjectFilter.filtered,
    (lab) => lab.tags.map((t) => ({ key: tagKey(t), name: t })),
    "Sin etiqueta"
  );

  useEffect(() => {
    if (terms === null) return;
    setLaboratories(null);
    fetch(`/api/admin/laboratories${termQuery(selectedTerm)}`)
      .then((res) => res.json())
      .then((data) => setLaboratories(data.laboratories ?? []));
  }, [terms, selectedTerm]);

  if (laboratories === null) {
    return (
      <div className="flex items-center gap-2 text-slate-500">
        <Spinner /> Cargando laboratorios...
      </div>
    );
  }

  if (laboratories.length === 0) {
    return (
      <>
        <TermNotice />
        <Card className="text-center text-slate-500">
          {selectedTerm
            ? `No hay laboratorios en la gestión ${selectedTerm.label}.`
            : "Aún no hay laboratorios."}
        </Card>
      </>
    );
  }

  return (
    <>
    <TermNotice />
    <FilterBar label="Materia" filter={subjectFilter} />
    <FilterBar
      label="Etiqueta"
      filter={tagFilter}
      minOptions={1}
      renderName={(o) => (o.isNone ? <em>{o.name}</em> : `#${o.name}`)}
    />
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tagFilter.filtered.map((lab) => (
        <Link key={lab.id} href={`/admin/laboratories/${lab.id}`} className="block h-full">
          <Card className="card-interactive flex h-full flex-col">
            <div className="mb-3 flex items-start justify-between gap-2">
              <h3 className="font-medium leading-snug text-slate-900">{lab.title}</h3>
              <Badge tone={STATUS_TONE[lab.status]} className="shrink-0">
                {STATUS_LABEL[lab.status]}
              </Badge>
            </div>
            <p className="text-sm text-slate-500">
              {lab.subject.name} · {lab.totalPoints} puntos
              {lab.durationMinutes ? ` · ${lab.durationMinutes} minutos` : ""}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              {lab.questionCount} preguntas ({lab.automaticCount} automáticas · {lab.manualCount} manuales · {lab.aiCount} IA)
            </p>
            <div className="mt-4 flex flex-1 flex-wrap items-end gap-2">
              <Badge tone="gray">{lab.submissionCount} entregas</Badge>
              {lab.clonedFromId && <Badge tone="gray">Reutilizado</Badge>}
              {lab.tags.map((t) => (
                <TagBadge key={t} tag={t} />
              ))}
            </div>
          </Card>
        </Link>
      ))}
    </div>
    </>
  );
}
