import React, { Suspense } from "react";

/**
 * Ecran încărcat doar când e deschis (pornire mai rapidă pe telefon). Aceeași interfață ca exportul original,
 * cu un mesaj accesibil cât se încarcă.
 */
export function lazyView<T extends React.ComponentType<any>>(loader: () => Promise<Record<string, any>>, name: string): T {
  const Inner = React.lazy(() => loader().then((m) => ({ default: m[name] as React.ComponentType<any> })));
  function LazyView(props: any) {
    return (
      <Suspense
        fallback={
          <div role="status" aria-live="polite" className="p-6 text-sm text-purple-200">
            Se încarcă…
          </div>
        }
      >
        <Inner {...props} />
      </Suspense>
    );
  }
  LazyView.displayName = `Lazy(${name})`;
  return LazyView as unknown as T;
}
