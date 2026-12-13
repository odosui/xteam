// THE SERVICE WORKER
//
// Here so that browsers offer to install xteam as an app. It caches nothing:
// everything the app shows is live, from the hub, so a stale copy would only
// mislead. Pages go to the network as ever; when the network is not there,
// a short note says so instead of the browser's own error page.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
            '<title>xteam ///</title>' +
            '<body style="font:16px system-ui,sans-serif;margin:0;display:grid;place-items:center;height:100vh">' +
            '<p>The hub cannot be reached. Try again when you are back online.</p>',
          { headers: { 'content-type': 'text/html; charset=utf-8' } },
        ),
    ),
  )
})
