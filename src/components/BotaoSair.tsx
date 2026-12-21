"use client";

export function BotaoSair() {
  return (
    <button
      type="button"
      className="btn btn-contorno-claro btn-pequeno"
      onClick={async () => {
        await fetch("/api/sair", { method: "POST" });
        window.location.href = "/entrar";
      }}
    >
      Sair
    </button>
  );
}
