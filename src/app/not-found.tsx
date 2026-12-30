import Link from "next/link";
export default function NaoEncontrada() {
  return <div className="py-24 text-center"><h1 className="text-xl font-semibold">Página não encontrada</h1><Link href="/" className="mt-3 inline-block font-medium text-azul hover:underline">Ir para a visão geral</Link></div>;
}
