// An in-app link: a real <a href> (keyboard, new tab, copy link) whose plain clicks go through the route store.
import type { AnchorHTMLAttributes, ComponentChildren } from 'preact';
import { routeStore, type RouteTarget } from '../../state/routeStore';

export interface LinkProps extends Omit<AnchorHTMLAttributes, 'href'> {
  to: RouteTarget;
  children: ComponentChildren;
}

export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const store = routeStore();
  return (
    <a
      {...rest}
      href={store.href(to)}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        store.navigate(to);
      }}
    >
      {children}
    </a>
  );
}
