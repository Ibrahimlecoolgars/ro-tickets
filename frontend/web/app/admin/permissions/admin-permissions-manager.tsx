"use client";

import { apiFetch } from "@/lib/api-client";

import { useEffect, useState } from "react";
import { ModernSelect } from "@/components/ui/modern-select";

const permissions = [
  ["EVENTS_REVIEW", "Valider les événements"],
  ["EVENTS_MANAGE", "Gérer les événements"],
  ["USERS_MANAGE", "Gérer les utilisateurs"],
  ["ORGANIZERS_MANAGE", "Gérer les organisateurs"],
  ["FINANCE_VIEW", "Consulter les finances"],
  ["PAYMENTS_VIEW", "Consulter les paiements"],
  ["REPORTS_VIEW", "Consulter les rapports"],
  ["SUPPORT_MANAGE", "Gérer le support"],
  ["SETTINGS_MANAGE", "Gérer les paramètres et commissions"],
] as const;

type Admin = {
  id: string;
  fullName: string;
  email: string;
  isSuperAdmin: boolean;
  adminPermissions: { permission: string; createdAt: string }[];
};

export function AdminPermissionsManager() {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [userId, setUserId] = useState("");
  const [permission, setPermission] = useState<string>(permissions[0][0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const data = await apiFetch<{ admins: Admin[] }>("/admin/permissions", { cache: "no-store" });
    setAdmins(data.admins);
    if (!userId && data.admins.length) {
      const delegated = data.admins.find((admin: Admin) => !admin.isSuperAdmin);
      if (delegated) setUserId(delegated.id);
    }
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "Erreur de chargement."));
  }, []);

  async function changeGrant(action: "grant" | "revoke", targetId: string, code: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiFetch("/admin/permissions", {
        method: action === "grant" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: targetId, permission: code }),
      });
      setMessage(action === "grant" ? "Permission attribuée." : "Permission révoquée.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  }

  const selected = admins.find((admin) => admin.id === userId);

  return (
    <section className="mt-8 space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-black">Administrateurs délégués</h2>
        <label className="mt-4 block text-sm font-semibold">
          Choisir un compte administrateur
          <div className="mt-2"><ModernSelect value={userId} onChange={setUserId} placeholder="Sélectionner un administrateur" options={[{ value: "", label: "Sélectionner un administrateur" }, ...admins.filter((admin) => !admin.isSuperAdmin).map((admin) => ({ value: admin.id, label: admin.fullName + " — " + admin.email }))]} /></div>
        </label>
        {!admins.some((admin) => !admin.isSuperAdmin) && (
          <p className="mt-4 text-sm text-slate-500">Aucun administrateur délégué. Crée d'abord un compte puis attribue-lui le rôle ADMIN par une procédure opérateur sécurisée.</p>
        )}
      </div>

      {selected && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-black">Permissions de {selected.fullName}</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {selected.adminPermissions.some((item) => item.permission === "REFUNDS_MANAGE") && (
              <div className="flex items-center justify-between gap-4 py-3">
                <span className="text-sm font-medium">Ancienne permission de remboursement — désactivée</span>
                <button type="button" disabled={busy}
                  onClick={() => changeGrant("revoke", selected.id, "REFUNDS_MANAGE")}
                  className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                  Révoquer
                </button>
              </div>
            )}
            {permissions.map(([code, label]) => {
              const granted = selected.adminPermissions.some((item) => item.permission === code);
              return (
                <div key={code} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-sm font-medium">{label}</span>
                  <button type="button" disabled={busy}
                    onClick={() => changeGrant(granted ? "revoke" : "grant", selected.id, code)}
                    className={granted
                      ? "rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                      : "rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white"}>
                    {granted ? "Révoquer" : "Attribuer"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
    </section>
  );
}
