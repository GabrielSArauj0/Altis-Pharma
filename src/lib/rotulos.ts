/** Rótulos e cores de status, usados no navegador e no servidor. */
export const STATUS_PEDIDO: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  rascunho: { rotulo: "Rascunho", fundo: "#eef2f8", cor: "#24324a" },
  aguardando_aprovacao: { rotulo: "Aguardando aprovação", fundo: "#fff1d6", cor: "#7a4a00" },
  aguardando_pagamento: { rotulo: "Aguardando pagamento", fundo: "#eef2f8", cor: "#24324a" },
  confirmado: { rotulo: "Confirmado", fundo: "#e8edff", cor: "#2a3fb0" },
  em_separacao: { rotulo: "Em separação", fundo: "#e8edff", cor: "#2a3fb0" },
  faturado: { rotulo: "Faturado", fundo: "#e0fbf8", cor: "#00574f" },
  despachado: { rotulo: "Despachado", fundo: "#e0fbf8", cor: "#00574f" },
  entregue: { rotulo: "Entregue", fundo: "#effbd0", cor: "#3a4a00" },
  cancelado: { rotulo: "Cancelado", fundo: "#fde8e6", cor: "#9a1d12" },
  devolvido: { rotulo: "Devolvido", fundo: "#fde8e6", cor: "#9a1d12" },
};

export const STATUS_CADASTRO: Record<string, { rotulo: string; fundo: string; cor: string }> = {
  recebido: { rotulo: "Recebido", fundo: "#eef2f8", cor: "#24324a" },
  em_analise: { rotulo: "Em análise", fundo: "#e8edff", cor: "#2a3fb0" },
  pendente_documentos: { rotulo: "Pendente de documentos", fundo: "#fff1d6", cor: "#7a4a00" },
  aprovado: { rotulo: "Aprovado", fundo: "#effbd0", cor: "#2f4a00" },
  reprovado: { rotulo: "Reprovado", fundo: "#fde8e6", cor: "#9a1d12" },
};

// Depois do Pix confirmado, só a Altis cancela (envolve estorno).
export const PODE_CANCELAR_CLIENTE = new Set(["aguardando_aprovacao", "aguardando_pagamento"]);

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });

export const formatarCnpj = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
export const formatarCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

/** Chamada JSON às rotas da API, devolvendo a mensagem de erro do servidor. */
export async function enviar<T = unknown>(url: string, corpo: unknown, cabecalhos: Record<string, string> = {}, method = "POST"): Promise<T> {
  const r = await fetch(url, { method, headers: { "content-type": "application/json", ...cabecalhos }, body: JSON.stringify(corpo) });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((json as { erro?: string }).erro ?? "Não foi possível concluir. Tente de novo.");
  return json as T;
}
