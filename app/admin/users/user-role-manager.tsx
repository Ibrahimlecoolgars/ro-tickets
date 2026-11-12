"use client";

import { useEffect, useState } from "react";

type UserRecord = { id: string; email: string; fullName: string; role: string; createdAt: string };
const ROLES = ["CUSTOMER", "ORGANIZER", "SCANNER"] as const;

export function UserRoleManager() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadUsers(search: string) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/users${search ? `?q=${encodeURIComponent(search)}` : ""}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Chargement des utilisateurs impossible.");
      const records = payload.users as UserRecord[];
      setUsers(records);
      setRoles(Object.fromEntries(records.map((user) => [user.id, user.role])));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chargement impossible.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void loadUsers(""); }, []);

  async function saveRole(user: UserRecord) {
    const role = roles[user.id];
    if (!ROLES.includes(role as typeof ROLES[number]) || role === user.role || busyId) return;
    if (!window.confirm(`Passer ${user.email} de ${user.role} à ${role} ? Ses sessions, appareils et affectations seront révoqués. Les contrôles hors ligne non synchronisés pourraient ne pas être validés.`)) return;
    setBusyId(user.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Modification du rôle impossible.");
      setNotice(`Le rôle de ${user.email} est maintenant ${role}. La personne devra se reconnecter; elle devra être réassignée à ses événements si elle redevient SCANNER.`);
      await loadUsers(query);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Modification du rôle impossible.");
    } finally { setBusyId(""); }
  }

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadUsers(query.trim());
  }

  return (
    <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <form onSubmit={search} className="flex flex-wrap gap-3">
        <label htmlFor="user-search" className="sr-only">Rechercher par nom ou e-mail</label>
        <input id="user-search" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={100} placeholder="Nom ou adresse e-mail" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3" />
        <button type="submit" disabled={loading} className="rounded-xl bg-violet-800 px-5 py-3 font-bold text-white disabled:opacity-50">Rechercher</button>
      </form>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-semibold leading-6 text-emerald-900">{notice}</p>}
      <div className="mt-5 divide-y divide-slate-100">
        {users.map((user) => <article key={user.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="min-w-0"><p className="font-bold">{user.fullName}</p><p className="break-all text-sm text-slate-600">{user.email}</p><p className="mt-1 text-xs text-slate-500">Compte créé le {new Date(user.createdAt).toLocaleDateString("fr-FR")}</p></div>
          <div className="flex items-center gap-2">
            <label htmlFor={`role-${user.id}`} className="sr-only">Rôle de {user.email}</label>
            <select id={`role-${user.id}`} value={roles[user.id] ?? user.role} disabled={user.role === "ADMIN" || Boolean(busyId)} onChange={(event) => setRoles((current) => ({ ...current, [user.id]: event.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50">
              {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
              {user.role === "ADMIN" && <option value="ADMIN">ADMIN (protégé)</option>}
            </select>
            <button type="button" disabled={user.role === "ADMIN" || Boolean(busyId) || roles[user.id] === user.role} onClick={() => void saveRole(user)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-40">{busyId === user.id ? "…" : "Enregistrer"}</button>
          </div>
        </article>)}
        {!loading && users.length === 0 && <p className="py-8 text-center text-sm text-slate-600">Aucun utilisateur trouvé.</p>}
      </div>
      {users.length === 100 && <p className="mt-4 text-xs text-slate-500">100 résultats maximum. Affine la recherche pour trouver un compte précis.</p>}
    </section>
  );
}
