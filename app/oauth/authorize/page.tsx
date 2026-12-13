import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminSessionForPage } from "@/lib/auth/require-admin";
import { AUTHORIZE_PARAMS, readAuthorizeRequest } from "@/lib/mcp/authorize-request";
import { describeRedirect } from "@/lib/mcp/oauth";
import { DEFAULT_SCOPES, SCOPE_INFO } from "@/lib/mcp/scopes";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conectar una IA" };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-900 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-base font-bold text-white shadow-popover">
            SE
          </div>
        </div>
        <Card>{children}</Card>
      </div>
    </div>
  );
}

/**
 * Consentimiento OAuth: la IA envía aquí al docente, que decide qué puede hacer
 * con su contenido. El nombre de la aplicación lo declara ella misma, así que
 * lo que se destaca es el dominio que recibirá el acceso.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const get = (name: string) => {
    const value = searchParams[name];
    return typeof value === "string" ? value : null;
  };

  const authorize = await readAuthorizeRequest(get);
  if (authorize.kind === "redirect") redirect(authorize.url);
  if (authorize.kind === "invalid") {
    return (
      <Shell>
        <h1 className="mb-2 text-xl font-semibold text-slate-900">No se puede conectar</h1>
        <p className="text-sm text-slate-600">{authorize.message}</p>
      </Shell>
    );
  }

  const params = AUTHORIZE_PARAMS.flatMap((name) => {
    const value = get(name);
    return value === null ? [] : [[name, value] as const];
  });

  const session = await getAdminSessionForPage();
  if (!session) {
    const next = `/oauth/authorize?${new URLSearchParams(params.map(([name, value]) => [name, value]))}`;
    redirect(`/admin/login?next=${encodeURIComponent(next)}`);
  }
  if (session.role !== "TEACHER") {
    return (
      <Shell>
        <h1 className="mb-2 text-xl font-semibold text-slate-900">Solo para docentes</h1>
        <p className="text-sm text-slate-600">
          Iniciaste sesión como ayudante ({session.email}). Para conectar una IA, cierra sesión y entra con una cuenta de docente.
        </p>
      </Shell>
    );
  }

  const { host, trust } = describeRedirect(authorize.redirectUri);

  return (
    <Shell>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">¿Conectar {authorize.client.name}?</h1>
      <p className="mb-4 text-sm text-slate-600">
        Podrá trabajar con tu contenido en nombre de <strong>{session.name || session.email}</strong>. No recibirá nombres, CI ni
        correos de tus estudiantes.
      </p>

      <div
        className={`mb-5 rounded-lg px-3 py-2 text-sm ${trust === "known" ? "bg-slate-100 text-slate-700" : "bg-amber-50 text-amber-900"}`}
      >
        <p>
          El acceso se enviará a <strong className="break-all">{host}</strong>.
        </p>
        {trust === "local" && <p className="mt-1">Es un programa de esta computadora. Continúa solo si acabas de iniciar la conexión desde él.</p>}
        {trust === "unknown" && <p className="mt-1">No reconocemos este sitio. Continúa solo si confías en él y tú iniciaste la conexión.</p>}
      </div>

      <form method="POST" action="/api/oauth/authorize">
        {params.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}

        <fieldset className="mb-6 space-y-3">
          <legend className="label mb-2">Qué le permites hacer</legend>
          {authorize.requestedScopes.map((scope) => {
            const required = scope === "content:read";
            return (
              <label key={scope} className="flex items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  name="grant"
                  value={scope}
                  defaultChecked={DEFAULT_SCOPES.includes(scope)}
                  disabled={required}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-slate-900">{SCOPE_INFO[scope].label}</span>
                  {required && <span className="text-slate-500"> (necesario)</span>}
                  <span className="block text-slate-500">{SCOPE_INFO[scope].description}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className="flex gap-3">
          <Button type="submit" name="decision" value="allow" className="flex-1">
            Conectar
          </Button>
          <Button type="submit" name="decision" value="deny" variant="secondary" className="flex-1">
            Cancelar
          </Button>
        </div>
      </form>
      <p className="mt-4 text-xs text-slate-500">Puedes desconectarla cuando quieras en Panel → Conectar IA.</p>
    </Shell>
  );
}
