import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, KeyRound, Loader2, ShieldAlert, UserPlus, UserX } from "lucide-react";
import { type FormEvent, useState } from "react";
import { z } from "zod";

import { Dialog } from "../../components/Dialog";
import { ApiError, apiRequest } from "../../lib/api";
import type { User } from "../../lib/types";
import { useAuth } from "../auth/AuthContext";

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, "Username is required.")
    .max(150)
    .refine((val) => !/\s/.test(val), "Username cannot contain whitespace."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128)
    .refine((val) => !/\s/.test(val), "Password cannot contain whitespace."),
  role: z.enum(["auditor", "technician"]),
});

const resetPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128)
  .refine((val) => !/\s/.test(val), "Password cannot contain whitespace.");

export function UsersPage() {
  const { user: currentUser, token } = useAuth();
  const queryClient = useQueryClient();

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"auditor" | "technician">("technician");
  const [createError, setCreateError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = useState<User | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => apiRequest<User[]>("/api/users/"),
    enabled: Boolean(token),
  });

  const createMutation = useMutation({
    mutationFn: (payload: { username: string; password: string; role: "auditor" | "technician" }) =>
      apiRequest<User>("/api/users/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: async (created) => {
      setCreateOpen(false);
      setNewUsername("");
      setNewPassword("");
      setNewRole("technician");
      setCreateError(null);
      setBanner({ type: "success", text: `Created user ${created.username} (${created.role}).` });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setCreateError(err instanceof ApiError ? err.message : "Failed to create user.");
    },
  });

  const roleMutation = useMutation({
    mutationFn: (payload: { userId: number; role: "auditor" | "technician" }) =>
      apiRequest<User>(`/api/users/${payload.userId}/`, {
        method: "PATCH",
        body: JSON.stringify({ role: payload.role }),
      }),
    onSuccess: async (updated) => {
      setBanner({ type: "success", text: `Updated ${updated.username} role to ${updated.role}.` });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to update role.",
      });
    },
  });

  const resetMutation = useMutation({
    mutationFn: (payload: { userId: number; password: string }) =>
      apiRequest<User>(`/api/users/${payload.userId}/`, {
        method: "PATCH",
        body: JSON.stringify({ password: payload.password }),
      }),
    onSuccess: async (updated) => {
      setResetTarget(null);
      setResetPassword("");
      setResetError(null);
      setBanner({
        type: "success",
        text: `Password reset for ${updated.username}; existing sessions revoked.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setResetError(err instanceof ApiError ? err.message : "Failed to reset password.");
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: number) =>
      apiRequest<User>(`/api/users/${userId}/`, {
        method: "DELETE",
      }),
    onSuccess: async (updated) => {
      setRemoveTarget(null);
      setRemoveError(null);
      setBanner({
        type: "success",
        text: `Access removed for ${updated.username}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setRemoveError(err instanceof ApiError ? err.message : "Failed to remove user access.");
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (userId: number) =>
      apiRequest<User>(`/api/users/${userId}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: true }),
      }),
    onSuccess: async (updated) => {
      setBanner({
        type: "success",
        text: `Reactivated user ${updated.username}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to reactivate user.",
      });
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    const parsed = createUserSchema.safeParse({
      username: newUsername,
      password: newPassword,
      role: newRole,
    });
    if (!parsed.success) {
      setCreateError(parsed.error.issues[0]?.message ?? "Check user fields.");
      return;
    }
    createMutation.mutate(parsed.data);
  }

  function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) {
      return;
    }
    setResetError(null);
    const parsed = resetPasswordSchema.safeParse(resetPassword);
    if (!parsed.success) {
      setResetError(parsed.error.issues[0]?.message ?? "Invalid password.");
      return;
    }
    resetMutation.mutate({ userId: resetTarget.id, password: parsed.data });
  }

  if (usersQuery.isPending) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading users...</span>
      </div>
    );
  }

  if (usersQuery.isError && !usersQuery.data) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{usersQuery.error.message}</span>
      </div>
    );
  }

  const users = usersQuery.data;
  if (!users) {
    return null;
  }

  return (
    <div className="space-y-5">
      {usersQuery.isError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Live refresh failed ({usersQuery.error.message}). Showing last loaded users.</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User Administration</h1>
          <p className="text-sm text-slate-600">
            Create accounts, assign auditor or technician roles, reset passwords, and remove user
            access.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>Create User</span>
        </button>
      </div>

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3">
                Username
              </th>
              <th scope="col" className="px-4 py-3">
                Role
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => {
              const isSelf = currentUser?.id === u.id;
              const isAdminRow = u.role === "admin";
              const locked = u.is_protected_demo || isSelf;

              return (
                <tr key={u.id} data-testid={`user-row-${u.username}`} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{u.username}</span>
                      {u.is_protected_demo && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          Protected Demo
                        </span>
                      )}
                      {isSelf && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          You
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    {isAdminRow || locked ? (
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                        {u.role}
                      </span>
                    ) : (
                      <select
                        aria-label={`Role for ${u.username}`}
                        value={u.role}
                        disabled={roleMutation.isPending || !u.is_active}
                        onChange={(event) => {
                          const role = event.target.value as "auditor" | "technician";
                          roleMutation.mutate({ userId: u.id, role });
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold capitalize"
                      >
                        <option value="auditor">auditor</option>
                        <option value="technician">technician</option>
                      </select>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        u.is_active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {u.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        aria-label={`Reset Password for ${u.username}`}
                        disabled={locked || !u.is_active}
                        title={
                          u.is_protected_demo
                            ? "Protected demo accounts cannot be modified"
                            : isSelf
                              ? "Cannot reset your own password here"
                              : !u.is_active
                                ? "Reactivate user before resetting password"
                                : "Reset password"
                        }
                        onClick={() => {
                          setResetError(null);
                          setResetPassword("");
                          setResetTarget(u);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reset Password</span>
                      </button>

                      {u.is_active ? (
                        <button
                          type="button"
                          aria-label={`Remove Access for ${u.username}`}
                          disabled={locked}
                          title={
                            u.is_protected_demo
                              ? "Protected demo accounts cannot be removed"
                              : isSelf
                                ? "Cannot remove your own access"
                                : "Remove user access"
                          }
                          onClick={() => {
                            setRemoveError(null);
                            setRemoveTarget(u);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove Access</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Reactivate ${u.username}`}
                          disabled={locked || reactivateMutation.isPending}
                          onClick={() => reactivateMutation.mutate(u.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span>Reactivate</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create User Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => {
          if (!createMutation.isPending) {
            setCreateOpen(false);
          }
        }}
        title="Create User"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{createError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="create-username"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Username
            </label>
            <input
              id="create-username"
              type="text"
              autoComplete="off"
              value={newUsername}
              onChange={(event) => setNewUsername(event.target.value)}
              disabled={createMutation.isPending}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label
              htmlFor="create-password"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Password (min 8 chars, no spaces)
            </label>
            <input
              id="create-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              disabled={createMutation.isPending}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label htmlFor="create-role" className="mb-1 block text-sm font-medium text-slate-700">
              Role
            </label>
            <select
              id="create-role"
              value={newRole}
              onChange={(event) => setNewRole(event.target.value as "auditor" | "technician")}
              disabled={createMutation.isPending}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="technician">Technician</option>
              <option value="auditor">Auditor</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              disabled={createMutation.isPending}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {createMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>Create User</span>
            </button>
          </div>
        </form>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog
        open={Boolean(resetTarget)}
        onClose={() => {
          if (!resetMutation.isPending) {
            setResetTarget(null);
          }
        }}
        title={resetTarget ? `Reset Password: ${resetTarget.username}` : "Reset Password"}
        maxWidthClass="max-w-md"
      >
        {resetTarget && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            {resetError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{resetError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="reset-password-input"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                New Password (min 8 chars, no spaces)
              </label>
              <input
                id="reset-password-input"
                type="password"
                autoComplete="new-password"
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
                disabled={resetMutation.isPending}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                disabled={resetMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {resetMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>Save Password</span>
              </button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Remove Access Confirmation Dialog */}
      <Dialog
        open={Boolean(removeTarget)}
        onClose={() => {
          if (!removeMutation.isPending) {
            setRemoveTarget(null);
          }
        }}
        title="Confirm Remove Access"
        maxWidthClass="max-w-md"
      >
        {removeTarget && (
          <div className="space-y-4">
            {removeError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{removeError}</span>
              </div>
            )}

            <p className="text-sm text-slate-700">
              Remove warehouse access for{" "}
              <span className="font-semibold text-slate-900">{removeTarget.username}</span>? Their
              account will be deactivated and active tokens immediately revoked.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                disabled={removeMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate(removeTarget.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {removeMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>Confirm Remove</span>
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
