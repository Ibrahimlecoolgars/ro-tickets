"use client";

export function PrintTicketsButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-orange-400 px-6 py-3 text-sm font-black text-[#171019] transition hover:bg-orange-300 print:hidden sm:w-auto"
    >
      Télécharger / imprimer mes billets
    </button>
  );
}
