export const CHAVE_CARRINHO_CLIENTE = "altis-carrinho-cliente";
export const EVENTO_CARRINHO_CLIENTE = "altis-carrinho-alterado";

export type ItensCarrinhoCliente = Record<string, number>;

export function lerCarrinhoCliente(): ItensCarrinhoCliente {
  try {
    const valor: unknown = JSON.parse(window.localStorage.getItem(CHAVE_CARRINHO_CLIENTE) ?? "{}");
    if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
    return Object.fromEntries(Object.entries(valor).filter(([, quantidade]) => Number.isInteger(quantidade) && Number(quantidade) > 0));
  } catch {
    return {};
  }
}

export function salvarCarrinhoCliente(itens: ItensCarrinhoCliente) {
  window.localStorage.setItem(CHAVE_CARRINHO_CLIENTE, JSON.stringify(itens));
  window.dispatchEvent(new Event(EVENTO_CARRINHO_CLIENTE));
}
