import { getCompareDiff, parseRepositoryUrl } from "@/lib/github/github-service";
import { getLatestGithubAttempt } from "@/lib/laboratory/github-attempts";
import type { GitHubPullRequestQuestion, LaboratoryDefinition } from "@/lib/laboratory/types";
import { formatDiffForPrompt } from "./repository-context";

/**
 * Builds the "student answer" text for a `github-pr` question: a formatted
 * diff, not plain prose — see `repository-context.ts`. `anonymous` leaves out
 * the student's GitHub account, branch and Pull Request.
 */
export async function buildGithubAnswerText(
  laboratory: LaboratoryDefinition,
  question: GitHubPullRequestQuestion,
  submissionId: string,
  { anonymous = false }: { anonymous?: boolean } = {}
): Promise<string> {
  const attempt = await getLatestGithubAttempt(submissionId, question.id);
  if (!attempt) {
    throw new Error("No hay una entrega de GitHub para esta pregunta todavía.");
  }

  const repository = laboratory.repositories.find((r) => r.id === question.source);
  const baseRef = repository ? parseRepositoryUrl(repository.url) : null;
  if (!repository || !baseRef) {
    throw new Error("El repositorio base de esta pregunta ya no está disponible.");
  }

  const diff = await getCompareDiff(baseRef.owner, baseRef.repo, attempt.baseCommitSha, attempt.headRepositoryOwner, attempt.submittedCommitSha);

  return formatDiffForPrompt(
    diff,
    {
      baseOwner: baseRef.owner,
      baseRepo: baseRef.repo,
      baseBranch: repository.branch,
      headOwner: attempt.headRepositoryOwner,
      headRepo: attempt.headRepositoryName,
      headBranch: attempt.headBranch,
      pullRequestNumber: attempt.pullRequestNumber,
      commitsCount: attempt.commitsCount,
    },
    { anonymous }
  );
}
