"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function JoinCodeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const valid = /^\d{6}$/.test(code);
  return (
    <form
      className="mt-6 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`/live/${code}`);
      }}
    >
      <input
        className="input text-center font-mono text-3xl tracking-[0.3em]"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="000000"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        autoFocus
        aria-label="Código de la sesión"
      />
      <button type="submit" className="btn-primary w-full py-3 text-base" disabled={!valid}>
        Unirme
      </button>
    </form>
  );
}
