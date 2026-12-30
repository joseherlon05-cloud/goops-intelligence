import { FERRAMENTAS, PROMPT_SISTEMA } from "@/lib/agent/schemas";
import type { Mensagem } from "@/lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODELO = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const BASE = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
const MAX_CORPO = 90_000, MAX_MENSAGENS = 60, LIMITE_POR_MINUTO = 40;

const erro = (status: number, codigo: string, texto: string, extra = {}) => Response.json({ erro: texto, codigo, ...extra }, { status });

/** Freio simples por IP. Vale por instância: contém abuso casual, não substitui o limite da conta do provedor. */
const acessos = new Map<string, number[]>();
function excedeu(ip: string) {
  const agora = Date.now(), l = (acessos.get(ip) ?? []).filter((t) => agora - t < 60_000);
  l.push(agora);
  if (acessos.size > 5000) acessos.clear();
  acessos.set(ip, l);
  return l.length > LIMITE_POR_MINUTO;
}

/** Aceita só user, assistant e tool: o prompt de sistema e as ferramentas são sempre os do servidor. */
function validar(corpo: unknown): Mensagem[] | null {
  const l = (corpo as { messages?: unknown })?.messages;
  if (!Array.isArray(l) || !l.length || l.length > MAX_MENSAGENS) return null;
  const r: Mensagem[] = [];
  for (const m of l) {
    if (m?.role === "user" && typeof m.content === "string") r.push({ role: "user", content: m.content });
    else if (m?.role === "tool" && typeof m.content === "string" && typeof m.tool_call_id === "string") r.push({ role: "tool", tool_call_id: m.tool_call_id, content: m.content });
    else if (m?.role === "assistant" && (m.content === null || typeof m.content === "string")) {
      if (m.tool_calls === undefined) { r.push({ role: "assistant", content: m.content ?? "" }); continue; }
      if (!Array.isArray(m.tool_calls) || !m.tool_calls.every((c: { id?: unknown; function?: { name?: unknown; arguments?: unknown } }) => typeof c?.id === "string" && typeof c.function?.name === "string" && typeof c.function.arguments === "string")) return null;
      r.push({ role: "assistant", content: m.content, tool_calls: m.tool_calls.map((c: { id: string; function: { name: string; arguments: string } }) => ({ id: c.id, type: "function" as const, function: { name: c.function.name, arguments: c.function.arguments } })) });
    } else return null;
  }
  return r;
}

export function GET() {
  return Response.json({ disponivel: !!process.env.GROQ_API_KEY, modelo: MODELO });
}

export async function POST(req: Request) {
  const chave = process.env.GROQ_API_KEY;
  if (!chave) return erro(503, "sem_chave", "A chave do modelo não está configurada no servidor.");
  if (excedeu(req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local")) return erro(429, "limite", "Muitas solicitações em sequência.", { esperar: 30 });
  const texto = await req.text();
  if (texto.length > MAX_CORPO) return erro(413, "grande", "A conversa ficou longa demais. Comece uma nova.");
  let messages: Mensagem[] | null = null;
  try { messages = validar(JSON.parse(texto)); } catch { /* tratado abaixo */ }
  if (!messages) return erro(400, "invalido", "Formato de conversa inválido.");

  const corpo = JSON.stringify({
    model: MODELO, messages: [{ role: "system", content: PROMPT_SISTEMA }, ...messages], tools: FERRAMENTAS, tool_choice: "auto",
    temperature: 0.2, max_completion_tokens: 1500, ...(MODELO.startsWith("openai/gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
  });
  // Uma segunda tentativa cobre a falha transitória e a chamada de ferramenta malformada pelo modelo.
  for (let tentativa = 0; ; tentativa++) {
    let r: Response;
    try {
      r = await fetch(`${BASE}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" }, body: corpo, signal: AbortSignal.timeout(25_000) });
    } catch {
      if (tentativa === 0) continue;
      return erro(504, "indisponivel", "O provedor do modelo não respondeu a tempo.");
    }
    const j = await r.json().catch(() => null);
    const m = j?.choices?.[0]?.message;
    if (r.ok && m) return Response.json({ message: { role: "assistant", content: m.content ?? null, ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) } });
    if (r.status === 429) return erro(429, "limite", "O limite de uso do provedor foi atingido.", { esperar: Number(r.headers.get("retry-after")) || 0 });
    if (r.status === 401 || r.status === 403) return erro(502, "chave_invalida", "O provedor recusou a chave configurada.");
    if (tentativa === 0 && (r.status >= 500 || j?.error?.code === "tool_use_failed")) continue;
    console.error("Falha do provedor:", r.status, j?.error?.code ?? j?.error?.type);
    return erro(502, "provedor", "O provedor do modelo devolveu um erro.");
  }
}
