export class ApiFetchError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiFetchError";
    this.status = status;
    this.code = code;
  }
}

type ReponseApi<T> = {
  succes?: boolean;
  donnees?: T;
  erreur?: { code?: string; message?: string };
  error?: string;
};

const origineApi = (process.env.NEXT_PUBLIC_RO_API_URL || "/api").replace(/\/+$/, "");

/**
 * Client HTTP commun du frontend RO TICKETS.
 * - En développement historique, utilise les routes Next.js /api.
 * - Lorsque NEXT_PUBLIC_RO_API_URL est configurée, appelle directement l'API MVC.
 * - Transmet le cookie Better Auth pour conserver la session existante.
 */
export async function apiFetch<T>(chemin: string, options: RequestInit = {}): Promise<T> {
  const cheminNormalise = chemin.startsWith("/") ? chemin : `/${chemin}`;
  const entetes = new Headers(options.headers);

  if (options.body && !entetes.has("Content-Type")) {
    entetes.set("Content-Type", "application/json");
  }

  const reponse = await fetch(`${origineApi}${cheminNormalise}`, {
    ...options,
    headers: entetes,
    credentials: "include",
  });

  const contenu = (await reponse.json().catch(() => null)) as ReponseApi<T> | null;

  if (!reponse.ok) {
    throw new ApiFetchError(
      contenu?.erreur?.message || contenu?.error || `La requête a échoué (HTTP ${reponse.status}).`,
      reponse.status,
      contenu?.erreur?.code,
    );
  }

  if (contenu?.succes === true && "donnees" in contenu) {
    return contenu.donnees as T;
  }

  return contenu as T;
}

/** Choisit la route historique Next.js ou la route REST MVC selon la configuration API. */
export function apiPath(routeHistorique: string, routeMvc: string): string {
  return process.env.NEXT_PUBLIC_RO_API_URL ? routeMvc : routeHistorique;
}
