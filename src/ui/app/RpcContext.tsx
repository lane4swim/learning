// Injects the RPC client into views (§7.13): views call useRpc(), tests provide a double.
import { createContext, type ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { RpcClient } from '../state/rpcClient';

export const RpcContext = createContext<RpcClient | null>(null);

export function RpcProvider({ rpc, children }: { rpc: RpcClient; children: ComponentChildren }) {
  return <RpcContext.Provider value={rpc}>{children}</RpcContext.Provider>;
}

/** The app's RPC client; throws outside an RpcProvider. */
export function useRpc(): RpcClient {
  const rpc = useContext(RpcContext);
  if (!rpc) throw new Error('useRpc() needs an RpcProvider');
  return rpc;
}
