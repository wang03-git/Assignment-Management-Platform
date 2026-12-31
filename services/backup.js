// Rotate seven daily copies of business records. Never copy login or push credentials.
const tables = [
  "categories",
  "tags",
  "tasks",
  "events",
  "notes",
  "reminders",
  "projects",
  "learning",
  "health_logs",
  "life",
  "finance",
  "kb",
  "reviews",
  "ai_history",
];
export async function backup(env, date) {
  // Split the indexed UUID range into 256 daily slots to spread D1 work.
  const slot = date.getUTCHours() * 60 + date.getUTCMinutes();
  if (slot >= 256) return;
  const prefix = slot.toString(16).padStart(2, "0");
  const { results: users } = await env.DB.prepare(
    "SELECT id,email,display_name,greeting_motto,timezone FROM users WHERE id>=? AND id<?",
  )
    .bind(prefix, prefix + "g")
    .all();
  for (const user of users) {
    const records = await env.DB.batch(
      tables.map((name) =>
        env.DB.prepare("SELECT * FROM " + name + " WHERE user_id=?").bind(
          user.id,
        ),
      ),
    );
    const data = { date: date.toISOString(), user };
    tables.forEach((name, i) => (data[name] = records[i].results));
    await env.FILES.put(
      "daily/" + user.id + "/" + date.getUTCDay() + ".json",
      JSON.stringify(data),
      { httpMetadata: { contentType: "application/json" } },
    );
  }
}
