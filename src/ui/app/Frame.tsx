// App frame (§10.1): skip link, navigation, header and the current route's view, loaded lazily.
import { signal, useSignalEffect } from '@preact/signals';
import type { ComponentChildren, ComponentType } from 'preact';
import { Nav } from '../components/nav/Nav';
import { i18n, t } from '../i18n';
import { TITLES, VIEWS, type ViewProps } from '../routes';
import { routeStore, type RouteName } from '../state/routeStore';

/** Loaded view components by route; replaced (never mutated) when a view finishes loading. */
const loaded = signal<Partial<Record<RouteName, ComponentType<ViewProps>>>>({});
const loading = new Set<RouteName>();

function load(name: RouteName): void {
  if (loading.has(name)) return;
  loading.add(name);
  void VIEWS[name]().then(
    (module) => {
      loaded.value = { ...loaded.value, [name]: module.default };
    },
    () => {
      loading.delete(name);
    },
  );
}

function RouteView() {
  const route = routeStore().route.value;
  const View = loaded.value[route.name];
  if (!View) {
    load(route.name);
    return <p role="status">{t('common.loading')}</p>;
  }
  return <View route={route} />;
}

/** `banners` sit after the skip link and the (fixed) navigation, above the content. */
export function Frame({ banners }: { banners?: ComponentChildren } = {}) {
  useSignalEffect(() => {
    const locale = i18n().locale.value;
    const route = routeStore().route.value;
    document.documentElement.lang = locale;
    document.title = `${t(TITLES[route.name])} – ${t('common.appName')}`;
  });

  return (
    <>
      <a class="skip-link" href="#main">
        {t('common.skipToContent')}
      </a>
      <Nav />
      {banners}
      <div class="frame__content">
        <header class="frame__header">
          <h1>{t('common.appName')}</h1>
        </header>
        <main id="main" class="frame__main" tabIndex={-1}>
          <RouteView />
        </main>
      </div>
    </>
  );
}
