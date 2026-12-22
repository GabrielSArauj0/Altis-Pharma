"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { enviar } from "@/lib/rotulos";

type Usuario = { usuarioId: string; email: string; perfil: "superadmin" | "interno" | "tecnico"; ativo: boolean };

export function GerenciarUsuariosInternos({ usuarios, meuId }: { usuarios: Usuario[]; meuId: string }) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function enviarFormulario(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErro(""); setOcupado(true);
    const form = e.currentTarget;
    try { await enviar("/api/admin/usuarios", Object.fromEntries(new FormData(form))); form.reset(); router.refresh(); }
    catch (err) { setErro((err as Error).message); }
    finally { setOcupado(false); }
  }
  async function revogar(usuarioId: string) {
    setErro(""); setOcupado(true);
    try { await enviar("/api/admin/usuarios", { usuarioId }, {}, "DELETE"); router.refresh(); }
    catch (err) { setErro((err as Error).message); }
    finally { setOcupado(false); }
  }
  return <div style={{ display: "grid", gap: 14 }}>
    <form onSubmit={enviarFormulario} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}>
      <label className="campo" style={{ flex: "2 1 240px" }}>E-mail da pessoa<input name="email" type="email" required placeholder="pessoa@empresa.com" /></label>
      <label className="campo" style={{ flex: "1 1 150px" }}>Acesso<select name="perfil" defaultValue="interno"><option value="interno">Administrador interno</option><option value="tecnico">Técnico</option></select></label>
      <button className="btn btn-verde" disabled={ocupado} type="submit">Conceder acesso</button>
    </form>
    <p className="muted" style={{ margin: 0, fontSize: 13 }}>A pessoa poderá entrar com a mesma conta Google desse e-mail. Administradores internos podem operar cadastros, pedidos, estoque e ofertas. Só o superadmin pode gerenciar acessos.</p>
    {erro && <div role="alert" className="erro">{erro}</div>}
    <div style={{ display: "grid", gap: 8 }}>{usuarios.map((u) => <div key={u.usuarioId} className="linha-produto" style={{ gap: 12 }}>
      <div style={{ flex: 1, minWidth: 160 }}><strong>{u.email}</strong><div className="muted" style={{ fontSize: 13 }}>{u.perfil === "superadmin" ? "Superadmin" : u.perfil === "tecnico" ? "Técnico" : "Administrador interno"} · {u.ativo ? "ativo" : "revogado"}</div></div>
      {u.ativo && u.perfil !== "superadmin" && u.usuarioId !== meuId && <button className="btn btn-secundario" disabled={ocupado} onClick={() => revogar(u.usuarioId)} type="button">Revogar acesso</button>}
    </div>)}</div>
  </div>;
}
