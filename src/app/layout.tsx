import type { ReactNode } from "react";

export const metadata = {
  title: "Altis Pharma — Distribuição inteligente",
  description: "Plataforma B2B da Altis Pharma",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, fontFamily: "Inter, system-ui, sans-serif", color: "#091426" }}>{children}</body>
    </html>
  );
}
