import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const routesSource = readFileSync(new URL('../assets/tab-routes.js', import.meta.url), 'utf8');

export function browserRouteEnv(href = 'https://aptsum.kr/') {
  const context = vm.createContext({ URL, location: new URL(href), window: {} });
  vm.runInContext(routesSource, context);
  return { location: context.location, window: context.window };
}
