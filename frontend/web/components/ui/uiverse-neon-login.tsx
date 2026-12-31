"use client";

// From Uiverse.io by glisovic01 - https://uiverse.io/glisovic01/stale-chipmunk-33
// MIT License, Copyright (c) glisovic01 (Filip Glišović)

import * as React from "react";
import styles from "./uiverse-neon-login.module.css";

export interface UiverseNeonLoginProps {
  onSubmit?: (credentials: { email: string; password: string }) => void;
  onSignUp?: () => void;
  loading?: boolean;
  error?: string;
  title?: string;
  submitLabel?: string;
}

export function UiverseNeonLogin({
  onSubmit,
  onSignUp,
  loading = false,
  error,
  title = "Connexion",
  submitLabel = "Se connecter",
}: UiverseNeonLoginProps) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit?.({ email, password });
  }

  return (
    <section className={styles.loginBox} aria-labelledby="ro-neon-login-title">
      <h2 id="ro-neon-login-title" className={styles.heading}>{title}</h2>
      <form onSubmit={submit}>
        <div className={styles.userBox}>
          <input
            autoComplete="username"
            id="ro-neon-email"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            placeholder=" "
          />
          <label htmlFor="ro-neon-email">Adresse e-mail</label>
        </div>
        <div className={styles.userBox}>
          <input
            autoComplete="current-password"
            id="ro-neon-password"
            name="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            placeholder=" "
          />
          <label htmlFor="ro-neon-password">Mot de passe</label>
        </div>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <button className={styles.submit} type="submit" disabled={loading}>
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          {loading ? "Connexion…" : submitLabel}
        </button>
      </form>
      {onSignUp ? (
        <p className={styles.footer}>
          Vous n'avez pas de compte ?{" "}
          <button className={styles.signUp} type="button" onClick={onSignUp}>Créer un compte</button>
        </p>
      ) : null}
    </section>
  );
}
