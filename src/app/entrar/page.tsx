import Link from "next/link";
import { BotoesEntrar } from "@/components/BotoesEntrar";

export const dynamic = "force-dynamic";

export default function Entrar() {
  const devLigado = process.env.ALLOW_DEV_LOGIN === "true";
  return (
    <main style={{ minHeight: "100vh", background: "var(--navy)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div className="card" style={{ maxWidth: 460, width: "100%", display: "flex", flexDirection: "column", gap: 20 }}>
        <Link href="/" className="logo" style={{ color: "var(--navy)" }}>ALTIS <span style={{ color: "var(--azul)" }}>PHARMA</span></Link>
        <h1 style={{ margin: 0, fontSize: 26 }}>Entrar</h1>
        {devLigado ? (
          <>
            <div className="aviso-demo" style={{ textAlign: "left", borderRadius: 10 }}>
              Login de teste: escolha um usuário de demonstração. Será substituído por e-mail, senha e verificação em duas etapas.
            </div>
            <BotoesEntrar />
          </>
        ) : (
          <p className="muted">O login com e-mail e senha ainda está em desenvolvimento.</p>
        )}
      </div>
    </main>
  );
}
