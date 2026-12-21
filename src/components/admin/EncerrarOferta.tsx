"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { enviar } from "@/lib/rotulos";

export function EncerrarOferta({ ofertaId, titulo }: { ofertaId: string; titulo: string }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn btn-pequeno btn-contorno"
        aria-label={`Encerrar oferta ${titulo}`}
        onClick={async () => {
          try {
            await enviar(`/api/admin/ofertas/${ofertaId}/encerrar`, {});
            router.refresh();
          } catch (e) {
            setErro((e as Error).message);
          }
        }}
      >
        Encerrar
      </button>
      {erro && <div role="alert" className="erro" style={{ fontSize: 13 }}>{erro}</div>}
    </>
  );
}
