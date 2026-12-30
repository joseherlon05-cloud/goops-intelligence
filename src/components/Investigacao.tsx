"use client";
import { linkPedido } from "@/lib/ui/links";
import Link from "next/link";
import { AlertTriangle, Check, ChevronRight, Loader2, X } from "lucide-react";
import type { Turno } from "@/lib/ui/agente";
import { ROTULO_ACAO } from "@/lib/engine/params";
import type { AcaoId } from "@/lib/engine/types";
import { Texto } from "./ui";

const NOME: Record<string, string> = {
  consultar_detalhes_pedido: "Consultou os detalhes do pedido", consultar_historico_cliente: "Consultou o histórico do cliente", consultar_transportadora: "Consultou a transportadora",
  calcular_risco_cancelamento: "Calculou o risco de cancelamento", calcular_impacto_financeiro: "Calculou o impacto financeiro", verificar_causa_estrutural: "Procurou uma causa recorrente",
  recomendar_acao: "Consultou as regras de recomendação", registrar_plano_de_tratamento: "Registrou o plano de tratamento", listar_fila: "Consultou a fila", analisar_padroes: "Analisou padrões",
  comparar_transportadoras: "Comparou as transportadoras", resumo_operacao: "Consultou o resumo da operação", encaminhar_comunicacao_em_lote: "Encaminhou a comunicação em lote", exportar_fila_priorizada: "Exportou a fila",
};
/** Uma linha com o que a ferramenta trouxe de relevante. */
function sintese(nome: string, s: Record<string, unknown>): string {
  if (s.erro) return String(s.erro);
  const rs = (v: unknown) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  switch (nome) {
    case "consultar_detalhes_pedido": return `${s.dias_uteis_atraso} dias úteis de atraso, prazo ${s.prazo_contratado}`;
    case "consultar_historico_cliente": return `${s.pedidos} pedidos, ${rs(s.receita_acumulada)} em compras`;
    case "consultar_transportadora": return `SLA de ${s.sla_dias_uteis} dias úteis, ${s.excecoes_na_rota} exceções na rota`;
    case "calcular_risco_cancelamento": return `${s.probabilidade_hoje} hoje, ${s.probabilidade_em_5_dias_uteis} em 5 dias úteis`;
    case "calcular_impacto_financeiro": return `${rs(s.exposicao_estimada)} de exposição estimada`;
    case "verificar_causa_estrutural": return s.faz_parte_de_padrao ? String((s.padroes as { padrao: string }[])[0].padrao) : "Caso isolado";
    case "recomendar_acao": return ROTULO_ACAO[s.acao as AcaoId];
    case "registrar_plano_de_tratamento": return `${ROTULO_ACAO[s.decisao as AcaoId]} (simulação)`;
    case "listar_fila": return `${s.encontrados} pedidos encontrados`;
    case "analisar_padroes": { const k = (s.padroes as unknown[]).length; return `${k} ${k === 1 ? "padrão encontrado" : "padrões encontrados"}`; };
    case "comparar_transportadoras": return `${(s.transportadoras as unknown[]).length} transportadoras`;
    case "encaminhar_comunicacao_em_lote": return `${s.registrados} registros`;
    case "exportar_fila_priorizada": return `${s.linhas} linhas`;
    default: return "";
  }
}

export function Investigacao({ t, semPergunta }: { t: Turno; semPergunta?: boolean }) {
  return (
    <article className="space-y-3" aria-busy={!t.fim}>
      {!semPergunta && <p className="ml-auto w-fit max-w-[85%] rounded-lg rounded-br-sm bg-navy px-3.5 py-2 text-white">{t.pergunta}</p>}
      <ol className="space-y-0.5 border-l-2 border-linha pl-4">
        {t.eventos.map((e, i) => {
          if (e.tipo === "resposta") return null;
          if (e.tipo === "aviso") return <li key={i} className="flex items-start gap-2 py-1 text-[13px] text-alerta"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />{e.texto}</li>;
          const falhou = !!e.saida.erro;
          return (
            <li key={i}>
              <details className="group">
                <summary className="flex list-none items-start gap-2 rounded py-1 text-[13px] hover:bg-fundo">
                  {falhou ? <X size={14} className="mt-0.5 shrink-0 text-critico" aria-label="Recusado" /> : <Check size={14} className="mt-0.5 shrink-0 text-ok" aria-label="Concluído" />}
                  <span className="min-w-0"><span className="font-medium">{NOME[e.nome] ?? e.nome}</span> <span className={`${falhou ? "text-critico" : "text-cinza"}`}>{sintese(e.nome, e.saida)}</span></span>
                  <ChevronRight size={14} className="mt-0.5 ml-auto shrink-0 text-cinza transition-transform group-open:rotate-90" aria-hidden />
                </summary>
                <pre className="mb-2 max-h-72 overflow-auto rounded-md bg-fundo p-3 text-[12px] whitespace-pre-wrap">{`${e.nome}(${JSON.stringify(e.args)})\n\n${JSON.stringify(e.saida, null, 2)}`}</pre>
              </details>
            </li>
          );
        })}
        {!t.fim && <li className="flex items-center gap-2 py-1 text-[13px] text-cinza" role="status"><Loader2 size={14} className="animate-spin" aria-hidden />Trabalhando…</li>}
      </ol>
      {t.eventos.map((e, i) => e.tipo === "resposta" && <div key={i} className="rounded-lg rounded-bl-sm border border-linha bg-white p-4"><Texto>{e.texto}</Texto></div>)}
      {t.fim && (
        <p className="flex flex-wrap items-center gap-x-3 text-[12px] text-cinza">
          <span>{t.modo === "modelo" ? "Decidido pelo modelo de linguagem com as ferramentas acima" : "Roteiro de regras, sem modelo de linguagem"}</span>
          {t.pedidoId && !semPergunta && <Link href={linkPedido(t.pedidoId)} className="font-medium text-azul hover:underline">Abrir pedido</Link>}
        </p>
      )}
    </article>
  );
}
