"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ErroModelo, executarAgente, type Evento, type Mensagem } from "../agent/loop";
import { Pseudonimos } from "../agent/pseudonyms";
import { executarRoteiro } from "../agent/scripted";
import { useGoops } from "./store";

export interface Turno { id: number; pergunta: string; pedidoId?: string; eventos: Evento[]; modo: "modelo" | "roteiro"; fim: boolean }
interface Ag {
  turnos: Turno[]; ocupado: boolean; modelo: { disponivel: boolean; modelo: string } | null; lote: { feitos: number; total: number } | null;
  enviar(pergunta: string, pedidoId?: string): Promise<void>; tratarFila(n: number): Promise<void>; parar(): void; limpar(): void;
}
const Ctx = createContext<Ag | null>(null);
export const useAgente = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAgente fora do provedor");
  return c;
};
export const pedidoDeInvestigacao = (id: string) => `Investigue o pedido ${id}, recomende a melhor solução e registre o plano de tratamento.`;

export function AgenteProvider({ children }: { children: React.ReactNode }) {
  const g = useGoops();
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [lote, setLote] = useState<Ag["lote"]>(null);
  const [modelo, setModelo] = useState<Ag["modelo"]>(null);
  const historico = useRef<Mensagem[]>([]);
  const controle = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const nomes = useMemo(() => new Pseudonimos(g.pre.pedidos), [g.pre]);

  useEffect(() => {
    fetch("/api/agent").then((r) => r.json()).then(setModelo).catch(() => setModelo({ disponivel: false, modelo: "" }));
    return () => controle.current?.abort();
  }, []);

  const rodar = useCallback(async (pergunta: string, sinal: AbortSignal, pedidoId?: string) => {
    const id = ++seq.current, eventos: Evento[] = [];
    const comModelo = modelo?.disponivel ?? false;
    const muda = (p: Partial<Turno>) => { if (!sinal.aborted || p.fim) setTurnos((l) => l.map((t) => (t.id === id ? { ...t, ...p } : t))); };
    const aoEvento = (e: Evento) => { eventos.push(e); muda({ eventos: [...eventos] }); };
    setTurnos((l) => [...l, { id, pergunta, pedidoId, eventos: [], modo: comModelo ? "modelo" : "roteiro", fim: false }]);
    try {
      if (!comModelo) return executarRoteiro(pergunta, g.ambiente("roteiro"), aoEvento);
      await executarAgente({ pergunta, historico: pedidoId ? [] : historico.current, amb: g.ambiente("agente"), nomes, sinal, aoEvento });
      const fim = eventos.at(-1);
      // Só o texto segue para o próximo turno: reenviar o resultado das ferramentas gastaria o limite à toa.
      if (fim?.tipo === "resposta") historico.current = [...historico.current, { role: "user" as const, content: nomes.ocultarPergunta(pergunta) }, { role: "assistant" as const, content: nomes.ocultar(fim.texto) }].slice(-6);
    } catch (e) {
      if (sinal.aborted) return aoEvento({ tipo: "aviso", texto: "Interrompido." });
      const motivo = e instanceof ErroModelo ? e.message : "Falha de conexão.";
      if (eventos.some((x) => x.tipo === "ferramenta" && x.nome === "registrar_plano_de_tratamento" && x.saida.registrado))
        return aoEvento({ tipo: "aviso", texto: `${motivo} O plano já tinha sido registrado; só o resumo final não foi escrito.` });
      aoEvento({ tipo: "aviso", texto: `${motivo} Continuando com o roteiro de regras, sem o modelo de linguagem.` });
      muda({ modo: "roteiro" });
      executarRoteiro(pergunta, g.ambiente("roteiro"), aoEvento);
    } finally { muda({ fim: true, eventos: [...eventos] }); }
  }, [g, modelo, nomes]);

  const comecar = useCallback(async (f: (s: AbortSignal) => Promise<unknown>) => {
    if (controle.current) return;
    const c = (controle.current = new AbortController());
    setOcupado(true);
    try { await f(c.signal); } finally { controle.current = null; setOcupado(false); setLote(null); }
  }, []);

  const valor = useMemo<Ag>(() => ({
    turnos, ocupado, modelo, lote,
    enviar: (q, pedidoId) => comecar((s) => rodar(q, s, pedidoId)),
    tratarFila: (n) => comecar(async (s) => {
      const alvo = g.itens.filter((p) => p.via === "humana" && !g.planos.has(p.order_id)).slice(0, n);
      for (let i = 0; i < alvo.length && !s.aborted; i++) {
        setLote({ feitos: i, total: alvo.length });
        await rodar(pedidoDeInvestigacao(alvo[i].order_id), s, alvo[i].order_id);
      }
    }),
    parar: () => controle.current?.abort(),
    limpar: () => { historico.current = []; setTurnos([]); },
  }), [turnos, ocupado, modelo, lote, comecar, rodar, g]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
