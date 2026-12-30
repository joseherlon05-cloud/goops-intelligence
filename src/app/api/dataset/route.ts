import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Carrega os CSVs originais somente em execução local, a partir de GOOPS_DATA_DIR.
 * Em produção responde 404 sempre: os dados do desafio não são servidos publicamente.
 */
export async function GET() {
  const dir = process.env.GOOPS_DATA_DIR;
  if (!dir || process.env.VERCEL || process.env.NODE_ENV === "production") return Response.json({ erro: "indisponível" }, { status: 404 });
  const ler = (f: string) => readFile(path.join(/* turbopackIgnore: true */ dir, f), "utf8");
  try {
    const [pedidos, clientes, transportadoras, parametros] = await Promise.all([
      ler("pedidos_excecao.csv"), ler("clientes.csv"), ler("transportadoras.csv"), ler("parametros.md"),
    ]);
    return Response.json({ pedidos, clientes, transportadoras, parametros });
  } catch {
    return Response.json({ erro: "Arquivos não encontrados em GOOPS_DATA_DIR." }, { status: 404 });
  }
}
