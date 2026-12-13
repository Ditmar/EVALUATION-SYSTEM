import type { Prisma } from "@prisma/client";
import { finalizeOverdueAttempts } from "@/lib/attempt-finalize";
import { buildIdeAnswerTextForAi } from "@/lib/code-runner/ai-context";
import { asIdeConfig, pickIdeConfig } from "@/lib/code-runner/ide-config";
import { summarizeRuns } from "@/lib/code-runner/run-service";
import { isIdeAnswerValue } from "@/lib/code-runner/types";
import { ContentError } from "@/lib/content/errors";
import { prisma } from "@/lib/db";
import { evaluate } from "@/lib/laboratory/evaluation/engine";
import { buildGithubAnswerText } from "@/lib/laboratory/evaluation/github-answer";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import type { AnswerValue, AnswersMap, GradingMap, LaboratoryDefinition, QuestionDefinition } from "@/lib/laboratory/types";
import { appUrl } from "./config";
import { redactIdentity, type StudentIdentity } from "./redact";
import type { McpPrincipal } from "./tokens";

// Revisión de entregas (permiso `submissions:review`). Dos reglas:
// - La IA nunca recibe nombre, CI ni correo: cada entrega es "Estudiante N".
// - Solo propone. `suggestGrades` escribe en las mismas tablas que el botón
//   "Evaluar con IA" del panel; la nota la guarda el docente.

export type ReviewType = "exam" | "laboratory";

interface ReviewQuestion {
  id: string;
  type: string;
  points: number;
  statement: string;
  /** La nota la decide una persona: solo estas admiten sugerencia. */
  needs_review: boolean;
  [detail: string]: unknown;
}

interface ReviewAnswer {
  question_id: string;
  /** null = sin responder. */
  answer: string | null;
  current_score: number | null;
  note?: string;
}

interface ReviewSubmission {
  id: string;
  label: string;
  status: string;
  /** Las preguntas según la versión que respondió este estudiante. */
  questions: ReviewQuestion[];
  pending: string[];
  totalScore: number | null;
  identity: StudentIdentity;
  loadAnswers: (only: (questionId: string) => boolean) => Promise<ReviewAnswer[]>;
  /** Guarda una sugerencia; reemplaza la anterior de esta misma conexión. */
  saveSuggestion: (tx: Prisma.TransactionClient, suggestion: { questionId: string; score: number; feedback: string }, by: SuggestionAuthor) => Promise<void>;
  canSuggest: (questionId: string) => boolean;
}

interface SuggestionAuthor {
  model: string;
  connectionId: string;
}

const submissionUrl = (type: ReviewType, parentId: string, submissionId: string) =>
  type === "exam"
    ? `${appUrl()}/admin/exams/${parentId}/attempts/${submissionId}`
    : `${appUrl()}/admin/laboratories/${parentId}/submissions/${submissionId}`;

// --- Exámenes -----------------------------------------------------------------

async function loadExam(userId: string, examId: string): Promise<{ inProgress: number; submissions: ReviewSubmission[] }> {
  const exam = await prisma.exam.findFirst({
    where: { id: examId, createdById: userId },
    include: { questions: { orderBy: { order: "asc" } } },
  });
  if (!exam) throw new ContentError("Examen no encontrado.", 404);
  if (!exam.allowAiCodeEvaluation) throw new ContentError("Este examen tiene deshabilitada la evaluación con IA.", 403);

  await finalizeOverdueAttempts(exam.id);
  const attempts = await prisma.examAttempt.findMany({
    where: { examId: exam.id },
    include: { answers: true },
    // Orden de llegada: "Estudiante 3" es siempre el mismo.
    orderBy: [{ startedAt: "asc" }, { id: "asc" }],
  });

  const questions: ReviewQuestion[] = exam.questions.map((q) => ({
    id: q.externalId,
    type: q.type.toLowerCase(),
    points: q.points,
    statement: q.statement,
    needs_review: q.type === "CODE" || q.type === "CODE_IDE",
    ...(q.options ? { options: q.options, correct: q.correctAnswer ?? q.correctAnswers } : {}),
    ...(q.language ? { language: q.language } : {}),
    ...(q.expectedSolution ? { expected_solution: q.expectedSolution } : {}),
    ...(q.rubric ? { rubric: q.rubric } : {}),
  }));

  const submissions = attempts.map((attempt, index): ReviewSubmission => {
    const answerOf = (externalId: string) => {
      const question = exam.questions.find((q) => q.externalId === externalId)!;
      return { question, answer: attempt.answers.find((a) => a.questionId === question.id) };
    };
    return {
      id: attempt.id,
      label: `Estudiante ${index + 1}`,
      status: attempt.status,
      questions,
      pending: questions
        .filter(({ id, needs_review }) => {
          const { answer } = answerOf(id);
          return needs_review && answer && answer.manualScore === null;
        })
        .map((q) => q.id),
      totalScore: attempt.totalScore,
      identity: attempt,
      loadAnswers: (only) =>
        Promise.all(
          questions
            .filter((q) => only(q.id))
            .map(async ({ id }) => {
              const { question, answer } = answerOf(id);
              let text: string | null = null;
              if (question.type === "SINGLE_CHOICE") text = answer?.selectedOption ?? null;
              else if (question.type === "MULTIPLE_CHOICE") text = answer?.selectedOptions ? JSON.stringify(answer.selectedOptions) : null;
              else if (answer) {
                const config = question.type === "CODE_IDE" ? asIdeConfig(question.ideConfig) : null;
                text = config
                  ? buildIdeAnswerTextForAi(
                      config,
                      isIdeAnswerValue(answer.codeFiles) ? answer.codeFiles : undefined,
                      await summarizeRuns({ attemptId: attempt.id }, question.id)
                    )
                  : answer.codeAnswer;
              }
              return { question_id: id, answer: text?.trim() ? text : null, current_score: answer?.manualScore ?? answer?.autoScore ?? null };
            })
        ),
      // Sin fila de respuesta no hay a qué asociar la sugerencia: quedó en blanco.
      canSuggest: (id) => Boolean(answerOf(id).answer),
      saveSuggestion: async (tx, { questionId, score, feedback }, by) => {
        const answerId = answerOf(questionId).answer!.id;
        await tx.aiEvaluation.deleteMany({ where: { answerId, rawResponse: { path: ["connectionId"], equals: by.connectionId } } });
        await tx.aiEvaluation.create({
          data: { answerId, suggestedScore: score, feedback, model: by.model, rawResponse: { source: "mcp", connectionId: by.connectionId } },
        });
      },
    };
  });

  return split(submissions);
}

// --- Laboratorios ---------------------------------------------------------------

async function loadLaboratory(userId: string, labId: string): Promise<{ inProgress: number; submissions: ReviewSubmission[] }> {
  const laboratory = await prisma.laboratory.findFirst({ where: { id: labId, createdById: userId }, select: { id: true } });
  if (!laboratory) throw new ContentError("Laboratorio no encontrado.", 404);

  const rows = await prisma.laboratorySubmission.findMany({
    where: { laboratoryId: laboratory.id },
    include: { student: { select: { nombres: true, apellidos: true, ci: true, correo: true } } },
    orderBy: [{ startedAt: "asc" }, { id: "asc" }],
  });

  const submissions = rows.map((row, index): ReviewSubmission => {
    const label = `Estudiante ${index + 1}`;
    // Siempre la versión que respondió el estudiante, no la actual.
    const parsed = parseLaboratory(row.markdownSnapshot);
    if (!parsed.ok) throw new ContentError(`No se pudo interpretar el laboratorio de la entrega de ${label}.`, 500);
    const definition = parsed.laboratory;
    const answers = (row.answers as AnswersMap | null) ?? {};
    const grading = (row.grading as GradingMap | null) ?? {};
    const questions = definition.questions.map((q) => laboratoryQuestion(definition, q));

    return {
      id: row.id,
      label,
      status: row.status,
      questions,
      pending: questions.filter((q) => q.needs_review && grading[q.id]?.status === "pending_review").map((q) => q.id),
      totalScore: row.totalScore,
      identity: row.student,
      loadAnswers: (only) =>
        Promise.all(
          definition.questions
            .filter((q) => only(q.id))
            .map(async (q) => ({
              question_id: q.id,
              ...(await laboratoryAnswer(definition, q, answers[q.id], row.id)),
              current_score: grading[q.id]?.finalScore ?? null,
            }))
        ),
      canSuggest: () => true,
      saveSuggestion: async (tx, { questionId, score, feedback }, by) => {
        const target = { submissionId: row.id, questionId };
        await tx.laboratoryAiEvaluation.deleteMany({
          where: { ...target, rawResponse: { path: ["connectionId"], equals: by.connectionId } },
        });
        await tx.laboratoryAiEvaluation.create({
          data: { ...target, suggestedScore: score, feedback, model: by.model, rawResponse: { source: "mcp", connectionId: by.connectionId } },
        });
      },
    };
  });

  return split(submissions);
}

function laboratoryQuestion(definition: LaboratoryDefinition, q: QuestionDefinition): ReviewQuestion {
  const rubric = definition.rubrics.find((r) => r.for === q.id)?.content;
  return {
    id: q.id,
    type: q.type,
    points: q.points,
    statement: q.context ?? "",
    // "automatic" sin una regla aplicable (p. ej. textarea) también queda para el docente.
    needs_review: evaluate(q, undefined).status === "pending_review",
    ...("options" in q ? { options: q.options } : {}),
    ...("correct" in q && q.correct !== undefined ? { correct: q.correct } : {}),
    ...("expected" in q && q.expected !== undefined ? { correct: q.expected, tolerance: q.tolerance ?? 0 } : {}),
    ...("language" in q ? { language: q.language } : {}),
    ...(rubric ? { rubric } : {}),
  };
}

async function laboratoryAnswer(
  definition: LaboratoryDefinition,
  q: QuestionDefinition,
  value: AnswerValue | undefined,
  submissionId: string
): Promise<{ answer: string | null; note?: string }> {
  if (q.type === "image") {
    return { answer: null, note: value ? "El estudiante subió una imagen: el docente debe revisarla en el panel." : "Sin imagen." };
  }
  if (q.type === "github-pr") {
    try {
      return { answer: await buildGithubAnswerText(definition, q, submissionId, { anonymous: true }) };
    } catch (error) {
      // El mensaje de GitHub incluye la cuenta del estudiante: se queda en el log.
      console.error("[mcp] github-pr", error);
      return { answer: null, note: "Sin Pull Request, o no se pudo leer: el docente debe revisarlo en el panel." };
    }
  }
  if (q.type === "ide") {
    const runs = await summarizeRuns({ submissionId }, q.id);
    return { answer: buildIdeAnswerTextForAi(pickIdeConfig(q), isIdeAnswerValue(value) ? value : undefined, runs) || null };
  }
  if (value === undefined || value === "") return { answer: null };
  return { answer: typeof value === "string" ? value : JSON.stringify(value) };
}

// --- Herramientas -----------------------------------------------------------------

/** Aparta lo que todavía se está respondiendo: no se revisa hasta que se entregue. */
function split(all: ReviewSubmission[]) {
  const submissions = all.filter((s) => s.status !== "IN_PROGRESS");
  return { inProgress: all.length - submissions.length, submissions };
}

const load = (type: ReviewType, userId: string, id: string) => (type === "exam" ? loadExam(userId, id) : loadLaboratory(userId, id));

export async function listSubmissions({ userId }: McpPrincipal, type: ReviewType, id: string) {
  const { inProgress, submissions } = await load(type, userId, id);
  return {
    in_progress: inProgress,
    submissions: submissions.map((s) => ({
      submission_id: s.id,
      label: s.label,
      status: s.status,
      pending_questions: s.pending,
      total_score: s.totalScore,
      url: submissionUrl(type, id, s.id),
    })),
  };
}

const MAX_ANSWER_CHARS = 20_000;
/** Tope de una respuesta completa: los clientes cortan las más largas. */
const MAX_RESPONSE_CHARS = 60_000;

export async function getSubmissions(
  { userId }: McpPrincipal,
  type: ReviewType,
  id: string,
  filter: { submission_ids: string[]; question_ids?: string[] }
) {
  const { submissions } = await load(type, userId, id);
  const selected = [...new Set(filter.submission_ids)].map((submissionId) => {
    const found = submissions.find((s) => s.id === submissionId);
    if (!found) throw new ContentError(`La entrega "${submissionId}" no existe o todavía no fue enviada.`, 404);
    return found;
  });
  const only = (questionId: string) => !filter.question_ids || filter.question_ids.includes(questionId);

  // Casi siempre todos respondieron la misma versión: las preguntas se envían una sola vez.
  const versions: Array<{ key: string; questions: ReviewQuestion[] }> = [];
  const included: unknown[] = [];
  const notIncluded: string[] = [];
  let size = 0;

  for (const submission of selected) {
    if (size > MAX_RESPONSE_CHARS) {
      notIncluded.push(submission.id);
      continue;
    }
    const answers = (await submission.loadAnswers(only)).map((a) => {
      const text = a.answer === null ? null : redactIdentity(a.answer, submission.identity);
      const truncated = text !== null && text.length > MAX_ANSWER_CHARS;
      return { ...a, answer: truncated ? text.slice(0, MAX_ANSWER_CHARS) : text, ...(truncated ? { note: "Respuesta cortada por su tamaño." } : {}) };
    });
    const length = JSON.stringify(answers).length;
    if (included.length > 0 && size + length > MAX_RESPONSE_CHARS) {
      notIncluded.push(submission.id);
      continue;
    }
    size += length;

    const questions = submission.questions.filter((q) => only(q.id));
    const key = JSON.stringify(questions);
    let version = versions.findIndex((v) => v.key === key);
    if (version === -1) version = versions.push({ key, questions }) - 1;

    included.push({
      submission_id: submission.id,
      label: submission.label,
      status: submission.status,
      questions_version: version + 1,
      answers,
      url: submissionUrl(type, id, submission.id),
    });
  }

  return {
    questions_by_version: versions.map((v, index) => ({ version: index + 1, questions: v.questions })),
    submissions: included,
    ...(notIncluded.length > 0 ? { not_included: notIncluded, note: "La respuesta llegó a su tope: pide las de not_included en otra llamada." } : {}),
  };
}

export async function suggestGrades(
  { userId, connectionId }: McpPrincipal,
  type: ReviewType,
  id: string,
  suggestions: Array<{ submission_id: string; question_id: string; score: number; feedback: string }>
) {
  const { submissions } = await load(type, userId, id);

  // Se comprueba todo antes de guardar: o entran todas, o ninguna.
  const problems: string[] = [];
  const seen = new Set<string>();
  const valid = suggestions.flatMap((s, index) => {
    const reject = (reason: string) => {
      problems.push(`Sugerencia ${index + 1}: ${reason}`);
      return [];
    };
    const submission = submissions.find((x) => x.id === s.submission_id);
    if (!submission) return reject("la entrega no existe o todavía no fue enviada.");
    const question = submission.questions.find((q) => q.id === s.question_id);
    if (!question) return reject(`la pregunta "${s.question_id}" no existe en esa entrega.`);
    if (!question.needs_review) return reject(`la pregunta "${s.question_id}" se califica automáticamente.`);
    if (s.score > question.points) return reject(`el puntaje ${s.score} supera el máximo de ${question.points}.`);
    if (!submission.canSuggest(s.question_id)) return reject(`"${s.question_id}" quedó sin responder: el docente pone la nota en el panel.`);
    const key = `${s.submission_id}\n${s.question_id}`;
    if (seen.has(key)) return reject("está repetida.");
    seen.add(key);
    return [{ submission, suggestion: { questionId: s.question_id, score: s.score, feedback: s.feedback } }];
  });
  if (problems.length > 0) throw new ContentError("No se guardó ninguna sugerencia.", 400, problems);

  const connection = await prisma.mcpConnection.findUniqueOrThrow({ where: { id: connectionId }, select: { name: true } });
  const author: SuggestionAuthor = { model: connection.name, connectionId };
  await prisma.$transaction(
    async (tx) => {
      for (const { submission, suggestion } of valid) await submission.saveSuggestion(tx, suggestion, author);
    },
    { timeout: 30_000 }
  );

  const reviewed = [...new Set(valid.map((v) => v.submission))];
  return {
    saved: valid.length,
    note: "Son sugerencias: ninguna nota cambió. El docente las acepta o corrige en la url de cada entrega.",
    submissions: reviewed.map((s) => ({ label: s.label, url: submissionUrl(type, id, s.id) })),
  };
}
