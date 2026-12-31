// Dashboard banner adapted for RO UI from the HTML snippet supplied by the user.

import Image from "next/image";
import styles from "./dashboard-banner.module.css";

export function DashboardBanner({
  title,
  description,
  actionLabel,
  actionHref,
  backgroundImage,
  illustration,
  className,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  backgroundImage?: string;
  illustration?: string;
  className?: string;
}) {
  return (
    <section className={[styles.section, className].filter(Boolean).join(" ")}>
      <div className={styles.banner}>
        {backgroundImage ? (
          <Image className={styles.background} src={backgroundImage} alt="" fill sizes="100vw" priority={false} />
        ) : <div className={styles.backgroundFallback} aria-hidden="true" />}
        <div className={styles.content}>
          <h2 className={styles.title}>{title}</h2>
          {description ? <p className={styles.description}>{description}</p> : null}
          {actionLabel && actionHref ? (
            <a className={styles.action} href={actionHref}>{actionLabel}</a>
          ) : null}
        </div>
        {illustration ? (
          <Image className={styles.illustration} src={illustration} alt="" width={720} height={480} sizes="(min-width: 1024px) 50vw, 90vw" />
        ) : null}
      </div>
    </section>
  );
}
