export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Valores grandes sem centavos; a precisão completa fica nas tabelas e no detalhe do pedido. */
export const brl0 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const int = (v: number) => Math.round(v).toLocaleString("pt-BR");
export const pct = (v: number, casas = 0) => v.toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: casas, maximumFractionDigits: casas });
export const plural = (n: number, s: string, p: string) => `${int(n)} ${n === 1 ? s : p}`;
