export function onRequest({ env, request }) {
  return env.API.fetch(request);
}
