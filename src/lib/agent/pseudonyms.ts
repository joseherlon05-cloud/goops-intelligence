import type { Pedido } from "../engine/types";

/**
 * Troca IDs reais de pedido e cliente por apelidos (PED-12, CLI-7) em tudo que sai do navegador
 * rumo ao provedor do modelo, e desfaz a troca em tudo que volta.
 */
export class Pseudonimos {
  private ida = new Map<string, string>();
  private volta = new Map<string, string>();
  private cidades: RegExp | null = null;
  constructor(pedidos: Pick<Pedido, "order_id" | "customer_id" | "cidade">[]) {
    const nomes = [...new Set(pedidos.map((p) => p.cidade).filter(Boolean))].sort((a, b) => b.length - a.length).map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (nomes.length) this.cidades = new RegExp(`(?<![\\p{L}\\d])(?:${nomes.join("|")})(?![\\p{L}\\d])`, "gu");
    const clientes = new Set<string>();
    pedidos.forEach((p, i) => {
      this.liga(p.order_id, `PED-${i + 1}`);
      if (!clientes.has(p.customer_id)) { clientes.add(p.customer_id); this.liga(p.customer_id, `CLI-${clientes.size}`); }
    });
  }
  private liga(real: string, apelido: string) {
    this.ida.set(real.toUpperCase(), apelido);
    this.volta.set(apelido, real);
  }
  ocultar = (t: string) => t.replace(/[A-Za-z0-9_]+/g, (x) => this.ida.get(x.toUpperCase()) ?? x);
  /** Para o texto digitado pela pessoa: além dos IDs, retira o nome de cidades da base. */
  ocultarPergunta = (t: string) => this.ocultar(this.cidades ? t.replace(this.cidades, "[cidade]") : t);
  revelar = (t: string) => t.replace(/\b(PED|CLI)[-\u2010\u2011\u2013 ]?(\d+)\b/gi, (x, a, n) => this.volta.get(`${a.toUpperCase()}-${n}`) ?? x);
}
