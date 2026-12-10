// Contexto de la operación en curso (quién la pidió, si es inferida…), visible
// para la bitácora sin pasarlo por cada servicio. Lo fija el despachador.

import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage();

export function runWithOperationContext(context, fn) {
  return store.run(context, fn);
}

export function currentOperationContext() {
  return store.getStore() ?? null;
}
