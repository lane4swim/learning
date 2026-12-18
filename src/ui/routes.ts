// Route → view table for the routes of §10.1. Each view lives in its own folder under
// src/ui/views/<view>/ and is loaded on first use; later packages replace only their folder.
import type { ComponentType } from 'preact';
import type { Route, RouteName } from './state/routeStore';

export interface ViewProps {
  route: Route;
}

type ViewModule = Promise<{ default: ComponentType<ViewProps> }>;

export const VIEWS: Readonly<Record<RouteName, () => ViewModule>> = {
  decks: () => import('./views/decks'),
  deck: () => import('./views/deck'),
  study: () => import('./views/study'),
  add: () => import('./views/add'),
  edit: () => import('./views/edit'),
  browse: () => import('./views/browse'),
  notetypes: () => import('./views/notetypes'),
  options: () => import('./views/options'),
  stats: () => import('./views/stats'),
  import: () => import('./views/import'),
  export: () => import('./views/export'),
  settings: () => import('./views/settings'),
  backups: () => import('./views/backups'),
  help: () => import('./views/help'),
  about: () => import('./views/about'),
  'not-found': () => import('./views/not-found'),
};

/** The i18n key of each route's title (used for the document title). */
export const TITLES: Readonly<Record<RouteName, string>> = {
  decks: 'views.decks',
  deck: 'views.deck',
  study: 'views.study',
  add: 'views.add',
  edit: 'views.edit',
  browse: 'views.browse',
  notetypes: 'views.notetypes',
  options: 'views.options',
  stats: 'views.stats',
  import: 'views.import',
  export: 'views.export',
  settings: 'views.settings',
  backups: 'views.backups',
  help: 'views.help',
  about: 'views.about',
  'not-found': 'views.notFound',
};
