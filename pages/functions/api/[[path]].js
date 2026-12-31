export function onRequest({ env, request }) {
  const path = new URL(request.url).pathname;
  return /^\/api\/v1\/(ai|push|files|drafts)\//.test(path)
    ? env.WEB.fetch(request)
    : env.API.fetch(request);
}
