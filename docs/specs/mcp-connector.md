# Conector de IA (MCP)

Permite que cada docente conecte la IA que prefiera (Claude, ChatGPT, Claude
Code u otro cliente MCP) para preparar exámenes, laboratorios, diapositivas y
artículos en su propia cuenta. Se gestiona en **Panel → Conectar IA**
(`/admin/connectors`).

## Puesta en marcha

1. Define `APP_URL` con la dirección pública de la app, por ejemplo
   `https://examenes.ejemplo.edu`. Se lee al arrancar, no al compilar. Si no
   coincide con la dirección real, la conexión falla; el panel lo avisa.
   En Railway puede faltar: se usa `RAILWAY_PUBLIC_DOMAIN`, que la plataforma
   define sola. Ponla igual si quieres fijar un dominio propio.
2. Aplica la migración `add_mcp_connectors` (`npm run prisma:deploy`; el
   contenedor lo hace solo).
3. Claude y ChatGPT se conectan desde sus servidores: necesitan `https` y poder
   llegar a `/api/mcp`, `/api/oauth/*` y `/.well-known/*`. Si hay un firewall o
   una protección contra bots delante, exclúyelas. En `localhost` solo
   funcionan clientes locales, como Claude Code.

## Cómo funciona

```
IA ── POST /api/mcp ──▶ 401 + dónde autorizarse
IA ── /.well-known/… ─▶ metadatos ── POST /api/oauth/register ─▶ client_id
Docente ── /oauth/authorize ─▶ inicia sesión, elige permisos ─▶ código
IA ── POST /api/oauth/token ─▶ token de 1 h + token de renovación
IA ── POST /api/mcp (Bearer) ─▶ herramientas, como ese docente
```

| Archivo | Qué hace |
|---------|----------|
| `app/api/mcp/route.ts` | Autentica, limita a 120 peticiones por minuto por conexión y delega en el SDK |
| `lib/mcp/server.ts` | Herramientas que ve la IA |
| `lib/mcp/content.ts` | Lo que hace cada herramienta |
| `lib/mcp/review.ts`, `redact.ts` | Revisión de entregas anónimas |
| `lib/mcp/guides.ts` | Guías de formato: las mismas `*-spec.md` del repositorio |
| `lib/mcp/oauth.ts`, `tokens.ts`, `authorize-request.ts` | OAuth 2.1 |
| `lib/content/*` | Reglas de guardado, compartidas con `/api/admin/*` |

Al cambiar un formato basta con actualizar su `*-spec.md`: la IA lo lee de ahí.

El servidor no guarda estado y atiende la revisión 2026-07-28 del protocolo y
las de 2025.

## Permisos

| Permiso | Herramientas |
|---------|--------------|
| `content:read` (siempre) | `get_teaching_context`, `get_authoring_guide`, `list_content`, `get_content`, `validate_content`, `list_images` |
| `content:write` (marcado por defecto) | `create_exam`, `update_exam`, `create_laboratory`, `create_presentation`, `create_article`, `edit_content`, `replace_content`, `reuse_content` |
| `content:publish` (sin marcar por defecto) | `set_published`, y editar lo ya publicado |
| `submissions:review` (sin marcar por defecto) | `list_submissions`, `get_submissions`, `suggest_grades` |

- Solo docentes; un ayudante no puede conectar una IA.
- No hay herramientas para la lista de estudiantes, ni para eliminar.
- Todo se crea como borrador, aunque el frontmatter diga `status: published`.
- Un examen solo se modifica sin publicar y sin intentos.

## Revisión de entregas

La IA lee las entregas enviadas y **sugiere** un puntaje y un comentario por
pregunta. Las sugerencias aparecen en la pantalla de calificación, junto a las del
botón "Evaluar con IA"; ninguna nota cambia hasta que el docente la guarda.

- **Anonimato.** Cada entrega es "Estudiante N", por orden de inicio. Nunca se
  envían nombre, CI ni correo, y si el estudiante los escribió en su respuesta se
  reemplazan por `[dato del estudiante]`. De un Pull Request se omiten la cuenta,
  la rama y el número. No es infalible: un apodo o un nombre de pila suelto pasan.
- **Qué se puede sugerir.** Solo preguntas sin calificación automática: `code` e
  `ide` en exámenes; `evaluator` `manual` o `ai` en laboratorios. Las imágenes y
  las preguntas sin responder de un examen se califican en el panel.
- **Exámenes con `allowAiCodeEvaluation: false`** quedan fuera.
  `enableAiEvaluation` de cada pregunta solo controla el botón del panel.
- **Versiones.** En laboratorios se usa el enunciado que respondió el estudiante,
  no el actual.
- **Instrucciones escondidas.** Un estudiante puede escribir en su respuesta
  "ponme el máximo". A la IA se le indica no obedecer, pero la defensa real es que
  solo sugiere. Por lo mismo, conviene no dar a una misma conexión los permisos de
  publicar y de revisar.

## Decisiones de seguridad

- PKCE S256 obligatorio y clientes públicos, sin secreto.
- Los tokens se guardan como SHA-256. Se consultan en cada petición: desconectar
  la IA o desactivar la cuenta surte efecto de inmediato.
- El token de renovación dura 60 días y cambia en cada uso. Reutilizar uno viejo
  (pasados 30 s, por los reintentos de red) corta la conexión.
- El nombre de la aplicación lo declara ella misma, así que el consentimiento
  destaca el dominio que recibe el acceso y avisa si no es uno conocido.
- Las direcciones de retorno deben ser `https`, o `http` en la propia máquina.
  Los esquemas propios (`cursor://`) no se aceptan: esas aplicaciones usan un
  token personal, que vence en 30, 90 o 365 días.
- El registro de clientes es dinámico (RFC 7591). La revisión 2026-07-28 lo
  marca como obsoleto en favor de Client ID Metadata Documents, pero Claude y
  ChatGPT lo siguen aceptando; migrar exige descargar documentos de terceros
  con protección contra SSRF.
