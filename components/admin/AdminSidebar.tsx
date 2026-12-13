"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArticleIcon, AssistantIcon, CalendarIcon, ConnectorIcon, ExamIcon, ImageIcon, LabIcon, SlidesIcon, StudentsIcon, SubjectIcon } from "@/components/ui/icons";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { useTerms } from "@/components/admin/TermProvider";

type Role = "TEACHER" | "ASSISTANT";

const TEACHER_NAV_ITEMS = [
  { href: "/admin", label: "Exámenes", icon: ExamIcon, match: (p: string) => p === "/admin" || p.startsWith("/admin/exams") },
  { href: "/admin/laboratories", label: "Laboratorios", icon: LabIcon, match: (p: string) => p.startsWith("/admin/laboratories") },
  { href: "/admin/terms", label: "Gestiones", icon: CalendarIcon, match: (p: string) => p.startsWith("/admin/terms") },
  { href: "/admin/articles", label: "Artículos", icon: ArticleIcon, match: (p: string) => p.startsWith("/admin/articles") },
  { href: "/admin/slides", label: "Diapositivas", icon: SlidesIcon, match: (p: string) => p.startsWith("/admin/slides") },
  { href: "/admin/media", label: "Imágenes", icon: ImageIcon, match: (p: string) => p.startsWith("/admin/media") },
  { href: "/admin/subjects", label: "Materias", icon: SubjectIcon, match: (p: string) => p.startsWith("/admin/subjects") },
  { href: "/admin/students", label: "Estudiantes", icon: StudentsIcon, match: (p: string) => p.startsWith("/admin/students") },
  { href: "/admin/assistants", label: "Ayudantes", icon: AssistantIcon, match: (p: string) => p.startsWith("/admin/assistants") },
  { href: "/admin/connectors", label: "Conectar IA", icon: ConnectorIcon, match: (p: string) => p.startsWith("/admin/connectors") },
];

// An ASSISTANT only ever reviews/grades laboratory submissions — everything
// else (Exámenes, Materias, Estudiantes, Ayudantes) is TEACHER-only, and the
// backend already enforces that; this is just so the menu doesn't dangle
// links to pages the assistant can't do anything on.
const ASSISTANT_NAV_ITEMS = [
  { href: "/admin/laboratories", label: "Laboratorios", icon: LabIcon, match: (p: string) => p.startsWith("/admin/laboratories") },
];

function TermSwitcher({ role, onNavigate }: { role: Role | null; onNavigate?: () => void }) {
  const { terms, selectedTerm, selectTerm } = useTerms();

  if (terms === null) return null;

  return (
    <div className="border-b border-white/10 px-4 py-3">
      <label htmlFor="admin-term" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
        Gestión
      </label>
      {terms.length === 0 ? (
        role === "TEACHER" ? (
          <Link href="/admin/terms" onClick={onNavigate} className="text-sm text-brand-300 hover:underline">
            Abrir la primera gestión →
          </Link>
        ) : (
          <p className="text-sm text-slate-400">Sin gestiones</p>
        )
      ) : (
        <select
          id="admin-term"
          value={selectedTerm?.id ?? ""}
          onChange={(e) => selectTerm(e.target.value)}
          className="w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm text-white focus:border-brand-400 focus:outline-none"
        >
          {terms.map((t) => (
            <option key={t.id} value={t.id} className="text-slate-900">
              {t.label}
              {t.status === "CLOSED" ? " (cerrada)" : ""}
            </option>
          ))}
        </select>
      )}
      {selectedTerm?.status === "CLOSED" && (
        <p className="mt-1.5 text-xs text-amber-400">Gestión cerrada: solo consulta y calificación.</p>
      )}
    </div>
  );
}

export function AdminSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [role, setRole] = useState<Role | null>(null);

  useEffect(() => {
    fetch("/api/admin/auth/me")
      .then((res) => res.json())
      .then((data) => setRole(data.role ?? null))
      .catch(() => setRole(null));
  }, []);

  // Defaults to the smaller ASSISTANT menu while `role` is still loading (or
  // failed to load, e.g. a deactivated account's session) — briefly hiding
  // TEACHER-only items until confirmed is preferable to briefly flashing them.
  const navItems = role === "TEACHER" ? TEACHER_NAV_ITEMS : ASSISTANT_NAV_ITEMS;

  return (
    <div className="flex h-full flex-col bg-ink-900">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          SE
        </div>
        <span className="truncate text-sm font-semibold text-white">Sistema de Evaluación</span>
      </div>

      <TermSwitcher role={role} onNavigate={onNavigate} />

      <nav className="scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <item.icon className="h-5 w-5 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
            D
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">{role === "ASSISTANT" ? "Ayudante" : "Docente"}</p>
            <p className="truncate text-xs text-slate-500">Panel administrativo</p>
          </div>
        </div>
        <LogoutButton className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white" />
      </div>
    </div>
  );
}
