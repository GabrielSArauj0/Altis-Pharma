import Link from "next/link";
import { redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { listarUsuariosInternos } from "@/server/admin/usuarios-internos";
import { GerenciarUsuariosInternos } from "@/components/admin/GerenciarUsuariosInternos";
import { MenuLateral } from "@/components/MenuLateral";

export const dynamic = "force-dynamic";

export default async function UsuariosAdmin() {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "interno") redirect("/portal");
  if (!ctx.permissoes.has("usuario.administrar")) redirect("/admin");
  const usuarios = await listarUsuariosInternos(ctx);
  return <div className="app">
    <MenuLateral subtitulo="PAINEL INTERNO" itens={[
      { rotulo: "Visão geral", href: "/admin" }, { rotulo: "Clientes aprovados", href: "/admin/clientes" },
      { rotulo: "Usuários e acessos", href: "/admin/usuarios", atual: true },
    ]} rodape={<div style={{ color: "#fff", fontWeight: 600 }}>Equipe Altis</div>} />
    <main className="conteudo">
      <header className="page-cabecalho"><div><span className="page-eyebrow">CONTROLE DE ACESSO</span><h1>Usuários administrativos</h1><p>Conceda acesso ao painel para outras contas Google e revogue quando necessário.</p></div><Link className="btn btn-secundario" href="/admin">Voltar ao painel</Link></header>
      <section className="card"><GerenciarUsuariosInternos usuarios={usuarios} meuId={ctx.usuarioId} /></section>
    </main>
  </div>;
}
