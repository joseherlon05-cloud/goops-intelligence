import type { Preparado } from "./index";

export interface Achado { titulo: string; detalhe: string; tratamento: string; gravidade: "alta" | "media" | "info" }

/** Problemas de qualidade medidos na base carregada, com o tratamento aplicado. */
export function auditar(pre: Preparado): Achado[] {
  const { base, pedidos, prazo } = pre;
  const a: Achado[] = [];
  const n = (v: number) => v.toLocaleString("pt-BR");
  if (prazo.corridos / prazo.total > 0.9) a.push({
    gravidade: "alta", titulo: "Prazo do sistema em dias corridos",
    detalhe: `${n(prazo.corridos)} de ${n(prazo.total)} pedidos têm data prometida = pedido + separação + SLA em dias corridos. O contrato é em dias úteis. A data sai, em média, ${prazo.diferencaMedia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias cedo demais, e ${n(prazo.emDiaNaoUtil)} caem em dia não útil.`,
    tratamento: `Prazo refeito em dias úteis, com feriados. ${n(prazo.falsosAtrasos)} dos ${n(prazo.atrasosRegistrados)} atrasos registrados não são atrasos.`,
  });
  else if (prazo.falsosAtrasos) a.push({
    gravidade: "alta", titulo: "Atrasos registrados antes do prazo contratado",
    detalhe: `${n(prazo.falsosAtrasos)} dos ${n(prazo.atrasosRegistrados)} atrasos usam uma data prometida anterior ao prazo do contrato.`,
    tratamento: "Prazo refeito em dias úteis, com separação e feriados.",
  });
  const dup = pedidos.filter((p) => p.linhasDuplicadas > 0);
  if (dup.length) a.push({
    gravidade: "alta", titulo: "Pedidos repetidos na fila",
    detalhe: `${n(dup.length)} pedidos aparecem em mais de uma linha, ${n(dup.filter((p) => p.statusConflitantes.length).length)} deles com status diferentes.`,
    tratamento: "Uma tratativa por pedido. Vale o status mais avançado, já que não há data de atualização para desempatar.",
  });
  if (prazo.atrasosEntregues) a.push({
    gravidade: "media", titulo: "Atrasos já entregues ainda abertos",
    detalhe: `${n(prazo.atrasosEntregues)} exceções de atraso já têm data de entrega.`,
    tratamento: "Saem da fila humana e vão para comunicação em lote.",
  });
  a.push({
    gravidade: "info", titulo: "Não há exceções resolvidas na base",
    detalhe: "Os status são todos de casos em andamento e não existe data de resolução.",
    tratamento: "O tempo de resolução não é calculado. O contador de resolvidos começa em zero e reflete só o que for concluído aqui.",
  }, {
    gravidade: "info", titulo: "A base só contém pedidos com problema",
    detalhe: "Sem o total de pedidos expedidos, não dá para calcular a taxa real de falha por máquina, rota ou turno.",
    tratamento: "As taxas mostradas são a participação do tipo entre as exceções do grupo. Indicam onde investigar; não provam a causa.",
  });
  const semUso = base.clientes.length - new Set(pedidos.map((p) => p.customer_id)).size;
  if (semUso > 0) a.push({
    gravidade: "info", titulo: "Clientes sem exceção no cadastro",
    detalhe: `${n(semUso)} clientes não aparecem em nenhum pedido da base.`, tratamento: "Ignorados nos cálculos.",
  });
  return a;
}
