/* Temporary end-to-end check of live sessions (deleted after the run). */
import { io, type Socket } from "socket.io-client";
import { prisma } from "@/lib/db";
import { signAdminSession } from "@/lib/auth/admin-session";
import { issueStudentSession } from "@/lib/auth/student-session";
import { generateJoinCode, buildLiveReport } from "@/lib/live/sessions";
import type { AudienceSnapshot, HostSnapshot } from "@/lib/live/protocol";

const BASE = "http://127.0.0.1:3123";
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra !== undefined ? `  → ${JSON.stringify(extra).slice(0, 400)}` : ""}`);
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DECK = `---
title: Clase en vivo E2E
---

# Bienvenida

---

# ¿Cuánto es 2+2?

{{quiz id="suma" time="20"}}
- [ ] 3
- [x] 4
- [ ] 5
{{/quiz}}

---

# Lenguaje favorito

{{poll id="lang"}}
- Python
- Java
{{/poll}}

---

# Una palabra

{{open id="idea" time="5"}}
{{/open}}

---

# Reto

{{challenge id="sum" language="python" points="100"}}
Suma dos enteros.

\`\`\`python
a, b = map(int, input().split())
\`\`\`

{{test input="2 3" output="5"}}
{{test input="10 -4" output="6" hidden}}
{{/challenge}}

---

# Ranking

{{leaderboard}}
`;

function connect(auth: object, cookie?: string): Socket {
  return io(`${BASE}/live`, { path: "/socket.io", auth, transports: ["websocket"], extraHeaders: cookie ? { cookie } : {}, reconnection: false, forceNew: true });
}

function connectError(socket: Socket): Promise<string | null> {
  return new Promise((resolve) => {
    socket.on("connect", () => resolve(null));
    socket.on("connect_error", (e) => resolve(e.message));
  });
}

function req<T>(socket: Socket, event: string, payload: unknown): Promise<{ ok: boolean; data?: T; error?: string }> {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

function nextState<T>(socket: Socket, event: string, predicate: (s: T) => boolean, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      socket.off(event, on);
      reject(new Error(`timeout waiting for ${event}`));
    }, timeoutMs);
    const on = (s: T) => {
      if (predicate(s)) {
        clearTimeout(t);
        socket.off(event, on);
        resolve(s);
      }
    };
    socket.on(event, on);
  });
}

async function main() {
  const suffix = Date.now().toString(36);
  const teacher = await prisma.user.create({ data: { email: `t-${suffix}@e2e.test`, passwordHash: "x", name: "Docente", role: "TEACHER" } });
  const term = await prisma.academicTerm.create({ data: { year: 2026, period: 2, createdById: teacher.id } });
  const subject = await prisma.subject.create({ data: { name: `Sistemas ${suffix}`, createdById: teacher.id } });
  const students = await Promise.all(
    ["Ana Pérez", "Beto Rojas", "Carla Díaz"].map((n, i) =>
      prisma.student.create({ data: { ci: `${suffix}${i}`, nombres: n.split(" ")[0], apellidos: n.split(" ")[1] } })
    )
  );
  for (const s of students.slice(0, 2)) await prisma.enrollment.create({ data: { studentId: s.id, subjectId: subject.id, termId: term.id } });
  const presentation = await prisma.presentation.create({ data: { slug: `e2e-${suffix}`, title: "Clase en vivo E2E", markdownSource: DECK, authorId: teacher.id } });
  const session = await prisma.liveSession.create({
    data: { code: await generateJoinCode(), presentationId: presentation.id, hostId: teacher.id, subjectId: subject.id, termId: term.id, title: presentation.title, markdownSnapshot: DECK },
  });

  const adminCookie = `admin_session=${await signAdminSession({ userId: teacher.id, email: teacher.email })}`;
  const studentCookie = async (id: string) => `student_access=${(await issueStudentSession(id)).accessToken}`;

  // --- HTTP pages render ------------------------------------------------
  const joinPage = await fetch(`${BASE}/live`);
  check("GET /live renders", joinPage.status === 200, joinPage.status);
  const audiencePage = await fetch(`${BASE}/live/${session.code}`);
  check("GET /live/<code> renders", audiencePage.status === 200, audiencePage.status);
  const badCode = await fetch(`${BASE}/live/000000`).then((r) => r.text());
  check("GET /live/<unknown code> explains there is no session", badCode.includes("No hay una clase en vivo"));
  const hostPage = await fetch(`${BASE}/admin/slides/live/${session.id}`, { headers: { cookie: adminCookie } });
  check("GET projector page as teacher", hostPage.status === 200, hostPage.status);
  const reportPage = await fetch(`${BASE}/admin/slides/live/${session.id}/report`, { headers: { cookie: adminCookie } });
  check("GET report page as teacher", reportPage.status === 200, reportPage.status);
  const listPage = await fetch(`${BASE}/admin/slides/${presentation.id}/live`, { headers: { cookie: adminCookie } });
  check("GET sessions page as teacher", listPage.status === 200, listPage.status);

  // --- Handshakes ---------------------------------------------------------
  const anon = connect({ role: "audience", code: session.code });
  check("anonymous visitor is rejected", (await connectError(anon)) === "unauthorized");
  anon.close();
  const outsider = connect({ role: "audience", code: session.code }, await studentCookie(students[2].id));
  check("student not enrolled in the subject is rejected", (await connectError(outsider)) === "not_enrolled");
  outsider.close();
  const wrongHost = connect({ role: "host", sessionId: session.id }, await studentCookie(students[0].id));
  check("student cannot connect as host", (await connectError(wrongHost)) === "unauthorized");
  wrongHost.close();

  const host = connect({ role: "host", sessionId: session.id }, adminCookie);
  const hostFirst = nextState<HostSnapshot>(host, "host:state", () => true);
  check("teacher connects as host", (await connectError(host)) === null);
  const h0 = await hostFirst;
  check("host snapshot lists all 4 activities as idle", Object.values(h0.activities).length === 4 && Object.values(h0.activities).every((a) => a.phase === "idle"), h0.activities);

  const ana = connect({ role: "audience", code: session.code }, await studentCookie(students[0].id));
  const beto = connect({ role: "audience", code: session.code }, await studentCookie(students[1].id));
  const anaFirst = nextState<AudienceSnapshot>(ana, "audience:state", () => true);
  check("enrolled students connect", (await connectError(ana)) === null && (await connectError(beto)) === null);
  const a0 = await anaFirst;
  check("audience gets the current slide and its identity", a0.slideIndex === 0 && a0.me.name === "Ana P.", { idx: a0.slideIndex, me: a0.me });
  const h1 = await nextState<HostSnapshot>(host, "host:state", (s) => s.participants.length === 2);
  check("attendance recorded for both students", h1.participants.length === 2 && h1.participants.every((p) => p.online));

  // --- Quiz ---------------------------------------------------------------
  host.emit("host:goto", 1);
  const aQuiz = await nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.slideIndex === 1);
  check("audience follows the teacher to the quiz slide", aQuiz.activityDef?.kind === "quiz");
  check("quiz answers are NOT sent to students", aQuiz.activityDef?.kind === "quiz" && aQuiz.activityDef.correct.length === 0, aQuiz.activityDef);
  check("speaker notes/answers stripped from the student's slide", JSON.stringify(aQuiz.slide).includes('"correct":[]'));

  const early = await req(ana, "activity:respond", { key: "suma", value: { choices: [1] } });
  check("answering before the quiz opens is rejected", !early.ok && /no está abierta/.test(early.error ?? ""), early);

  check("teacher opens the quiz", (await req(host, "activity:open", { key: "suma" })).ok);
  await wait(300);
  const r1 = await req<{ points: number | null }>(ana, "activity:respond", { key: "suma", value: { choices: [1] } });
  check("Ana answers (correct)", r1.ok && r1.data?.points === null, r1);
  const r2 = await req(beto, "activity:respond", { key: "suma", value: { choices: [0] } });
  check("Beto answers (wrong)", r2.ok, r2);
  const again = await req(ana, "activity:respond", { key: "suma", value: { choices: [0] } });
  check("a quiz can only be answered once", !again.ok && /Ya respondiste/.test(again.error ?? ""), again);
  const invalid = await req(beto, "activity:respond", { key: "suma", value: { choices: [7] } });
  check("invalid option is rejected", !invalid.ok, invalid);
  const hOpen = await nextState<HostSnapshot>(host, "host:state", (s) => s.activities.suma.responseCount === 2);
  check("host sees 2 responses live with counts", JSON.stringify(hOpen.results.suma.counts) === "[1,1,0]", hOpen.results.suma);
  check("no ranking while the quiz is open", hOpen.results.suma.ranking.length === 0);

  const anaClosed = nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.activity?.phase === "closed");
  const betoClosed = nextState<AudienceSnapshot>(beto, "audience:state", (s) => s.activity?.phase === "closed");
  check("teacher closes the quiz", (await req(host, "activity:close", { key: "suma" })).ok);
  const aq = await anaClosed;
  const bq = await betoClosed;
  check("Ana sees she was right with speed points (50–100)", aq.myResponse?.isCorrect === true && (aq.myResponse.points ?? 0) >= 50 && (aq.myResponse.points ?? 0) <= 100, aq.myResponse);
  check("Beto sees 0 points", bq.myResponse?.isCorrect === false && bq.myResponse.points === 0, bq.myResponse);
  check("results reveal the correct option after closing", JSON.stringify(aq.results?.correct) === "[1]", aq.results);
  check("points ranking at the end of the activity (Ana first)", aq.results?.ranking[0]?.name === "Ana P." && aq.results.ranking.length === 2, aq.results?.ranking);
  check("Ana's session total and rank", aq.me.total === aq.myResponse?.points && aq.me.rank === 1, aq.me);

  // --- Poll -----------------------------------------------------------------
  host.emit("host:goto", 2);
  await nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.slideIndex === 2);
  await req(host, "activity:open", { key: "lang" });
  await wait(200);
  check("poll vote", (await req(ana, "activity:respond", { key: "lang", value: { choices: [0] } })).ok);
  check("poll vote can be changed", (await req(ana, "activity:respond", { key: "lang", value: { choices: [1] } })).ok);
  await req(beto, "activity:respond", { key: "lang", value: { choices: [1] } });
  const pollClosed = nextState<AudienceSnapshot>(beto, "audience:state", (s) => s.activity?.key === "lang" && s.activity.phase === "closed");
  await req(host, "activity:close", { key: "lang" });
  const pc = await pollClosed;
  check("poll counts reflect the changed vote", JSON.stringify(pc.results?.counts) === "[0,2]", pc.results?.counts);
  check("poll gives participation points", pc.myResponse?.points === 10, pc.myResponse);

  // --- Open + auto-close timer ---------------------------------------------------
  host.emit("host:goto", 3);
  await nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.slideIndex === 3);
  const autoClosed = nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.activity?.key === "idea" && s.activity.phase === "closed", 12000);
  await req(host, "activity:open", { key: "idea" });
  await wait(200);
  await req(ana, "activity:respond", { key: "idea", value: { text: "  Hexagonal " } });
  await req(beto, "activity:respond", { key: "idea", value: { text: "hexagonal" } });
  const oc = await autoClosed;
  check("the 5-second timer closes the activity by itself", oc.activity?.phase === "closed");
  check("word cloud groups answers", JSON.stringify(oc.results?.words) === '[{"text":"Hexagonal","count":2}]', oc.results?.words);
  const late = await req(ana, "activity:respond", { key: "idea", value: { text: "tarde" } });
  check("late answers are rejected", !late.ok, late);

  // --- Challenge ------------------------------------------------------------------
  host.emit("host:goto", 4);
  const ac = await nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.slideIndex === 4);
  check("hidden tests are not sent to students", ac.activityDef?.kind === "challenge" && ac.activityDef.tests.length === 1 && ac.activityDef.testCount === 2, ac.activityDef);
  await req(host, "activity:open", { key: "sum" });
  await wait(200);
  const good = [{ name: "main.py", content: "a, b = map(int, input().split())\nprint(a + b)\n" }];
  const bad = [{ name: "main.py", content: "a, b = map(int, input().split())\nprint(a - b)\n" }];
  const run = await req<{ stdout: string; status: string }>(ana, "challenge:run", { key: "sum", files: good, stdin: "40 2" });
  check("Run executes on the code runner with custom stdin", run.ok && run.data?.stdout.trim() === "42", run);
  const evil = await req(ana, "challenge:run", { key: "sum", files: [{ name: "../x.py", content: "" }] });
  check("path traversal file names are rejected", !evil.ok, evil);
  const subA = await req<{ passed: number; total: number; points: number; tests: { hidden: boolean; expected?: string }[] }>(ana, "challenge:submit", { key: "sum", files: good });
  check("Ana's solution passes 2/2 (incl. hidden test) = 100 pts", subA.ok && subA.data?.passed === 2 && subA.data.points === 100, subA);
  check("hidden test details are not revealed", subA.ok && subA.data!.tests[1].hidden && subA.data!.tests[1].expected === undefined, subA.data?.tests);
  const subB = await req<{ passed: number; points: number }>(beto, "challenge:submit", { key: "sum", files: bad });
  check("Beto's wrong solution passes 0/2", subB.ok && subB.data?.passed === 0 && subB.data.points === 0, subB);
  const subB2 = await req<{ passed: number; bestPoints: number }>(beto, "challenge:submit", { key: "sum", files: good });
  check("Beto resubmits and keeps his best score", subB2.ok && subB2.data?.bestPoints === 100, subB2);
  const chClosed = nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.activity?.key === "sum" && s.activity.phase === "closed");
  await req(host, "activity:close", { key: "sum" });
  const cc = await chClosed;
  check("challenge results: both passed every test", cc.results?.fullPasses === 2 && JSON.stringify(cc.results.testPassCounts) === "[2,2]", cc.results);

  // --- Leaderboard + report + end ---------------------------------------------------
  host.emit("host:goto", 5);
  const lb = await nextState<AudienceSnapshot>(ana, "audience:state", (s) => s.slideIndex === 5);
  check("leaderboard has both students, Ana first", lb.leaderboard.length === 2 && lb.leaderboard[0].name === "Ana P.", lb.leaderboard);

  const report = await buildLiveReport(session.id);
  const carla = report?.students.find((s) => s.nombres === "Carla");
  check("report lists absent enrolled students and present ones", report?.students.filter((s) => s.present).length === 2 && !carla, report?.students.map((s) => [s.nombres, s.present]));
  check("report has 4 activities", report?.activities.length === 4, report?.activities);
  const csv = await fetch(`${BASE}/api/admin/live/${session.id}/export`, { headers: { cookie: adminCookie } });
  const csvText = await csv.text();
  check("CSV export", csv.status === 200 && csvText.includes("Presente") && csvText.includes("Pérez"), csvText.slice(0, 200));

  const ended = new Promise<boolean>((resolve) => ana.on("session:ended", () => resolve(true)));
  check("teacher ends the session", (await req(host, "session:end", null)).ok);
  check("students are told the session ended", await Promise.race([ended, wait(5000).then(() => false)]));
  const after = connect({ role: "audience", code: session.code }, await studentCookie(students[0].id));
  check("an ended session's code no longer works", (await connectError(after)) === "not_found");

  for (const s of [host, ana, beto, after]) s.close();
  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  await prisma.$disconnect();
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
