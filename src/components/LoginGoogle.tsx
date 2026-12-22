"use client";

import { useRef, useState } from "react";
import { enviar } from "@/lib/rotulos";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function LoginGoogle() {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const popupEmAndamento = useRef(false);

  async function entrar() {
    if (popupEmAndamento.current) return;
    popupEmAndamento.current = true;
    setErro(null);
    setOcupado(true);
    try {
      const [{ getApps, initializeApp }, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
      ]);
      if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) throw new Error("A configuração do Firebase está incompleta.");
      const app = getApps().length ? getApps()[0]! : initializeApp(config);
      const resultado = await signInWithPopup(getAuth(app), new GoogleAuthProvider());
      const resposta = await enviar<{ destino: string }>("/api/auth/google", { firebaseToken: await resultado.user.getIdToken() });
      window.location.assign(resposta.destino);
    } catch (e) {
      const erro = e as Error & { code?: string };
      setErro(erro.code === "auth/cancelled-popup-request"
        ? "O login do Google já está em andamento em outra janela. Feche a janela anterior e tente novamente."
        : erro.code === "auth/popup-closed-by-user"
          ? "A janela de login foi fechada antes da conclusão. Tente novamente."
          : erro.message || "Não foi possível entrar com Google.");
    } finally {
      popupEmAndamento.current = false;
      setOcupado(false);
    }
  }

  return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    <button type="button" className="btn btn-verde" onClick={entrar} disabled={ocupado}>
      {ocupado ? "Entrando…" : "Entrar com Google"}
    </button>
    {erro && <div role="alert" className="erro">{erro}</div>}
  </div>;
}
