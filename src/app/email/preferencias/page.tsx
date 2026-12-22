import { Suspense } from "react";
import { CancelarEmails } from "@/components/CancelarEmails";

export default function PreferenciasEmail() {
  return <main className="auth-page"><section className="auth-card"><h1>Preferências de e-mail</h1><p className="muted">Você pode cancelar o recebimento de ofertas promocionais a qualquer momento.</p><Suspense><CancelarEmails /></Suspense></section></main>;
}
