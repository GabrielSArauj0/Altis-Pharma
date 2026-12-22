"use client";

import { useRef, useState } from "react";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const estados = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export function FormCadastro() {
  const [protocolo, setProtocolo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [emailGoogle, setEmailGoogle] = useState<string | null>(null);
  const [entrandoGoogle, setEntrandoGoogle] = useState(false);
  const popupEmAndamento = useRef(false);

  async function entrarComGoogle() {
    if (popupEmAndamento.current) return;
    popupEmAndamento.current = true;
    setEntrandoGoogle(true);
    setErro(null);
    try {
      const [{ getApps, initializeApp }, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
      ]);
      if (!firebaseConfig.apiKey || !firebaseConfig.authDomain || !firebaseConfig.projectId || !firebaseConfig.appId) {
        throw new Error("A configuração do Firebase está incompleta.");
      }
      const app = getApps().length ? getApps()[0]! : initializeApp(firebaseConfig);
      const resultado = await signInWithPopup(getAuth(app), new GoogleAuthProvider());
      setToken(await resultado.user.getIdToken());
      setEmailGoogle(resultado.user.email ?? null);
    } catch (e) {
      const erro = e as Error & { code?: string };
      setErro(erro.code === "auth/cancelled-popup-request"
        ? "O login do Google já está em andamento em outra janela. Feche a janela anterior e tente novamente."
        : erro.code === "auth/popup-closed-by-user"
          ? "A janela de login foi fechada antes da conclusão. Tente novamente."
          : erro.message || "Não foi possível entrar com Google.");
    } finally {
      popupEmAndamento.current = false;
      setEntrandoGoogle(false);
    }
  }

  if (protocolo) {
    return (
      <div role="status" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 26 }}>Solicitação recebida</h3>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          Protocolo <strong style={{ color: "var(--navy)" }}>{protocolo}</strong>. A equipe Altis vai analisar e responder por e-mail.
        </p>
        <button type="button" className="btn btn-contorno" style={{ alignSelf: "start" }} onClick={() => setProtocolo(null)}>
          Nova solicitação
        </button>
      </div>
    );
  }

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 18 }}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErro(null);
        setEnviando(true);
        try {
          f.set("firebaseToken", token ?? "");
          const resposta = await fetch("/api/cadastro", { method: "POST", body: f });
          const r = await resposta.json() as { protocolo?: string; erro?: string };
          if (!resposta.ok) throw new Error(r.erro ?? "Não foi possível enviar o cadastro.");
          if (!r.protocolo) throw new Error("Não recebemos a confirmação do cadastro.");
          setProtocolo(r.protocolo);
        } catch (err) {
          setErro((err as Error).message);
        } finally {
          setEnviando(false);
        }
      }}
    >
      {!token ? <>
        <h3 style={{ margin: 0, fontSize: 22 }}>Solicitar cadastro</h3>
        <p className="muted" style={{ margin: 0 }}>Entre com sua conta Google para iniciar o cadastro da empresa.</p>
        <button type="button" className="btn btn-contorno" onClick={entrarComGoogle} disabled={entrandoGoogle} style={{ alignSelf: "start" }}>
          {entrandoGoogle ? "Abrindo Google…" : "Continuar com Google"}
        </button>
      </> : <>
      <h3 style={{ margin: 0, fontSize: 22 }}>Dados da empresa</h3>
      <p className="muted" style={{ margin: 0 }}>Conta Google: <strong>{emailGoogle}</strong></p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <label className="campo">Nome completo<input name="nome" required minLength={3} maxLength={200} autoComplete="name" placeholder="Nome da pessoa responsável" /></label>
        <label className="campo">CPF ou CNPJ<input name="documento" required inputMode="numeric" placeholder="Digite CPF ou CNPJ" /></label>
        <label className="campo">Nome da empresa / razão social <span className="muted">(opcional)</span><input name="razaoSocial" minLength={3} maxLength={200} placeholder="Nome da empresa" /></label>
        <label className="campo">E-mail comercial<input name="email" type="email" required autoComplete="email" placeholder="compras@empresa.com.br" /></label>
        <label className="campo">Telefone / WhatsApp<input name="telefone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="(85) 90000-0000" /></label>
        <label className="campo">Instagram <span className="muted">(opcional)</span><input name="instagram" type="text" maxLength={100} placeholder="@suaempresa" /></label>
        <label className="campo">Estado de atuação<select name="estadoAtuacao" required defaultValue=""><option value="" disabled>Selecione o estado</option>{estados.map((estado) => <option key={estado} value={estado}>{estado}</option>)}</select></label>
        <label className="campo">CEP<input name="cep" required inputMode="numeric" pattern="[0-9]{5}-?[0-9]{3}" placeholder="60000-000" /></label>
        <label className="campo">Logradouro<input name="logradouro" required maxLength={200} placeholder="Rua, avenida, etc." /></label>
        <label className="campo">Número<input name="numero" required maxLength={30} /></label>
        <label className="campo">Complemento<input name="complemento" maxLength={100} /></label>
        <label className="campo">Cidade<input name="cidade" required maxLength={100} /></label>
      </div>
      <label style={{ display: "flex", alignItems: "flex-start", gap: 10, color: "var(--texto-2)", fontSize: 13, lineHeight: 1.5 }}>
        <input name="aceitaEmailPromocional" type="checkbox" value="true" style={{ marginTop: 3 }} />
        <span>Quero receber ofertas e campanhas promocionais por e-mail. Posso cancelar esse recebimento depois no portal.</span>
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <label className="campo">Documento de identificação (CPF ou RG)<input name="documentoIdentificacao" type="file" accept="application/pdf,image/jpeg,image/png" required /><span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>PDF, JPG ou PNG; até 10 MB.</span></label>
        <label className="campo">Documentos complementares <span className="muted">(opcional)</span><input name="documentosComplementares" type="file" accept="application/pdf,image/jpeg,image/png" multiple /><span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>Anexe documentos da empresa e licenças aplicáveis; até 10 arquivos no total.</span></label>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Os documentos ficam disponíveis somente para a equipe Altis analisar seu cadastro.
      </p>
      <button type="submit" className="btn btn-verde" disabled={enviando} style={{ alignSelf: "start", minWidth: 220 }}>
        {enviando ? "Enviando…" : "Enviar solicitação"}
      </button>
      </>}
      {erro && <div role="alert" className="erro">{erro}</div>}
    </form>
  );
}
