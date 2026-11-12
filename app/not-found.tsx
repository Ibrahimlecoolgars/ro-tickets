import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#080914] px-6 text-white">
      <div className="max-w-lg text-center">
        <p className="text-xs font-black uppercase tracking-[.25em] text-violet-300">
          RO TICKETS · 404
        </p>
        <h1 className="mt-5 text-4xl font-black tracking-tight sm:text-5xl">
          Cet événement est introuvable.
        </h1>
        <p className="mt-4 leading-7 text-white/55">
          Il n’existe pas, n’est pas encore publié ou n’est plus accessible.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex rounded-full bg-white px-6 py-3 text-sm font-black text-[#080914] transition hover:bg-violet-100"
        >
          Retour à RO TICKETS
        </Link>
      </div>
    </main>
  );
}
