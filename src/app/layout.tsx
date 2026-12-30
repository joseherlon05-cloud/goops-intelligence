import type { Metadata, Viewport } from "next";
import "@fontsource-variable/ibm-plex-sans";
import "./globals.css";
import { Shell } from "@/components/Shell";
import { GoopsProvider } from "@/lib/ui/store";
import { AgenteProvider } from "@/lib/ui/agente";

export const metadata: Metadata = {
  title: { default: "GoOps Intelligence", template: "%s · GoOps Intelligence" },
  description: "Central de priorização e tratamento de exceções operacionais, com agente de IA.",
  robots: { index: false },
};
export const viewport: Viewport = { themeColor: "#0c1d3a" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <GoopsProvider><AgenteProvider><Shell>{children}</Shell></AgenteProvider></GoopsProvider>
      </body>
    </html>
  );
}
