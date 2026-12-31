self.addEventListener("push", (event) => {
  const { title, path } = event.data.json();
  event.waitUntil(
    self.registration.showNotification("个人管理工作台", {
      body: title,
      icon: "/icon-192.png",
      data: path,
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data;
  event.waitUntil(
    self.clients.openWindow(
      "/#" + (/^(tasks|events|reminders)\/[a-f0-9-]+$/.test(path) ? path : ""),
    ),
  );
});
