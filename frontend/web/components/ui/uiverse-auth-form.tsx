"use client";

// From Uiverse.io by JohnnyCSilva - https://uiverse.io/JohnnyCSilva/bad-cheetah-74
// MIT License, Copyright (c) JohnnyCSilva (João Silva)

import * as React from "react";
import { Mail, LockKeyhole } from "lucide-react";
import styles from "./uiverse-auth-form.module.css";

export interface UiverseAuthFormProps {
  onSubmit?: (data: { email: string; password: string; remember: boolean }) => void;
  onForgotPassword?: () => void;
  onSignUp?: () => void;
  onGoogle?: () => void;
  onApple?: () => void;
  loading?: boolean;
  error?: string;
  title?: string;
  submitLabel?: string;
  showSocialLogin?: boolean;
}

export function UiverseAuthForm({
  onSubmit,
  onForgotPassword,
  onSignUp,
  onGoogle,
  onApple,
  loading = false,
  error,
  title = "Connexion",
  submitLabel = "Se connecter",
  showSocialLogin = false,
}: UiverseAuthFormProps) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [remember, setRemember] = React.useState(false);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit?.({ email, password, remember });
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <h2 className={styles.title}>{title}</h2>
      <div className={styles.fieldGroup}>
        <label htmlFor="ro-auth-email">Adresse e-mail</label>
        <div className={styles.inputForm}>
          <Mail aria-hidden="true" size={20} />
          <input
            autoComplete="username"
            className={styles.input}
            id="ro-auth-email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Votre adresse e-mail"
            required
            type="email"
            value={email}
          />
        </div>
      </div>
      <div className={styles.fieldGroup}>
        <label htmlFor="ro-auth-password">Mot de passe</label>
        <div className={styles.inputForm}>
          <LockKeyhole aria-hidden="true" size={20} />
          <input
            autoComplete="current-password"
            className={styles.input}
            id="ro-auth-password"
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Votre mot de passe"
            required
            type="password"
            value={password}
          />
        </div>
      </div>
      <div className={styles.flexRow}>
        <label className={styles.remember}>
          <input checked={remember} onChange={(event) => setRemember(event.target.checked)} type="checkbox" />
          <span>Se souvenir de moi</span>
        </label>
        {onForgotPassword ? (
          <button className={styles.link} onClick={onForgotPassword} type="button">Mot de passe oublié ?</button>
        ) : null}
      </div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <button className={styles.submit} disabled={loading} type="submit">
        {loading ? "Connexion…" : submitLabel}
      </button>
      {onSignUp ? (
        <p className={styles.paragraph}>Vous n'avez pas de compte ?{" "}
          <button className={styles.link} onClick={onSignUp} type="button">Créer un compte</button>
        </p>
      ) : null}
      {showSocialLogin ? (
        <>
          <p className={styles.separator}>Ou continuer avec</p>
          <div className={styles.socialRow}>
            {onGoogle ? <button className={styles.socialButton} onClick={onGoogle} type="button"><span className={styles.googleMark}>G</span>Google</button> : null}
            {onApple ? <button className={styles.socialButton} onClick={onApple} type="button"><span className={styles.appleMark}>●</span>Apple</button> : null}
          </div>
        </>
      ) : null}
    </form>
  );
}
