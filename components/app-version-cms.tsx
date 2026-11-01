"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { BusyButton } from "@/components/busy-button";
import { DEFAULT_APP_GROUP_KEY, type AppGroupPolicy } from "@/modules/app-version";

type UserRow = {
  id: string;
  username: string;
  displayName: string;
  groupId: string;
  groupKey: string;
  groupName: string;
};

type Props = {
  initialGroups: AppGroupPolicy[];
};

export function AppVersionCms({ initialGroups }: Props) {
  const [groups, setGroups] = useState(initialGroups);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newKey, setNewKey] = useState("");
  const [newName, setNewName] = useState("");
  const [newMin, setNewMin] = useState("0.0.0+0");
  const [newLatest, setNewLatest] = useState("0.0.0+0");

  const [userQ, setUserQ] = useState("");
  const [users, setUsers] = useState<UserRow[]>([]);

  const refreshGroups = useCallback(async () => {
    const res = await fetch("/api/admin/app-version/groups");
    const data = (await res.json()) as { items?: AppGroupPolicy[]; error?: string };
    if (!res.ok) throw new Error(data.error ?? "Failed to load groups");
    setGroups(data.items ?? []);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void (async () => {
        const res = await fetch(
          `/api/admin/app-version/users?q=${encodeURIComponent(userQ)}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { items: UserRow[] };
        setUsers(data.items);
      })();
    }, 250);
    return () => clearTimeout(t);
  }, [userQ]);

  function run(fn: () => Promise<void>) {
    setMessage(null);
    setError(null);
    startTransition(() => {
      void fn().catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Request failed");
      });
    });
  }

  function updateLocalGroup(id: string, patch: Partial<AppGroupPolicy>) {
    setGroups((prev) =>
      prev.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    );
  }

  return (
    <div className="space-y-10">
      {message ? (
        <p className="text-sm text-secondary" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-metro-pink" role="alert">
          {error}
        </p>
      ) : null}

      <section className="rounded-[2rem] bg-surface p-6 sm:p-8">
        <p className="text-lg font-bold uppercase tracking-[0.18em] text-accent-pink">
          Cohorts
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight">
          App groups
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-secondary">
          Versions use <code className="text-foreground">major.minor.bugfix+build</code>.
          Below min forces an update. Each user is in exactly one group —
          moving them leaves their previous group.
        </p>

        <ul className="mt-6 space-y-6">
          {groups.map((g) => {
            const isPublic = g.key === DEFAULT_APP_GROUP_KEY;
            return (
              <li
                key={g.id}
                className="rounded-3xl border border-divider/40 bg-background p-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-inactive">
                      {g.key}
                    </p>
                    <input
                      className="mt-1 w-full max-w-xs rounded-full border border-divider bg-surface px-4 py-2 text-sm"
                      value={g.name}
                      onChange={(e) =>
                        updateLocalGroup(g.id, { name: e.target.value })
                      }
                    />
                  </div>
                  {!isPublic ? (
                    <BusyButton
                      type="button"
                      busy={pending}
                      className="rounded-full px-4 py-2 text-sm text-metro-pink"
                      onClick={() =>
                        run(async () => {
                          if (
                            !confirm(
                              `Delete group “${g.name}”? Members move to public.`,
                            )
                          ) {
                            return;
                          }
                          const res = await fetch(
                            `/api/admin/app-version/groups/${g.id}`,
                            { method: "DELETE" },
                          );
                          const data = (await res.json()) as { error?: string };
                          if (!res.ok) throw new Error(data.error ?? "Delete failed");
                          await refreshGroups();
                          setMessage(`Deleted ${g.key}; members → public`);
                        })
                      }
                    >
                      Delete
                    </BusyButton>
                  ) : (
                    <span className="text-xs text-inactive">Default · cannot delete</span>
                  )}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">
                    <span className="text-inactive">Min (force below)</span>
                    <input
                      className="mt-1 w-full rounded-full border border-divider bg-surface px-4 py-2"
                      value={g.minVersion}
                      onChange={(e) =>
                        updateLocalGroup(g.id, { minVersion: e.target.value })
                      }
                    />
                  </label>
                  <label className="text-sm">
                    <span className="text-inactive">Latest (suggest below)</span>
                    <input
                      className="mt-1 w-full rounded-full border border-divider bg-surface px-4 py-2"
                      value={g.latestVersion}
                      onChange={(e) =>
                        updateLocalGroup(g.id, {
                          latestVersion: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="text-sm">
                    <span className="text-inactive">Android store URL</span>
                    <input
                      className="mt-1 w-full rounded-full border border-divider bg-surface px-4 py-2"
                      value={g.androidStoreUrl ?? ""}
                      onChange={(e) =>
                        updateLocalGroup(g.id, {
                          androidStoreUrl: e.target.value || null,
                        })
                      }
                    />
                  </label>
                  <label className="text-sm">
                    <span className="text-inactive">iOS store URL</span>
                    <input
                      className="mt-1 w-full rounded-full border border-divider bg-surface px-4 py-2"
                      value={g.iosStoreUrl ?? ""}
                      onChange={(e) =>
                        updateLocalGroup(g.id, {
                          iosStoreUrl: e.target.value || null,
                        })
                      }
                    />
                  </label>
                  <label className="text-sm sm:col-span-2">
                    <span className="text-inactive">Message</span>
                    <input
                      className="mt-1 w-full rounded-full border border-divider bg-surface px-4 py-2"
                      value={g.message ?? ""}
                      onChange={(e) =>
                        updateLocalGroup(g.id, {
                          message: e.target.value || null,
                        })
                      }
                    />
                  </label>
                </div>

                <BusyButton
                  type="button"
                  busy={pending}
                  className="mt-4 rounded-full bg-accent-gradient px-5 py-2 text-sm font-semibold text-white"
                  onClick={() =>
                    run(async () => {
                      const res = await fetch(
                        `/api/admin/app-version/groups/${g.id}`,
                        {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            name: g.name,
                            minVersion: g.minVersion,
                            latestVersion: g.latestVersion,
                            androidStoreUrl: g.androidStoreUrl,
                            iosStoreUrl: g.iosStoreUrl,
                            message: g.message,
                          }),
                        },
                      );
                      const data = (await res.json()) as {
                        item?: AppGroupPolicy;
                        error?: string;
                      };
                      if (!res.ok) throw new Error(data.error ?? "Save failed");
                      if (data.item) {
                        setGroups((prev) =>
                          prev.map((x) => (x.id === g.id ? data.item! : x)),
                        );
                      }
                      setMessage(`Saved ${g.key}`);
                    })
                  }
                >
                  Save group
                </BusyButton>
              </li>
            );
          })}
        </ul>

        <div className="mt-8 rounded-3xl border border-dashed border-divider p-5">
          <p className="text-sm font-semibold">New group</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              placeholder="key (e.g. beta)"
              className="rounded-full border border-divider bg-surface px-4 py-2 text-sm"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
            <input
              placeholder="Display name"
              className="rounded-full border border-divider bg-surface px-4 py-2 text-sm"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              placeholder="min 0.0.0+0"
              className="rounded-full border border-divider bg-surface px-4 py-2 text-sm"
              value={newMin}
              onChange={(e) => setNewMin(e.target.value)}
            />
            <input
              placeholder="latest 0.0.0+0"
              className="rounded-full border border-divider bg-surface px-4 py-2 text-sm"
              value={newLatest}
              onChange={(e) => setNewLatest(e.target.value)}
            />
          </div>
          <BusyButton
            type="button"
            busy={pending}
            className="mt-4 rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background"
            onClick={() =>
              run(async () => {
                const res = await fetch("/api/admin/app-version/groups", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    key: newKey,
                    name: newName,
                    minVersion: newMin,
                    latestVersion: newLatest,
                  }),
                });
                const data = (await res.json()) as {
                  item?: AppGroupPolicy;
                  error?: string;
                };
                if (!res.ok) throw new Error(data.error ?? "Create failed");
                setNewKey("");
                setNewName("");
                await refreshGroups();
                setMessage(`Created ${data.item?.key ?? "group"}`);
              })
            }
          >
            Create group
          </BusyButton>
        </div>
      </section>

      <section className="rounded-[2rem] bg-surface p-6 sm:p-8">
        <p className="text-lg font-bold uppercase tracking-[0.18em] text-accent-orange">
          Members
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight">
          Assign users
        </h2>
        <p className="mt-2 text-sm text-secondary">
          A user can only be in one cohort. Choosing a group replaces their
          current membership.
        </p>
        <input
          className="mt-4 w-full max-w-md rounded-full border border-divider bg-background px-4 py-2 text-sm"
          placeholder="Search username, name, email…"
          value={userQ}
          onChange={(e) => setUserQ(e.target.value)}
        />
        <ul className="mt-4 divide-y divide-divider/40">
          {users.map((u) => (
            <li
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <p className="font-medium">
                  {u.displayName}{" "}
                  <span className="text-secondary">@{u.username}</span>
                </p>
                <p className="text-xs text-inactive">
                  Now: {u.groupName} ({u.groupKey})
                </p>
              </div>
              <select
                className="rounded-full border border-divider bg-background px-3 py-2 text-sm"
                value={u.groupId}
                disabled={pending}
                onChange={(e) => {
                  const groupId = e.target.value;
                  const target = groups.find((g) => g.id === groupId);
                  if (
                    groupId !== u.groupId &&
                    !confirm(
                      `Move @${u.username} from “${u.groupName}” to “${target?.name ?? groupId}”? They can only be in one group.`,
                    )
                  ) {
                    e.target.value = u.groupId;
                    return;
                  }
                  run(async () => {
                    const res = await fetch(
                      `/api/admin/app-version/members/${u.id}`,
                      {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ groupId }),
                      },
                    );
                    const data = (await res.json()) as { error?: string };
                    if (!res.ok) throw new Error(data.error ?? "Assign failed");
                    setUsers((prev) =>
                      prev.map((row) =>
                        row.id === u.id
                          ? {
                              ...row,
                              groupId,
                              groupKey: target?.key ?? row.groupKey,
                              groupName: target?.name ?? row.groupName,
                            }
                          : row,
                      ),
                    );
                    setMessage(`Moved @${u.username} → ${target?.key}`);
                  });
                }}
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.key})
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
