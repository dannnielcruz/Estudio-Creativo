import { create } from "zustand";
import { accountsAvailable, cancelConnect, connectAccount, disconnectAccount, listAccounts, listProviders, type Account, type ProviderInfo, type RemoteProvider } from "./remoteio";

/** Cuentas de nube conectadas (solo escritorio). Estado de interfaz: ni documento ni historial. */
interface AccountsState {
  loaded: boolean;
  providers: ProviderInfo[];
  accounts: Account[];
  /** Proveedor cuyo inicio de sesión está esperando al navegador. */
  connecting: RemoteProvider | null;
  error: string;
  refresh(): Promise<void>;
  connect(p: RemoteProvider): Promise<Account | null>;
  cancel(): void;
  disconnect(id: string): Promise<void>;
}

export const useAccounts = create<AccountsState>((set, get) => ({
  loaded: false, providers: [], accounts: [], connecting: null, error: "",
  async refresh() {
    if (!accountsAvailable()) { set({ loaded: true }); return; }
    try { const [providers, accounts] = await Promise.all([listProviders(), listAccounts()]); set({ providers, accounts, loaded: true, error: "" }); }
    catch (e) { set({ loaded: true, error: (e as Error).message }); }
  },
  async connect(p) {
    if (get().connecting) return null;
    set({ connecting: p, error: "" });
    try { const a = await connectAccount(p); await get().refresh(); set({ connecting: null }); return a; }
    catch (e) { set({ connecting: null, error: (e as Error).message }); return null; }
  },
  cancel() { void cancelConnect().catch(() => undefined); },
  async disconnect(id) {
    try { await disconnectAccount(id); await get().refresh(); } catch (e) { set({ error: (e as Error).message }); }
  },
}));
