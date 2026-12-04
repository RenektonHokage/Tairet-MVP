import { useState, type FormEvent } from "react";
import { signInForCertification } from "../../lib/certificationAccess";

export function CertificationLogin({ onSession }: { onSession(token: string): void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const token = await signInForCertification(String(data.get("email")), String(data.get("password")));
      form.reset();
      onSession(token);
    } catch { setError("No se pudo iniciar la sesión."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="ep-checkout-body" aria-label="Acceso privado">
    <label>Correo de acceso<input name="email" type="email" autoComplete="username" required /></label>
    <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
    <button className="ep-action" disabled={busy}>Ingresar con acceso privado</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
