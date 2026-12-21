/**
 * Cotação de frete — SIMULAÇÃO.
 *
 * PONTO DE INTEGRAÇÃO (Fase 4): trocar o corpo de `cotarFrete` pela chamada ao
 * agregador escolhido (ex.: Frenet), mantendo a mesma assinatura. A tela e o
 * pedido não mudam. Os valores abaixo são fictícios e determinísticos, só para
 * a tela funcionar de ponta a ponta.
 */
export interface OpcaoFrete {
  servico: "rodoviario" | "expresso";
  nome: string;
  precoCentavos: number;
  prazoDias: number;
}

export function cotarFrete(cepOrigem: string, cepDestino: string, pesoGramas: number): OpcaoFrete[] {
  const mesmaRegiao = cepOrigem[0] === cepDestino[0];
  const kg = Math.max(1, Math.ceil(pesoGramas / 1000));
  const base = mesmaRegiao ? 2500 : 5500;
  return [
    { servico: "rodoviario", nome: "Transportadora A · rodoviário", precoCentavos: base + kg * 180, prazoDias: mesmaRegiao ? 3 : 7 },
    { servico: "expresso", nome: "Transportadora B · expresso", precoCentavos: Math.round((base + kg * 180) * 1.9), prazoDias: mesmaRegiao ? 1 : 3 },
  ];
}
