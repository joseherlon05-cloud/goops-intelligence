import { strFromU8, unzipSync } from "fflate";
import { ErroDados, montarBase, type ArquivosCsv } from "../engine/dataset";
import type { BaseDados } from "../engine/types";

const MAX = 30_000_000;
const INTERESSE = /(pedidos_excecao\.csv|clientes\.csv|transportadoras\.csv|parametros\.md|\.zip)$/i;

function abrirZip(dados: Uint8Array, prefixo: string, saida: Map<string, Uint8Array>, nivel = 0) {
  const arqs = unzipSync(dados, { filter: (f) => INTERESSE.test(f.name) && f.originalSize < MAX });
  for (const [nome, bytes] of Object.entries(arqs)) {
    const caminho = `${prefixo}${nome}`;
    if (/\.zip$/i.test(nome)) { if (nivel < 2) abrirZip(bytes, `${caminho}/`, saida, nivel + 1); }
    else saida.set(caminho, bytes);
  }
}

/** Lê o ZIP do case (inclusive ZIP dentro de ZIP) ou os CSVs soltos. Tudo acontece no navegador. */
export async function lerArquivos(files: File[]): Promise<BaseDados> {
  const m = new Map<string, Uint8Array>();
  for (const f of files) {
    if (f.size > MAX) throw new ErroDados([`${f.name}: arquivo grande demais`]);
    const b = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) {
      try { abrirZip(b, "", m); } catch { throw new ErroDados([`${f.name}: ZIP inválido ou corrompido`]); }
    } else m.set(f.name, b);
  }
  const pedidos = [...m.keys()].find((k) => /(^|\/)pedidos_excecao\.csv$/i.test(k));
  if (!pedidos) throw new ErroDados(["Não encontrei o arquivo pedidos_excecao.csv"]);
  // O pacote pode trazer outros cases com arquivos de mesmo nome: vale a pasta de pedidos_excecao.csv.
  const pasta = pedidos.slice(0, pedidos.length - "pedidos_excecao.csv".length);
  const ler = (n: string) => { const b = m.get(pasta + n); return b && strFromU8(b); };
  const clientes = ler("clientes.csv"), transportadoras = ler("transportadoras.csv"), parametros = ler("parametros.md");
  const faltam = [!clientes && "clientes.csv", !transportadoras && "transportadoras.csv", !parametros && "parametros.md"].filter(Boolean);
  if (faltam.length) throw new ErroDados([`Falta: ${faltam.join(", ")}`]);
  const arq: ArquivosCsv = { pedidos: ler("pedidos_excecao.csv")!, clientes: clientes!, transportadoras: transportadoras!, parametros: parametros! };
  return montarBase(arq, "arquivo", "Arquivos carregados");
}
