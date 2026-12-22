import Link from "next/link";
import { LoginGoogle } from "@/components/LoginGoogle";

export const dynamic = "force-dynamic";

export default function Entrar() {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Link href="/" className="auth-logo">ALTIS<span>PHARMA</span></Link>
        <div><span className="page-eyebrow">PORTAL EMPRESARIAL</span><h1 style={{ marginTop: 5 }}>Entrar</h1><p className="muted" style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.5 }}>Acesse sua conta Altis com o Google para acompanhar catálogo e pedidos.</p></div>
        <LoginGoogle />
        <Link href="/#cadastro" style={{ fontSize: 13, textDecoration: "none" }}>Ainda não tem acesso? Solicite seu cadastro →</Link>
      </div>
    </main>
  );
}
