import { parseDia } from "./calendar";
import type { Dia, Parametros } from "./types";

const numero = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

/**
 * Lê os parâmetros de negócio do arquivo parametros.md. Se algum não for encontrado, ele volta em
 * `faltam`: o sistema recusa o arquivo em vez de completar com um valor inventado.
 */
export function lerParametros(texto: string): { params: Parametros; dataReferencia: Dia; faltam: string[] } {
  const faltam: string[] = [];
  const achar = (nome: string, re: RegExp) => {
    const m = re.exec(texto), v = m ? numero(m[1]) : NaN;
    if (!Number.isFinite(v)) faltam.push(nome);
    return v;
  };
  const data = (s: string) => { const [d, m, a] = s.split("/"); return parseDia(`${a}-${m}-${d}`); };
  const ref = /refer[êe]ncia:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(texto), dataReferencia = ref ? data(ref[1]) : null;
  if (dataReferencia === null) faltam.push("data de referência");

  // Linhas de tabela "1 a 2 | 5%" e "Mais de 9 | 50%".
  const faixas: [number, number][] = [];
  for (const m of texto.matchAll(/^\|\s*(?:(\d+)\s*a\s*\d+|mais de\s+(\d+))\s*\|\s*([\d.,]+)\s*%/gim)) faixas.push([m[1] ? +m[1] : +m[2] + 1, numero(m[3]) / 100]);
  faixas.sort((a, b) => b[0] - a[0]);
  if (faixas.length < 2) faltam.push("faixas de cancelamento");

  const metade = /recompra[^\n]*pela metade/i.test(texto);
  const params: Parametros = {
    capacidadeDiaria: achar("capacidade diária", /(\d+)\s+tratativas\s+por\s+dia/i),
    minutosPorTratativa: achar("tempo por tratativa", /(\d+)\s*minutos/i),
    cmv: achar("CMV", /CMV\)[^\n%]*?([\d.,]+)\s*%/i) / 100,
    custoContato: achar("custo de contato", /contato[^\n]*?R\$\s*([\d.,]*\d)/i),
    limiteAltoValor: achar("limite de alto valor", /acima de R\$\s*([\d.,]*\d)/i),
    recompraAltoValor: achar("recompra de alto valor", /acima de R\$[^\n%]*?([\d,]+)\s*%/i) / 100,
    recompraDemais: achar("recompra dos demais", /demais[^\n%]*?([\d,]+)\s*%/i) / 100,
    perdaRecompraMalResolvida: metade ? 0.5 : achar("perda de recompra", /recompra reduzida em ([\d,]+)\s*%/i) / 100,
    diasSeparacao: achar("dias de separação", /(\d+)\s+dias?\s+[úu]t(?:il|eis)\s+de\s+separa/i),
    feriados: [...(/^.*feriados.*$/im.exec(texto)?.[0] ?? "").matchAll(/\d{2}\/\d{2}\/\d{4}/g)].map((m) => data(m[0])).filter((d) => d !== null),
    faixasCancelamento: faixas,
  };
  return { params, dataReferencia: dataReferencia ?? 0, faltam };
}
