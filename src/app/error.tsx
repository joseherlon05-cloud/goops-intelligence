"use client";
export default function Erro({ reset }: { reset: () => void }) {
  return <div role="alert" className="py-24 text-center"><h1 className="text-xl font-semibold">Algo falhou nesta tela</h1><p className="mt-1 text-cinza">Seus planos continuam salvos neste navegador.</p><button type="button" onClick={reset} className="mt-4 rounded-md bg-azul px-4 py-2 font-medium text-white">Tentar de novo</button></div>;
}
