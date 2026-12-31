// From Uiverse.io by SchawnnahJ - https://uiverse.io/SchawnnahJ/tough-baboon-87
// MIT License, Copyright (c) SchawnnahJ

import styles from "./uiverse-loader.module.css";

export function UiverseLoader({
  label = "Chargement en cours",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span className={[styles.container, className].filter(Boolean).join(" ")} role="status" aria-label={label}>
      <span className={styles.loader} aria-hidden="true" />
      <span className={styles.srOnly}>{label}</span>
    </span>
  );
}
