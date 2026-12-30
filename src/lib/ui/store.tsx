"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { AmbienteAgente, NovoPlano, Plano } from "../agent/tools";
import { mensagemPadrao } from "../agent/scripted";
import { gerarDemo } from "../demo/generate";
import { fila, preparar, resumo, type Preparado, type Resumo } from "../engine";
import { montarBase } from "../engine/dataset";
import { PESOS_PADRAO } from "../engine/params";
import { simular } from "../engine/simulation";
import type { BaseDados, PedidoPriorizado, Pesos } from "../engine/types";
import { lerArquivos } from "./arquivos";

interface Goops {
  pre: Preparado; itens: PedidoPriorizado[]; porId: Map<string, PedidoPriorizado>; resumo: Resumo; sim: ReturnType<typeof simular>;
  pesos: Pesos; setPesos(p: Pesos): void;
  planos: Map<string, Plano>; resolvidos: number;
  registrar(p: NovoPlano): void; mudarEtapa(id: string, e: Plano["etapa"]): void; remover(id: string): void; registrarLote(): number;
  carregar(f: File[]): Promise<void>; usarDemo(): void;
  ambiente(autor: Plano["autor"]): AmbienteAgente;
}
const Ctx = createContext<Goops | null>(null);
export const useGoops = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useGoops fora do provedor");
  return c;
};

const CHAVE_BASE = "goops:base:2";
const chavePlanos = (b: BaseDados) => `goops:planos:${b.origem}:${b.pedidos.length}:${b.dataReferencia}`;
/**
 * Planos sobre dados reais ficam no sessionStorage e somem ao fechar a aba, como a própria base.
 * Só os da demonstração, que é fictícia, permanecem entre visitas.
 */
const cofre = (b: BaseDados) => (b.origem === "demo" ? localStorage : sessionStorage);
const ETAPA = { planejado: "Plano reaberto", em_execucao: "Execução iniciada", resolvido: "Marcado como resolvido" } as const;

export function baixarArquivo(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function baseInicial(): Promise<BaseDados> {
  try {
    const s = sessionStorage.getItem(CHAVE_BASE);
    if (s) return JSON.parse(s);
  } catch { /* armazenamento bloqueado ou corrompido: segue para a próxima fonte */ }
  if (process.env.NODE_ENV === "development") {
    const r = await fetch("/api/dataset").catch(() => null);
    if (r?.ok) return montarBase(await r.json(), "local", "Arquivos locais do case");
  }
  return gerarDemo();
}

export function GoopsProvider({ children }: { children: React.ReactNode }) {
  const [base, setBase] = useState<BaseDados | null>(null);
  const [falha, setFalha] = useState("");
  useEffect(() => { baseInicial().then(setBase, (e) => { setFalha(e.message); setBase(gerarDemo()); }); }, []);
  if (!base) return <div className="grid min-h-dvh place-items-center text-cinza" role="status">Calculando a fila…</div>;
  return (
    <>
      {falha && <p role="alert" className="bg-critico-claro px-4 py-2 text-critico">Não foi possível ler os arquivos locais: {falha}. Mostrando a demonstração.</p>}
      <ComBase key={chavePlanos(base)} base={base} setBase={setBase}>{children}</ComBase>
    </>
  );
}

function ComBase({ base, setBase, children }: { base: BaseDados; setBase(b: BaseDados): void; children: React.ReactNode }) {
  const [pesos, setPesos] = useState(PESOS_PADRAO);
  const [planos, setPlanos] = useState<Map<string, Plano>>(() => {
    try { return new Map(JSON.parse(cofre(base).getItem(chavePlanos(base)) ?? "[]")); } catch { return new Map(); }
  });
  // Espelho síncrono: o agente registra e relê planos dentro do mesmo turno, antes do próximo render.
  const espelho = useRef(planos);
  const gravar = useCallback((m: Map<string, Plano>) => {
    espelho.current = m;
    setPlanos(m);
    try { cofre(base).setItem(chavePlanos(base), JSON.stringify([...m])); } catch { /* sem espaço: os planos valem só nesta aba */ }
  }, [base]);

  const pre = useMemo(() => preparar(base), [base]);
  const itens = useMemo(() => fila(pre, pesos), [pre, pesos]);
  const sim = useMemo(() => simular(base, pre.pedidos, pesos), [base, pre, pesos]);
  const porId = useMemo(() => new Map(itens.map((p) => [p.order_id, p])), [itens]);
  const res = useMemo(() => resumo(itens, base.params), [itens, base]);

  const valor = useMemo<Goops>(() => {
    const nota = (texto: string) => ({ em: new Date().toISOString(), texto });
    const registrar = (p: NovoPlano) => {
      const antes = espelho.current.get(p.order_id);
      gravar(new Map(espelho.current).set(p.order_id, { ...p, etapa: "planejado", historico: [...(antes?.historico ?? []), nota(antes ? "Plano revisado" : "Plano registrado")] }));
    };
    const registrarLote = () => {
      const m = new Map(espelho.current);
      const novos = itens.filter((p) => p.via === "lote" && !m.has(p.order_id));
      for (const p of novos) m.set(p.order_id, {
        order_id: p.order_id, decisao: p.rec.acao, justificativa: p.rec.motivos.join(" "), mensagem: mensagemPadrao(p, p.rec.acao), autor: "lote",
        custoEstimado: 0, requerAprovacao: false, etapa: "planejado", historico: [nota("Encaminhado para comunicação em lote")],
      });
      if (novos.length) gravar(m);
      return novos.length;
    };
    return {
      pre, itens, porId, resumo: res, sim, pesos, setPesos, planos, resolvidos: [...planos.values()].filter((p) => p.etapa === "resolvido").length,
      registrar, registrarLote,
      mudarEtapa(id, etapa) {
        const p = espelho.current.get(id);
        if (p) gravar(new Map(espelho.current).set(id, { ...p, etapa, historico: [...p.historico, nota(ETAPA[etapa])] }));
      },
      remover(id) { const m = new Map(espelho.current); m.delete(id); gravar(m); },
      async carregar(f) {
        const b = await lerArquivos(f);
        try { sessionStorage.setItem(CHAVE_BASE, JSON.stringify(b)); } catch { /* sem espaço: será preciso recarregar o arquivo */ }
        setBase(b);
      },
      usarDemo() { try { sessionStorage.removeItem(CHAVE_BASE); } catch { /* nada a limpar */ } setBase(gerarDemo()); },
      ambiente: (autor) => ({ itens, porId, pre, resumo: res, simulacao: sim, plano: (id) => espelho.current.get(id), registrar, registrarLote, baixar: baixarArquivo, autor }),
    };
  }, [pre, itens, porId, res, sim, pesos, planos, gravar, setBase]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
