import { useSyncExternalStore } from "react";

/**
 * O ID do pedido vai depois do "#". Essa parte do endereço fica no navegador: não entra na
 * requisição, então não chega ao servidor nem aos registros de acesso.
 */
export const linkPedido = (id: string) => `/pedido#${encodeURIComponent(id)}`;

const assinar = (f: () => void) => {
  window.addEventListener("hashchange", f);
  window.addEventListener("popstate", f);
  return () => { window.removeEventListener("hashchange", f); window.removeEventListener("popstate", f); };
};
export const useFragmento = () => useSyncExternalStore(assinar, () => window.location.hash.slice(1), () => "");
