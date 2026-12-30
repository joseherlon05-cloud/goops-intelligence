import { Calendario } from "./calendar";
import { STATUS, type BaseDados, type Parametros, type Pedido, type PedidoBruto } from "./types";

const calendarios = new Map<string, Calendario>();
/** Calendário com os feriados da base; reaproveitado entre chamadas. */
export function calendarioDe(P: Parametros) {
  const k = P.feriados.join();
  let c = calendarios.get(k);
  if (!c) calendarios.set(k, (c = new Calendario(P.feriados)));
  return c;
}

/** Prazo do contrato: dias úteis de separação + SLA, contando a partir do primeiro dia útil após o pedido. */
export function prazoContratual(dataPedido: number, slaDiasUteis: number, P: Parametros) {
  return calendarioDe(P).somarUteis(dataPedido, P.diasSeparacao + slaDiasUteis);
}

/** Atraso em dias úteis. Se já foi entregue, para de contar na entrega; senão, conta até `hoje`. */
export function atrasoUteis(prazo: number, entrega: number | null, hoje: number, P: Parametros) {
  return calendarioDe(P).uteisEntre(prazo, entrega ?? hoje);
}

/** Deduplica por order_id, refaz o prazo em dias úteis e junta cliente e transportadora. */
export function prepararPedidos(base: BaseDados): Pedido[] {
  const P = base.params;
  const clientes = new Map(base.clientes.map((c) => [c.customer_id, c]));
  const rotas = new Map(base.transportadoras.map((t) => [`${t.transportadora}|${t.uf_atendida}`, t]));
  const grupos = new Map<string, { linhas: PedidoBruto[]; pos: number }>();
  base.pedidos.forEach((p, i) => {
    const g = grupos.get(p.order_id);
    if (g) g.linhas.push(p);
    else grupos.set(p.order_id, { linhas: [p], pos: i });
  });

  const unicos = [...grupos.values()].map(({ linhas, pos }) => {
    // Sem data de atualização na base, vale o status mais avançado no fluxo; o conflito fica registrado.
    const p = linhas.reduce((a, b) => (STATUS.indexOf(b.status) > STATUS.indexOf(a.status) ? b : a));
    const rota = rotas.get(`${p.transportadora}|${p.uf}`)!;
    const prazoReal = prazoContratual(p.data_pedido, rota.sla_contratado_dias_uteis, P);
    const atrasoReal = atrasoUteis(prazoReal, p.data_entrega, base.dataReferencia, P);
    const status = [...new Set(linhas.map((l) => l.status))];
    const encerravel = p.tipo_excecao === "atraso_entrega" && (p.data_entrega !== null || atrasoReal === 0);
    return {
      ...p, pos, cliente: clientes.get(p.customer_id)!,
      slaDiasUteis: rota.sla_contratado_dias_uteis, frete: rota.custo_medio_frete,
      linhasDuplicadas: linhas.length - 1, statusConflitantes: status.length > 1 ? status : [],
      ordemChegada: 0, prazoReal, atrasoReal,
      atrasoSistema: atrasoUteis(p.data_prometida, p.data_entrega, base.dataReferencia, P),
      idadeExcecao: calendarioDe(P).uteisEntre(p.data_abertura_excecao, base.dataReferencia),
      via: encerravel ? ("lote" as const) : ("humana" as const), excecoesDoCliente: 0,
    };
  });

  const porCliente = new Map<string, number>();
  for (const p of unicos) porCliente.set(p.customer_id, (porCliente.get(p.customer_id) ?? 0) + 1);
  unicos.sort((a, b) => a.data_abertura_excecao - b.data_abertura_excecao || a.pos - b.pos);
  return unicos.map(({ pos: _pos, ...p }, i) => ({
    ...p, ordemChegada: i + 1, excecoesDoCliente: porCliente.get(p.customer_id)!,
  }));
}
