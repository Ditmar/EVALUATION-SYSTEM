"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PublishToggle } from "@/components/admin/PublishToggle";
import { PublicUrlBox } from "@/components/admin/PublicUrlBox";
import { CsvExportButton } from "@/components/admin/CsvExportButton";
import { ExamMonitoringSection } from "@/components/admin/ExamMonitoringSection";
import { ScreenCaptureToggle } from "@/components/admin/ScreenCaptureToggle";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { ReuseButton } from "@/components/admin/ReuseDialog";
import { TagEditor } from "@/components/admin/TagEditor";

interface ExamDetail {
  id: string;
  title: string;
  subject: string;
  career: string;
  academicTerm: string;
  examDate: string;
  durationMinutes: number;
  isPublished: boolean;
  publicToken: string;
  requireScreenCapture: boolean;
  screenCaptureIntervalMinutes: number;
  questions: { id: string }[];
  subjectId: string | null;
  term: { id: string; label: string; status: "OPEN" | "CLOSED" };
  clonedFrom: { id: string; title: string; termLabel: string } | null;
  tags: string[];
}

export default function ExamDetailPage({ params }: { params: { examId: string } }) {
  const [exam, setExam] = useState<ExamDetail | null>(null);

  useEffect(() => {
    fetch(`/api/admin/exams/${params.examId}`)
      .then((res) => res.json())
      .then((data) => setExam(data.exam));
  }, [params.examId]);

  if (!exam) {
    return (
      <div className="flex items-center gap-2 text-slate-500">
        <Spinner /> Cargando examen...
      </div>
    );
  }

  const publicUrl =
    typeof window !== "undefined" ? `${window.location.origin}/exam/${exam.publicToken}` : `/exam/${exam.publicToken}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{exam.title}</h1>
          <p className="text-sm text-slate-500">
            {exam.subject} · {exam.career} · {exam.durationMinutes} minutos · {exam.questions.length} preguntas
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge tone={exam.term.status === "OPEN" ? "blue" : "gray"}>
              Gestión {exam.term.label}
              {exam.term.status === "CLOSED" ? " (cerrada)" : ""}
            </Badge>
            {exam.clonedFrom && (
              <span>
                Reutilizado de{" "}
                <Link href={`/admin/exams/${exam.clonedFrom.id}`} className="text-brand-600 hover:underline">
                  {exam.clonedFrom.title} ({exam.clonedFrom.termLabel})
                </Link>
              </span>
            )}
          </div>
          <div className="mt-2">
            <TagEditor endpoint={`/api/admin/exams/${exam.id}`} initialTags={exam.tags} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ReuseButton kind="exam" itemId={exam.id} currentTermId={exam.term.id} currentSubjectId={exam.subjectId} />
          <CsvExportButton examId={exam.id} />
          <PublishToggle examId={exam.id} initialPublished={exam.isPublished} />
        </div>
      </div>

      <Card>
        <h3 className="mb-2 font-medium text-slate-900">URL pública para estudiantes</h3>
        <PublicUrlBox url={publicUrl} />
        {exam.term.status === "CLOSED" ? (
          <p className="mt-2 text-xs text-amber-600">
            La gestión {exam.term.label} está cerrada; los estudiantes ya no pueden acceder a este examen.
          </p>
        ) : (
          !exam.isPublished && (
            <p className="mt-2 text-xs text-amber-600">
              El examen aún no está publicado; los estudiantes no podrán acceder hasta que lo publiques.
            </p>
          )
        )}
      </Card>

      <Card>
        <h3 className="mb-3 font-medium text-slate-900">Supervisión</h3>
        <ScreenCaptureToggle
          examId={exam.id}
          initialValue={{
            requireScreenCapture: exam.requireScreenCapture,
            screenCaptureIntervalMinutes: exam.screenCaptureIntervalMinutes,
          }}
        />
      </Card>

      <ExamMonitoringSection examId={exam.id} />
    </div>
  );
}
