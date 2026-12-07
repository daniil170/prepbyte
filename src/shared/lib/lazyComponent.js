import { lazy } from 'react';

export function lazyNamedExport(loader, exportName) {
  return lazy(() =>
    loader().then((mod) => ({ default: mod[exportName] }))
  );
}
