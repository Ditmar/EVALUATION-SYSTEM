import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireLaboratoryAccess } from "@/lib/auth/require-admin";
import { parseLaboratory } from "@/lib/laboratory/parse-laboratory";
import { evaluateWithAi } from "@/lib/laboratory/evaluation/ai";
import { buildGithubAnswerText } from "@/lib/laboratory/evaluation/github-answer";
import type { AnswersMap } from "@/lib/laboratory/types";
import { buildIdeAnswerTextForAi } from "@/lib/code-runner/ai-context";
import { pickIdeConfig } from "@/lib/code-runner/ide-config";
import { summarizeRuns } from "@/lib/code-runner/run-service";
import { isIdeAnswerValue } from "@/lib/code-runner/types";

const BodySchema = z.object({ questionId: z.string().min(1) });

export async function POST(request: NextRequest, { params }: { params: { labId: string; submissionId: string } }) {
  const auth = await requireLaboratoryAccess(request, params.labId);
  if ("response" in auth) return auth.response;
  const { laboratory } = auth;

  const body = await request.json().catch(() => null);
  const parsedBody = BodySchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const submission = await prisma.laboratorySubmission.findFirst({
    where: { id: params.submissionId, laboratoryId: laboratory.id },
  });
  if (!submission) {
    return NextResponse.json({ error: "Entrega no encontrada." }, { status: 404 });
  }

  const parsed = parseLaboratory(submission.markdownSnapshot);
  if (!parsed.ok) {
    return NextResponse.json({ error: "No se pudo interpretar el laboratorio de esta entrega." }, { status: 500 });
  }

  const question = parsed.laboratory.questions.find((q) => q.id === parsedBody.data.questionId);
  if (!question) {
    return NextResponse.json({ error: "Pregunta no encontrada." }, { status: 404 });
  }
  if (question.evaluator !== "ai") {
    return NextResponse.json({ error: "Esta pregunta no está configurada para evaluación con IA." }, { status: 400 });
  }

  const rubric = parsed.laboratory.rubrics.find((r) => r.for === question.id)?.content ?? null;

  try {
    let studentAnswerText: string;
    if (question.type === "github-pr") {
      studentAnswerText = await buildGithubAnswerText(parsed.laboratory, question, submission.id);
    } else if (question.type === "ide") {
      const value = ((submission.answers as AnswersMap | null) ?? {})[question.id];
      const runs = await summarizeRuns({ submissionId: submission.id }, question.id);
      studentAnswerText = buildIdeAnswerTextForAi(pickIdeConfig(question), isIdeAnswerValue(value) ? value : undefined, runs);
    } else {
      const answers = (submission.answers as AnswersMap | null) ?? {};
      const value = answers[question.id];
      studentAnswerText = typeof value === "string" ? value : "";
    }

    const suggestion = await evaluateWithAi(question, question.context ?? `Pregunta "${question.id}"`, rubric, studentAnswerText);

    const aiEvaluation = await prisma.laboratoryAiEvaluation.create({
      data: {
        submissionId: submission.id,
        questionId: question.id,
        suggestedScore: suggestion.score,
        feedback: suggestion.feedback,
        evidence: suggestion.evidence ? JSON.parse(JSON.stringify(suggestion.evidence)) : undefined,
        aiLikelihood: suggestion.aiLikelihood,
        rawResponse: JSON.parse(JSON.stringify(suggestion.raw)),
        model: suggestion.model,
      },
    });

    return NextResponse.json({ aiEvaluation });
  } catch (error) {
    return NextResponse.json(
      { error: `No se pudo obtener la evaluación con IA: ${(error as Error).message}` },
      { status: 502 }
    );
  }
}
