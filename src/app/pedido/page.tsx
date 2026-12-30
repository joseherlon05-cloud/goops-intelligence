"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowLeft, Bot, Check, Copy } from "lucide-react";
import { useGoops } from "@/lib/ui/store";
import { pedidoDeInvestigacao, useAgente } from "@/lib/ui/agente";
import { mensagemPadrao } from "@/lib/agent/scripted";
import { custoLegivel, executarFerramenta } from "@/lib/agent/tools";
import { causasDoPedido } from "@/lib/engine/causes";
import { fmtDia } from "@/lib/engine/calendar";
import { ROTULO_ACAO, ROTULO_STATUS, ROTULO_TIPO } from "@/lib/engine/params";
import { cabeHoje } from "@/lib/engine/priority";
import type { AcaoId } from "@/lib/engine/types";
import { brl, int, pct } from "@/lib/ui/format";
import { linkPedido, useFragmento } from "@/lib/ui/links";
import { Botao, Painel, Selo, SeloOk, SeloUrgencia, type Natureza } from "@/components/ui";
import { Investigacao } from "@/components/Investigacao";

const Campos = ({ l }: { l: [string, ReactNode][] }) => <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">{l.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] text-cinza">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>;

const custo = (a: AcaoId, v: number) => { const c = custoLegivel(a, v); return typeof c === "number" ? brl(c) : c; };

/** A chave por pedido zera formulário e mensagens ao trocar de pedido na mesma tela. */
export default function PedidoPagina() {
  const id = decodeURIComponent(useFragmento()).toUpperCase();
  return <Detalhe key={id} id={id} />;
}

function Detalhe({ id }: { id: string }) {
  const g = useGoops(), ag = useAgente();
  const p = g.porId.get(id), plano = g.planos.get(id);
  const [manual, setManual] = useState<{ acao: AcaoId; just: string } | null>(null), [erro, setErro] = useState(""), [copiado, setCopiado] = useState(false);
  if (!p) return <div className="py-20 text-center"><p className="text-lg font-semibold">{id ? `Pedido ${id} não está nesta base` : "Nenhum pedido selecionado"}</p><p className="mt-1 text-cinza">{id ? "Ele pode pertencer a outro conjunto de dados." : "Escolha um pedido na fila."}</p><Link href="/fila" className="mt-4 inline-block font-medium text-azul hover:underline">Voltar à fila</Link></div>;

  const { fin, rec, cliente: c } = p, P = g.pre.base.params;
  const causas = causasDoPedido(p, g.pre.causas), outros = g.itens.filter((x) => x.customer_id === p.customer_id && x !== p);
  const turno = ag.turnos.findLast((t) => t.pedidoId === id);
  const rota = g.itens.filter((x) => x.transportadora === p.transportadora && x.uf === p.uf);
  const linha: [number, string, string?][] = ([
    [p.data_pedido, "Pedido feito"], [p.data_abertura_excecao, `Exceção aberta: ${ROTULO_TIPO[p.tipo_excecao].toLowerCase()}`],
    [p.data_prometida, "Data prometida pelo sistema", p.data_prometida === p.prazoReal ? undefined : p.data_prometida === p.data_pedido + P.diasSeparacao + p.slaDiasUteis ? "calculada em dias corridos" : "diferente do contrato"], [p.prazoReal, "Prazo contratado", `${P.diasSeparacao} dia(s) úteis de separação + ${p.slaDiasUteis} de transporte`],
    ...(p.data_entrega !== null ? [[p.data_entrega, "Entregue"] as [number, string]] : []), [g.pre.base.dataReferencia, "Hoje (data de referência)", p.atrasoReal ? `${p.atrasoReal} dias úteis de atraso` : "sem atraso"],
  ] as [number, string, string?][]).sort((a, b) => a[0] - b[0]);
  const conta: [string, string, number, Natureza][] = [
    ["Perda por cancelamento", `${pct(fin.probCancelamento)} × ${brl(fin.baseCancelamento)}`, fin.perdaCancelamento, "risco"],
    ["Perda de recompra", `${pct(fin.probRecompra)} × ${pct(P.perdaRecompraMalResolvida)} × ticket de ${brl(fin.ticketMedio)} × margem de ${pct(1 - P.cmv)}${p.excecoesDoCliente > 1 ? ", dividida entre as exceções do cliente" : ""}`, fin.perdaRecompra, "risco"],
    ["Agravamento se esperar 5 dias úteis", "mudança de faixa de cancelamento", fin.agravamento, "risco"],
    ["Custo de reenvio ou nova produção", `${pct(P.cmv)} de ${brl(p.valor)} + frete de ${brl(p.frete)}${rec.transportadoraAlternativa ? `; pela ${rec.transportadoraAlternativa.nome}, ${brl(p.valor * P.cmv + rec.transportadoraAlternativa.frete)}` : ""}`, fin.custoReenvio, "estimado"],
    ["Custo de reembolso", p.tipo_excecao === "pagamento_pendente" ? "não há valor pago a devolver" : "valor pago pelo cliente", fin.custoReembolso, "estimado"],
    ["Contato de atendimento", "por contato", P.custoContato, "estimado"],
  ];
  const salvarManual = () => {
    if (!manual) return;
    const r = executarFerramenta("registrar_plano_de_tratamento", { order_id: id, decisao: manual.acao, justificativa: manual.just, mensagem: mensagemPadrao(p, manual.acao) }, g.ambiente("pessoa"));
    if (r.erro) setErro(String(r.erro)); else { setManual(null); setErro(""); }
  };

  return (
    <div className="space-y-5">
      <header>
        <Link href="/fila" className="inline-flex items-center gap-1 text-[13px] text-azul hover:underline"><ArrowLeft size={14} aria-hidden />Fila</Link>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="num text-2xl font-semibold tracking-tight">{p.order_id}</h1><SeloUrgencia u={p.urgencia} />{plano?.etapa === "resolvido" && <SeloOk>Resolvido</SeloOk>}
          <span className="text-cinza">{ROTULO_TIPO[p.tipo_excecao]}, {ROTULO_STATUS[p.status].toLowerCase()}</span>
        </div>
        <p className="mt-2 max-w-[90ch]">{p.via === "lote" ? <strong className="font-semibold">Fora da fila humana. </strong> : <strong className="font-semibold">{p.posicao}º da fila{cabeHoje(p) ? ", tratar hoje" : `, dia ${Math.ceil(p.posicao / P.capacidadeDiaria)}`} (score {p.score}). </strong>}<span className="text-cinza">{p.motivosPosicao.map((m, i) => (i ? m : m[0].toUpperCase() + m.slice(1))).join("; ")}.</span> No FIFO seria o {int(p.ordemChegada)}º.</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <Painel titulo="Pedido"><Campos l={[["Produto", p.descricao_produto], ["SKU", p.sku], ["Marca", p.marca], ["Valor pago", brl(p.valor)], ["Itens", `${p.qtd_itens}${p.brinde_no_pedido ? " + brinde" : ""}`], ["Destino", `${p.cidade}, ${p.uf}`], ["Centro e turno", `${p.cd}, ${p.turno}`], ["Lote", p.lote_produto], ["Impressora", p.maquina ?? "Não se aplica"]]} />
            {p.linhasDuplicadas > 0 && <p className="mt-4 rounded-md bg-alerta-claro p-3 text-[13px] text-alerta">Este pedido aparecia em {p.linhasDuplicadas + 1} linhas{p.statusConflitantes.length ? `, com status diferentes (${p.statusConflitantes.map((s) => ROTULO_STATUS[s].toLowerCase()).join(" e ")})` : ""}. Foi unificado em uma tratativa.</p>}
          </Painel>
          <Painel titulo="Cálculo financeiro" sub={`Exposição estimada de ${brl(fin.exposicao)}: cancelamento mais recompra`}>
            <ul className="divide-y divide-linha/70">{conta.map(([k, como, v, n]) => <li key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2.5 first:pt-0 last:pb-0"><span><span className="font-medium">{k}</span> <Selo n={n} /><span className="block text-[13px] text-cinza">{como}</span></span><span className="num font-medium">{brl(v)}</span></li>)}</ul>
          </Painel>
          <Painel titulo="Linha do tempo da exceção">
            <ol className="space-y-3 border-l-2 border-linha pl-4">{linha.map(([d, t, s], i) => <li key={i} className="relative"><i className={`absolute top-1.5 -left-[21px] size-2 rounded-full ring-2 ring-white ${t.startsWith("Exceção") ? "bg-laranja" : t === "Entregue" ? "bg-ok" : "bg-navy"}`} /><span className="num text-[13px] text-cinza">{fmtDia(d)}</span> <span className="font-medium">{t}</span>{s && <span className="text-[13px] text-cinza"> ({s})</span>}</li>)}</ol>
          </Painel>
          <div className="grid gap-5 md:grid-cols-2">
            <Painel titulo="Cliente" sub={p.customer_id}>
              <Campos l={[["Pedidos", int(c.n_pedidos)], ["Receita acumulada", brl(c.receita_acumulada)], ["Ticket médio", brl(fin.ticketMedio)], ["Chance de recompra", pct(fin.probRecompra)], ["Cliente desde", fmtDia(c.data_primeiro_pedido)], ["Contatos em 12 meses", int(c.n_contatos_atendimento)]]} />
              {outros.length > 0 && <div className="mt-4 border-t border-linha pt-3"><p className="text-[13px] font-medium">Outras exceções deste cliente</p><ul className="mt-1 space-y-1 text-[13px]">{outros.map((o) => <li key={o.order_id}><a className="num font-medium text-azul hover:underline" href={linkPedido(o.order_id)}>{o.order_id}</a> <span className="text-cinza">{ROTULO_TIPO[o.tipo_excecao]}, {brl(o.valor)}</span></li>)}</ul></div>}
            </Painel>
            <Painel titulo="Transportadora" sub={`${p.transportadora} para ${p.uf}`}>
              <Campos l={[["SLA contratado", `${p.slaDiasUteis} dias úteis`], ["Frete médio", brl(p.frete)], ["Exceções na rota", int(rota.length)], ["Atrasos reais", int(rota.filter((x) => x.tipo_excecao === "atraso_entrega" && x.atrasoReal > 0).length)], ["Rastreio parado", int(rota.filter((x) => x.tipo_excecao === "rastreio_parado").length)], ["Avarias", int(rota.filter((x) => x.tipo_excecao === "avaria_transporte").length)]]} />
              {rec.transportadoraAlternativa && <p className="mt-4 border-t border-linha pt-3 text-[13px]">Alternativa para reenvio: <strong className="font-semibold">{rec.transportadoraAlternativa.nome}</strong>, {rec.transportadoraAlternativa.sla} dias úteis, {brl(rec.transportadoraAlternativa.frete)}.</p>}
            </Painel>
          </div>
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-6">
          <Painel titulo={plano ? "Plano de tratamento" : "Recomendação das regras"} acao={plano && <span className="text-[12px] text-cinza">{{ agente: "Agente de IA", roteiro: "Roteiro de regras", pessoa: "Registro manual", lote: "Em lote" }[plano.autor]}</span>}>
            <p className="text-lg font-semibold">{ROTULO_ACAO[plano?.decisao ?? rec.acao]}</p>
            {plano ? <>
              <p className="mt-2">{plano.justificativa}</p>
              <p className="mt-2 text-[13px] text-cinza">Custo estimado: {custo(plano.decisao, plano.custoEstimado)}.{plano.requerAprovacao && " Depende de aprovação humana."}</p>
              <div className="mt-4 rounded-md bg-fundo p-3"><p className="flex items-center justify-between text-[12px] text-cinza">Rascunho de mensagem<button type="button" className="inline-flex items-center gap-1 font-medium text-azul" onClick={() => navigator.clipboard?.writeText(plano.mensagem).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); })}>{copiado ? <Check size={13} /> : <Copy size={13} />}{copiado ? "Copiado" : "Copiar"}</button></p><p className="mt-1.5 whitespace-pre-wrap">{plano.mensagem || "Sem mensagem."}</p></div>
              <div className="mt-4 flex flex-wrap gap-2">
                {plano.etapa === "planejado" && <Botao tipo="primario" onClick={() => g.mudarEtapa(id, "em_execucao")}>{plano.requerAprovacao ? "Aprovar e iniciar" : "Iniciar execução"}</Botao>}
                {plano.etapa === "em_execucao" && <Botao tipo="primario" onClick={() => g.mudarEtapa(id, "resolvido")}>Marcar como resolvido</Botao>}
                {plano.etapa === "resolvido" && <Botao onClick={() => g.mudarEtapa(id, "planejado")}>Reabrir</Botao>}
                <Botao onClick={() => g.remover(id)}>Descartar plano</Botao>
              </div>
              <ol className="mt-4 space-y-1 border-t border-linha pt-3 text-[13px]">{plano.historico.map((h, i) => <li key={i}><time className="num text-cinza" dateTime={h.em}>{new Date(h.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</time> {h.texto}</li>)}</ol>
              <p className="mt-3 text-[12px] text-cinza">Simulação: nenhum pedido, pagamento ou mensagem sai deste sistema.</p>
            </> : <>
              <ul className="mt-2 list-disc space-y-1 pl-5">{rec.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
              <p className="mt-3 text-[13px] font-medium">Passos</p><ol className="mt-1 list-decimal space-y-1 pl-5">{rec.passos.map((m) => <li key={m}>{m}</li>)}</ol>
              <p className="mt-3 text-[13px] text-cinza">Custo estimado: {custo(rec.acao, rec.custoEstimado)}. Complexidade {rec.complexidade}.{rec.requerAprovacao && " Exige aprovação."}</p>
            </>}
            {causas.map((x) => <p key={x.id} className="mt-4 rounded-md bg-alerta-claro p-3 text-[13px] text-alerta"><strong className="font-semibold">Parte de um problema recorrente.</strong> {x.titulo}: {int(x.casos)} casos.</p>)}
          </Painel>
          <Painel titulo="Investigação do agente">
            {turno && <div className="mb-4"><Investigacao t={turno} semPergunta /></div>}
            {!turno && <p className="mb-4 text-cinza">O agente consulta os dados, calcula o risco, decide entre as ações permitidas e registra o plano com a mensagem pronta.</p>}
            <div className="flex flex-wrap gap-2">
              <Botao tipo="primario" disabled={ag.ocupado || plano?.etapa === "resolvido"} onClick={() => ag.enviar(pedidoDeInvestigacao(id), id)}><Bot size={15} aria-hidden />{turno || plano ? "Investigar de novo" : "Investigar com o agente"}</Botao>
              {!manual && plano?.etapa !== "resolvido" && <Botao onClick={() => setManual({ acao: plano?.decisao ?? rec.acao, just: "" })}>Decidir manualmente</Botao>}
            </div>
            {manual && <form className="mt-4 space-y-3 border-t border-linha pt-4" onSubmit={(e) => { e.preventDefault(); salvarManual(); }}>
              <label className="block text-[13px] font-medium">Ação<select value={manual.acao} onChange={(e) => setManual({ ...manual, acao: e.target.value as AcaoId })} className="mt-1 min-h-9 w-full rounded-md border border-linha bg-white px-2 font-normal">{rec.permitidas.map((a) => <option key={a} value={a}>{ROTULO_ACAO[a]}</option>)}</select></label>
              <label className="block text-[13px] font-medium">Justificativa<textarea value={manual.just} onChange={(e) => setManual({ ...manual, just: e.target.value })} rows={3} required className="mt-1 w-full rounded-md border border-linha p-2 font-normal" /></label>
              {erro && <p role="alert" className="text-[13px] text-critico">{erro}</p>}
              <div className="flex gap-2"><Botao tipo="primario" type="submit">Registrar plano</Botao><Botao onClick={() => { setManual(null); setErro(""); }}>Cancelar</Botao></div>
            </form>}
          </Painel>
        </aside>
      </div>
    </div>
  );
}
