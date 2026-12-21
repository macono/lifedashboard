"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createLocalRepository } from "./local-repository";
import { createCloudRepository } from "./cloud-repository";
import { LifeStore, LOADING_STATE, type StoreState } from "./store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const StoreContext = createContext<LifeStore | null>(null);
const ClientContext = createContext<SupabaseClient | null>(null);
const OwnerContext = createContext<string | null>(null);
const getServerState = (): StoreState => LOADING_STATE;
export const DEMO_MODE = process.env.NEXT_PUBLIC_DASHBOARD_MODE === "demo";

export function LifeDataProvider({ children }: { children: ReactNode }) {
  if (DEMO_MODE) return <StoreProvider>{children}</StoreProvider>;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key?.startsWith("sb_publishable_") || !url.startsWith("https://")) {
    return <AuthPanel><h1 className="text-xl font-semibold">Dashboard configuration required</h1><p className="text-muted-foreground text-sm">Set the Supabase URL and publishable key in the deployment build settings. No demo data or private data has been loaded.</p></AuthPanel>;
  }
  return <AuthenticatedProvider url={url} publishableKey={key}>{children}</AuthenticatedProvider>;
}

function AuthenticatedProvider({ url, publishableKey, children }: { url: string; publishableKey: string; children: ReactNode }) {
  const [client] = useState(() => createClient(url, publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_event, newSession) => setSession(newSession));
    return () => data.subscription.unsubscribe();
  }, [client]);

  if (session === undefined) return <AuthPanel><p role="status">Checking your session…</p></AuthPanel>;
  if (!session) return <SignIn client={client} />;
  // A different signed-in user receives a new store (and journal draft). Nothing is persisted in demo storage.
  return <ClientContext.Provider value={client}><OwnerContext.Provider value={session.user.id}><StoreProvider key={session.user.id} client={client} owner={session.user.id}>{children}</StoreProvider></OwnerContext.Provider></ClientContext.Provider>;
}

function StoreProvider({ children, client, owner }: { children: ReactNode; client?: SupabaseClient; owner?: string }) {
  const [store] = useState(() => new LifeStore(createLocalRepository(), undefined, client && owner ? createCloudRepository(client, owner) : undefined));
  useEffect(() => {
    store.init();
    if (!store.isCloud) return createLocalRepository().subscribeExternal(() => store.reload());
  }, [store]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

function AuthPanel({ children }: { children: ReactNode }) {
  return <main className="dark bg-background text-foreground grid min-h-dvh place-items-center p-4"><div className="bg-card w-full max-w-sm space-y-5 rounded-xl border p-6 shadow-lg">{children}</div></main>;
}

function SignIn({ client }: { client: SupabaseClient }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <AuthPanel>
    <div className="bg-primary text-primary-foreground grid size-10 place-items-center rounded-lg font-bold">O</div>
    <div><h1 className="text-xl font-semibold">Life Dashboard</h1><p className="text-muted-foreground mt-1 text-sm">Sign in to your private dashboard.</p></div>
    <form className="space-y-4" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError("");
      const form = new FormData(event.currentTarget);
      try {
        const { error } = await client.auth.signInWithPassword({ email: String(form.get("email")).trim(), password: String(form.get("password")) });
        if (error) setError("Sign-in failed. Check your email and password.");
      } catch { setError("Unable to reach the sign-in service. Try again."); }
      finally { setBusy(false); }
    }}>
      <label className="block space-y-1 text-sm"><span>Email</span><Input name="email" type="email" autoComplete="username" required /></label>
      <label className="block space-y-1 text-sm"><span>Password</span><Input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
    <p className="text-muted-foreground text-xs">Use your Life Dashboard Supabase Auth account. Your records are never included in the public website files.</p>
  </AuthPanel>;
}

export function useCloudClient() { return useContext(ClientContext); }
export function useCloudOwner() { return useContext(OwnerContext); }
export function useLifeStore(): LifeStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useLifeStore must be used inside <LifeDataProvider>");
  return store;
}

export function useLifeState(): StoreState {
  const store = useLifeStore();
  return useSyncExternalStore(store.subscribe, store.getState, getServerState);
}
