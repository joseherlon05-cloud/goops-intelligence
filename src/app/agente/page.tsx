"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";
import { useAgente, pedidoDeInvestigacao } from "@/lib/ui/agente";
import { useGoops } from "@/lib/ui/store";
import { Botao, Cabecalho } from "@/components/ui";
import { Investigacao } from "@/components/Investigacao";

export default function Agente() {
  const { turnos, ocupado, modelo, lote, enviar, tratarFila, parar, limpar } = useAgente();
  const { itens, planos, pre } = useGoops();
  const [q, setQ] = useState(""), fim = useRef<HTMLDivElement>(null);
  const eventos = turnos.reduce((s, t) => s + t.eventos.length, 0);
  useEffect(() => { if (turnos.length) fim.current?.scrollIntoView({ block: "end" }); }, [eventos, turnos.length]);
  const proximo = itens.find((p) => p.via === "humana" && !planos.has(p.order_id));
  const mandar = (t: string) => {
    if (!t.trim() || ocupado) return;
    setQ("");
    const id = t.split(/[^A-Za-z0-9_]+/).map((x) => x.toUpperCase()).find((x) => itens.some((p) => p.order_id === x));
    enviar(t.trim(), /investig|trat|resolv|recomend/i.test(t) ? id : undefined);
  };
  const porAgente = [...planos.values()].filter((p) => p.autor === "agente" || p.autor === "roteiro").length;
  const exemplos = [
    ...(proximo ? [pedidoDeInvestigacao(proximo.order_id)] : []), "Quais pedidos apresentam maior risco financeiro?", "Identifique padrões nas falhas de personalização.", "Quais transportadoras concentram mais exceções?",
  ];
  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <Cabecalho titulo="Agente de IA" acao={turnos.length > 0 && !ocupado && <Botao onClick={limpar}>Nova conversa</Botao>}>
        Investiga pedidos com as ferramentas do sistema, decide dentro das regras de negócio e registra o plano com a mensagem pronta.
      </Cabecalho>
      <div className="mb-6 grid gap-px overflow-hidden rounded-lg border border-linha bg-linha sm:grid-cols-3">
        <div className="bg-white p-4"><p className="text-[12px] text-cinza">Modo</p><p className="font-medium">{modelo === null ? "Verificando…" : modelo.disponivel ? "Modelo de linguagem ativo" : "Roteiro de regras"}</p><p className="text-[12px] text-cinza">{modelo?.disponivel ? modelo.modelo : modelo && "Sem chave no servidor: usa as mesmas ferramentas, sem raciocínio do modelo"}</p></div>
        <div className="bg-white p-4"><p className="text-[12px] text-cinza">Planos registrados</p><p className="font-medium">{porAgente}</p><p className="text-[12px] text-cinza">{Math.round((porAgente * pre.base.params.minutosPorTratativa) / 6) / 10} h de tratativa preparadas para revisão</p></div>
        <div className="flex flex-col justify-between gap-2 bg-white p-4"><p className="text-[12px] text-cinza">Trabalhar a fila</p><Botao tipo="primario" disabled={ocupado || !proximo} onClick={() => tratarFila(3)}>{lote ? `Tratando ${lote.feitos + 1} de ${lote.total}` : "Tratar os próximos 3"}</Botao></div>
      </div>

      {turnos.length === 0 ? (
        <ul className="space-y-2">{exemplos.map((e) => <li key={e}><button type="button" disabled={ocupado} onClick={() => mandar(e)} className="w-full rounded-lg border border-linha bg-white p-3.5 text-left transition-colors hover:border-serie hover:bg-azul-claro/40">{e}</button></li>)}</ul>
      ) : <div className="space-y-8" aria-live="polite">{turnos.map((t) => <Investigacao key={t.id} t={t} />)}</div>}

      <form onSubmit={(e) => { e.preventDefault(); mandar(q); }} className="sticky bottom-16 mt-6 bg-fundo pb-3 lg:bottom-0 lg:pb-6">
        <div className="flex items-end gap-2 rounded-xl border border-linha bg-white p-2 shadow-sm focus-within:border-serie">
          <label className="min-w-0 flex-1"><span className="sr-only">Pergunta ao agente</span>
            <textarea rows={1} value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); mandar(q); } }} placeholder="Peça uma investigação ou faça uma pergunta sobre a operação" className="field-sizing-content max-h-40 w-full resize-none px-2 py-1.5 outline-none!" /></label>
          {ocupado ? <Botao onClick={parar} aria-label="Interromper" className="w-9 px-0!"><Square size={14} /></Botao> : <Botao tipo="primario" type="submit" disabled={!q.trim()} aria-label="Enviar" className="w-9 px-0!"><ArrowUp size={16} /></Botao>}
        </div>
      </form>
      <div ref={fim} />
    </div>
  );
}
