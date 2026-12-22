import Link from "next/link";
import { redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { listarEmpresasClienteAdmin } from "@/server/admin/catalogo-cliente";
import { MenuLateral } from "@/components/MenuLateral";

export const dynamic = "force-dynamic";

export default async function ClientesAdmin() {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "interno") redirect("/portal");
  const clientes = await listarEmpresasClienteAdmin(ctx);
  return <div className="app">
    <MenuLateral subtitulo="PAINEL INTERNO" itens={[
      { rotulo: "Visão geral", href: "/admin" }, { rotulo: "Cadastros de clientes", href: "/admin#cadastros" },
      { rotulo: "Clientes aprovados", href: "/admin/clientes", atual: true },
      ...(ctx.permissoes.has("usuario.administrar") ? [{ rotulo: "Usuários e acessos", href: "/admin/usuarios" }] : []),
    ]} rodape={<div style={{ color: "#fff", fontWeight: 600 }}>Equipe Altis</div>} />
    <main className="conteudo">
      <header className="page-cabecalho"><div><span className="page-eyebrow">GESTÃO DE CLIENTES</span><h1>Clientes aprovados</h1><p>Abra uma prévia do catálogo com os preços e a disponibilidade de cada empresa.</p></div><Link className="btn btn-secundario" href="/admin">Voltar ao painel</Link></header>
      <section className="card" style={{ display: "grid", gap: 12 }}>
        {clientes.length === 0 && <div className="empty-state"><span className="empty-state-icon">i</span><span>Nenhum cliente aprovado encontrado.</span></div>}
        {clientes.map((cliente) => <div key={cliente.id} className="linha-produto" style={{ gap: 16 }}>
          <div style={{ flex: 1, minWidth: 180 }}><strong>{cliente.razaoSocial}</strong><div className="muted" style={{ fontSize: 13 }}>{cliente.email ?? "Sem e-mail comercial"}</div></div>
          <span className="chip">Aprovado</span>
          <Link className="btn btn-verde" href={`/admin/clientes/${cliente.id}/catalogo`}>Ver catálogo</Link>
        </div>)}
      </section>
    </main>
  </div>;
}
