// Media URL resolution for the card view (FR-061, §7.3): with a controlling service worker,
// media load from <base>media/<encoded name> (Range support, FR-135 headers); without one,
// the files are fetched from the worker and handed out as blob URLs, which the card view
// releases (revokes) when it no longer shows the card.

export interface ObjectUrls {
  create(blob: Blob): string;
  revoke(url: string): void;
}

export interface MediaRpc {
  call<T = unknown>(method: string, params?: unknown): Promise<T>;
}

export interface MediaResolverOptions {
  /** The app base, e.g. "/learning/" (import.meta.env.BASE_URL). */
  base: string;
  /** True while a service worker controls the page. */
  controlled(): boolean;
  rpc: MediaRpc;
  objectUrls?: ObjectUrls;
}

export interface MediaLease {
  /** Name → URL for every file that could be resolved (missing files are left out without a SW). */
  urls: ReadonlyMap<string, string>;
  /** Revokes the lease's blob URLs. Safe to call more than once. */
  release(): void;
}

export interface MediaResolver {
  mediaUrl(name: string): string;
  resolve(names: readonly string[]): Promise<MediaLease>;
}

const browserObjectUrls: ObjectUrls = {
  create: (blob) => URL.createObjectURL(blob),
  revoke: (url) => {
    URL.revokeObjectURL(url);
  },
};

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'NOT_FOUND';
}

export function createMediaResolver(options: MediaResolverOptions): MediaResolver {
  const { base, rpc } = options;
  const objectUrls = options.objectUrls ?? browserObjectUrls;
  const mediaUrl = (name: string): string => `${base}media/${encodeURIComponent(name)}`;

  async function blobUrls(names: string[]): Promise<MediaLease> {
    const urls = new Map<string, string>();
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      for (const url of urls.values()) objectUrls.revoke(url);
    };
    try {
      for (const name of names) {
        try {
          const { blob } = await rpc.call<{ blob: Blob }>('media.get', { name });
          urls.set(name, objectUrls.create(blob));
        } catch (error) {
          if (!isNotFound(error)) throw error;
        }
      }
    } catch (error) {
      release();
      throw error;
    }
    return { urls, release };
  }

  return {
    mediaUrl,
    resolve(names) {
      const unique = [...new Set(names)];
      if (options.controlled()) {
        return Promise.resolve({ urls: new Map(unique.map((n) => [n, mediaUrl(n)])), release: () => undefined });
      }
      return blobUrls(unique);
    },
  };
}

/** The resolver for the running app: SW route when a service worker controls the page. */
export function appMediaResolver(rpc: MediaRpc): MediaResolver {
  return createMediaResolver({
    base: import.meta.env.BASE_URL,
    controlled: () => 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null,
    rpc,
  });
}
