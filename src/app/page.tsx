import { HomeVitrine, type ItemVitrine } from "@/components/HomeVitrine";
import { listarVitrinePublica, listarCatalogoCliente } from "@/server/catalogo/catalogo";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { linkWhatsApp, numeroWhatsAppAltis } from "@/server/pedidos/whatsapp";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [catalogo, ctx] = await Promise.all([listarVitrinePublica(), obterContextoOpcional()]);
  const precos = ctx?.tipo === "cliente" ? await listarCatalogoCliente(ctx) : [];
  const precosPorId = new Map(precos.map((p) => [p.id, p]));
  const produtos: ItemVitrine[] = catalogo.produtos.map((p) => {
    const comercial = precosPorId.get(p.id);
    return { ...p, ...(comercial ? { precoCentavos: comercial.precoCentavos, precoTabelaCentavos: comercial.precoTabelaCentavos, oferta: comercial.oferta } : {}) };
  });
  const contaHref = ctx?.tipo === "interno" ? "/admin" : ctx?.tipo === "cliente" ? "/portal" : "/entrar";
  const numeroSuporte = numeroWhatsAppAltis() ?? "5585998279694";
  const suporteHref = linkWhatsApp(numeroSuporte, "Olá! Preciso de suporte com a Altis Pharma.");
  return <HomeVitrine produtos={produtos} categorias={catalogo.categorias} contaHref={contaHref} suporteHref={suporteHref} mostrarCarrinho={ctx?.tipo === "cliente"} />;
}
