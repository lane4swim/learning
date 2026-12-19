// Extension point of the Browser (IU-047): every module ./extras/<name>.tsx exports `extra`, which
// adds an item to the action menu and its dialog; `opensFor` opens the dialog from the address
// (D-53: browse?q=cid:N&info=1). This package registers none.
import type { ComponentType } from 'preact';
import type { BrowserStore } from '../../state/browserStore';
import type { Route } from '../../state/routeStore';
import type { RpcClient } from '../../state/rpcClient';

export interface ExtraProps {
  rpc: RpcClient;
  store: BrowserStore;
  route: Route;
  /** Runs a browse.bulk action on the selection, reports it and reloads the rows. */
  bulk: (action: string, args?: unknown) => Promise<number>;
  close: () => void;
}

export interface BrowserExtra {
  id: string;
  /** i18n key of the action menu item. */
  labelKey: string;
  /** 'selection': needs selected rows; 'active': needs an active row; 'none': always. */
  needs: 'selection' | 'active' | 'none';
  /** Position in the menu after the built-in actions (lower first). */
  order?: number;
  Dialog: ComponentType<ExtraProps>;
  /** Opens the dialog once the results of this route are shown. */
  opensFor?: (route: Route) => boolean;
}

const modules = import.meta.glob<{ extra: BrowserExtra }>(['./extras/*.tsx', '!./extras/*.test.tsx'], {
  eager: true,
});

export const EXTRAS: readonly BrowserExtra[] = Object.values(modules)
  .map((module) => module.extra)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
