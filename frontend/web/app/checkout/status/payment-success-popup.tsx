"use client";

import { useState } from "react";

type Props = {
  amountLabel: string;
  reference: string;
};

const confetti = Array.from({ length: 26 }, (_, index) => ({
  left: (index * 37) % 100,
  delay: (index % 9) * 0.09,
  duration: 1.25 + (index % 5) * 0.18,
  rotation: (index * 53) % 360,
}));

export function PaymentSuccessPopup({ amountLabel, reference }: Props) {
  const [open, setOpen] = useState(true);

  if (!open) return null;

  return (
    <div
      className="rt-payment-success-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rt-payment-success-title"
    >
      <div className="rt-payment-confetti" aria-hidden="true">
        {confetti.map((piece, index) => (
          <span
            key={index}
            style={{
              left: `${piece.left}%`,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              transform: `rotate(${piece.rotation}deg)`,
            }}
          />
        ))}
      </div>

      <div className="rt-payment-success-card">
        <div className="rt-payment-success-check" aria-hidden="true">✓</div>
        <p className="rt-payment-success-eyebrow">RO TICKETS · PAIEMENT CONFIRMÉ</p>
        <h2 id="rt-payment-success-title">C’est validé ! 🎉</h2>
        <p className="rt-payment-success-copy">
          Ton paiement a bien été confirmé. Ton billet est prêt.
        </p>
        <p className="rt-payment-success-amount">{amountLabel}</p>
        <p className="rt-payment-success-reference">Référence : {reference}</p>
        <button
          type="button"
          className="rt-payment-success-button"
          onClick={() => setOpen(false)}
          autoFocus
        >
          Découvrir mon billet
        </button>
      </div>

      <style jsx global>{`
        .rt-payment-success-overlay {
          position: fixed;
          inset: 0;
          z-index: 100;
          display: grid;
          place-items: center;
          overflow: hidden;
          padding: 1.25rem;
          background: rgba(5, 6, 18, .84);
          backdrop-filter: blur(12px);
          animation: rt-overlay-in .22s ease-out both;
        }
        .rt-payment-success-card {
          position: relative;
          z-index: 2;
          width: min(100%, 27rem);
          padding: 2rem 1.5rem;
          border: 1px solid rgba(167, 139, 250, .38);
          border-radius: 2rem;
          background: linear-gradient(155deg, #19132f, #0d1020 72%);
          box-shadow: 0 24px 90px rgba(0, 0, 0, .55), 0 0 50px rgba(124, 58, 237, .2);
          text-align: center;
          animation: rt-card-pop .48s cubic-bezier(.2, 1.35, .45, 1) both;
        }
        .rt-payment-success-check {
          display: grid;
          width: 4.5rem;
          height: 4.5rem;
          margin: 0 auto 1.2rem;
          place-items: center;
          border-radius: 999px;
          background: #16a34a;
          color: white;
          font-size: 2.5rem;
          font-weight: 900;
          box-shadow: 0 0 0 9px rgba(22, 163, 74, .12), 0 0 35px rgba(22, 163, 74, .4);
        }
        .rt-payment-success-eyebrow {
          color: #86efac;
          font-size: .68rem;
          font-weight: 900;
          letter-spacing: .16em;
        }
        .rt-payment-success-card h2 {
          margin-top: .65rem;
          color: white;
          font-size: clamp(2rem, 8vw, 2.7rem);
          font-weight: 950;
          letter-spacing: -.05em;
        }
        .rt-payment-success-copy {
          margin: .65rem auto 0;
          max-width: 20rem;
          color: rgba(255,255,255,.72);
          font-size: .95rem;
          line-height: 1.6;
        }
        .rt-payment-success-amount {
          margin-top: 1.2rem;
          color: #facc15;
          font-size: 1.65rem;
          font-weight: 950;
        }
        .rt-payment-success-reference {
          margin-top: .35rem;
          color: rgba(255,255,255,.4);
          font-family: ui-monospace, monospace;
          font-size: .68rem;
          overflow-wrap: anywhere;
        }
        .rt-payment-success-button {
          width: 100%;
          margin-top: 1.6rem;
          border-radius: 999px;
          background: linear-gradient(90deg, #7c3aed, #6d28d9);
          padding: .95rem 1.2rem;
          color: white;
          font-size: .9rem;
          font-weight: 900;
          transition: transform .15s ease, filter .15s ease;
        }
        .rt-payment-success-button:hover { filter: brightness(1.12); transform: translateY(-1px); }
        .rt-payment-confetti { position: absolute; inset: 0; pointer-events: none; }
        .rt-payment-confetti span {
          position: absolute;
          top: -1rem;
          width: 7px;
          height: 13px;
          border-radius: 2px;
          background: hsl(calc(var(--i, 0) * 40), 90%, 60%);
          animation-name: rt-confetti-fall;
          animation-timing-function: ease-in;
          animation-fill-mode: both;
        }
        .rt-payment-confetti span:nth-child(4n) { background: #facc15; }
        .rt-payment-confetti span:nth-child(4n + 1) { background: #a78bfa; }
        .rt-payment-confetti span:nth-child(4n + 2) { background: #34d399; }
        .rt-payment-confetti span:nth-child(4n + 3) { background: #fb923c; }
        @keyframes rt-overlay-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes rt-card-pop { from { opacity: 0; transform: translateY(18px) scale(.88); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes rt-confetti-fall { 0% { opacity: 0; translate: 0 0; rotate: 0deg; } 12% { opacity: 1; } 100% { opacity: 0; translate: 0 105vh; rotate: 720deg; } }
        @media (prefers-reduced-motion: reduce) {
          .rt-payment-success-overlay, .rt-payment-success-card, .rt-payment-confetti span { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
