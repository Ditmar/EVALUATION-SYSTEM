"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/ToastProvider";
import { PublicUrlBox } from "@/components/admin/PublicUrlBox";
import { DEFAULT_SCOPES, MCP_SCOPES, SCOPE_INFO, type McpScope } from "@/lib/mcp/scopes";

interface Connection {
  id: string;
  name: string;
  kind: "oauth" | "token";
  scopes: McpScope[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

const CLIENTS = [
  { id: "claude", label: "Claude" },
  { id: "chatgpt", label: "ChatGPT" },
  { id: "claude-code", label: "Claude Code" },
  { id: "other", label: "Otra IA" },
] as const;
type ClientId = (typeof CLIENTS)[number]["id"];

const SCOPE_BADGE: Record<McpScope, { label: string; tone: "gray" | "blue" | "yellow" }> = {
  "content:read": { label: "Lee", tone: "gray" },
  "content:write": { label: "Crea borradores", tone: "blue" },
  "content:publish": { label: "Publica", tone: "yellow" },
  "submissions:review": { label: "Revisa entregas", tone: "yellow" },
};

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("es-BO", { day: "numeric", month: "short", year: "numeric" });
const formatDateTime = (iso: string) => new Date(iso).toLocaleString("es-BO", { dateStyle: "medium", timeStyle: "short" });

function Steps({ client, url }: { client: ClientId; url: string }) {
  if (client === "claude") {
    return (
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>
          En Claude (web o escritorio) abre <strong>Configuración → Conectores</strong>.
        </li>
        <li>
          Elige <strong>Agregar conector personalizado</strong> y pega la dirección de arriba.
        </li>
        <li>
          Pulsa <strong>Conectar</strong>: volverás aquí para elegir qué le permites.
        </li>
      </ol>
    );
  }
  if (client === "chatgpt") {
    return (
      <>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            En ChatGPT (web) abre la configuración de aplicaciones y conectores y activa el <strong>modo desarrollador</strong>.
          </li>
          <li>
            Crea un conector nuevo, pega la dirección de arriba y elige <strong>OAuth</strong> como autenticación.
          </li>
          <li>Conéctalo: volverás aquí para elegir qué le permites.</li>
        </ol>
        <p className="mt-2 text-slate-500">El modo desarrollador depende de tu plan de ChatGPT y, en cuentas de institución, de su administrador.</p>
      </>
    );
  }
  if (client === "claude-code") {
    return (
      <div className="space-y-2">
        <p>Ejecuta esto en la terminal y luego escribe /mcp dentro de Claude Code para autorizarlo:</p>
        <PublicUrlBox url={`claude mcp add --transport http evaluacion ${url}`} />
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p>
        Cualquier aplicación compatible con servidores MCP remotos (Streamable HTTP) funciona con la dirección de arriba. Si no admite
        OAuth, crea un token más abajo y configúrala para enviar esta cabecera:
      </p>
      <PublicUrlBox url="Authorization: Bearer TU_TOKEN" />
    </div>
  );
}

function TokenForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [days, setDays] = useState("90");
  const [scopes, setScopes] = useState<Set<McpScope>>(new Set(DEFAULT_SCOPES));
  const [creating, setCreating] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/admin/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scopes: [...scopes], expiresInDays: Number(days) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "No se pudo crear el token.", "error");
        return;
      }
      setToken(data.token);
      setName("");
      await onCreated();
    } finally {
      setCreating(false);
    }
  }

  if (token) {
    return (
      <div className="space-y-3 text-sm text-slate-700">
        <p>
          <strong>Copia el token ahora.</strong> No se volverá a mostrar. Trátalo como una contraseña: quien lo tenga puede trabajar con tu
          contenido.
        </p>
        <PublicUrlBox url={token} />
        <Button variant="secondary" onClick={() => setToken(null)}>
          Ya lo copié
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nombre, p. ej. Cursor de la oficina"
          aria-label="Nombre del token"
          maxLength={80}
          required
        />
        <Select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Vencimiento">
          <option value="30">Vence en 30 días</option>
          <option value="90">Vence en 90 días</option>
          <option value="365">Vence en 1 año</option>
        </Select>
      </div>
      <fieldset className="space-y-2">
        <legend className="label mb-1">Qué le permites hacer</legend>
        {MCP_SCOPES.map((scope) => (
          <label key={scope} className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={scopes.has(scope)}
              disabled={scope === "content:read"}
              onChange={() =>
                setScopes((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(scope)) next.add(scope);
                  return next;
                })
              }
            />
            <span>
              {SCOPE_INFO[scope].label}
              <span className="block text-slate-500">{SCOPE_INFO[scope].description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" variant="secondary" disabled={creating || !name.trim()}>
        {creating ? "Creando..." : "Crear token"}
      </Button>
    </form>
  );
}

export function ConnectorManager() {
  const { showToast } = useToast();
  const [data, setData] = useState<{ mcpUrl: string; connections: Connection[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [client, setClient] = useState<ClientId>("claude");
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/connectors");
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLoadError(body.error ?? "No se pudieron cargar las conexiones.");
      return;
    }
    setData(body);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDisconnect(connection: Connection) {
    if (!confirm(`¿Desconectar "${connection.name}"? Perderá el acceso de inmediato. El contenido que creó se conserva.`)) return;
    setRemovingId(connection.id);
    try {
      const res = await fetch(`/api/admin/connectors/${connection.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        showToast(body.error ?? "No se pudo desconectar.", "error");
        return;
      }
      await load();
      showToast("IA desconectada.", "success");
    } finally {
      setRemovingId(null);
    }
  }

  if (loadError) return <Card className="text-sm text-red-600">{loadError}</Card>;
  if (!data) {
    return (
      <div className="flex items-center gap-2 text-slate-500">
        <Spinner /> Cargando...
      </div>
    );
  }

  const { mcpUrl, connections } = data;
  const { origin, protocol } = new URL(mcpUrl);

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="mb-1 font-medium text-slate-900">Conecta tu IA</h2>
        <p className="mb-3 text-sm text-slate-500">Esta es la dirección del conector. Al usarla, cada docente autoriza su propia cuenta.</p>
        <PublicUrlBox url={mcpUrl} />
        {origin !== window.location.origin ? (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Estás en {window.location.origin}, pero el servidor anuncia {origin}. Corrige la variable APP_URL del servidor o la conexión
            fallará.
          </p>
        ) : (
          protocol !== "https:" && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Claude y ChatGPT se conectan desde internet: necesitan una dirección pública con https. En esta dirección solo funcionan
              programas de tu computadora, como Claude Code.
            </p>
          )
        )}

        <div className="mb-3 mt-5 flex flex-wrap gap-2" role="group" aria-label="Elige tu IA">
          {CLIENTS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={client === c.id}
              onClick={() => setClient(c.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                client === c.id ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="text-sm text-slate-700">
          <Steps client={client} url={mcpUrl} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 font-medium text-slate-900">IAs conectadas</h2>
        {connections.length === 0 ? (
          <p className="text-sm text-slate-500">
            Todavía no hay ninguna. Cuando conectes una, prueba a pedirle: «Crea un laboratorio de listas enlazadas para Programación II».
          </p>
        ) : (
          <ul className="space-y-3">
            {connections.map((c) => {
              const expired = !c.expiresAt || new Date(c.expiresAt) <= new Date();
              return (
                <li key={c.id} className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-slate-900">
                      {c.name}
                      {c.kind === "token" && <span className="ml-2 text-sm font-normal text-slate-500">Token</span>}
                    </p>
                    <p className="text-sm text-slate-500">
                      Conectada el {formatDate(c.createdAt)} ·{" "}
                      {c.lastUsedAt ? `último uso: ${formatDateTime(c.lastUsedAt)}` : "sin uso todavía"}
                      {c.kind === "token" && c.expiresAt && !expired && ` · vence el ${formatDate(c.expiresAt)}`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {expired && <Badge tone="red">Vencida</Badge>}
                      {c.scopes.map((scope) => (
                        <Badge key={scope} tone={SCOPE_BADGE[scope].tone}>
                          {SCOPE_BADGE[scope].label}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 text-sm text-red-600 hover:underline disabled:text-slate-300"
                    disabled={removingId === c.id}
                    onClick={() => handleDisconnect(c)}
                  >
                    Desconectar
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 font-medium text-slate-900">Token de acceso</h2>
        <p className="mb-3 text-sm text-slate-500">Solo para aplicaciones que no admiten OAuth. Claude y ChatGPT no lo necesitan.</p>
        <TokenForm onCreated={load} />
      </Card>
    </div>
  );
}
