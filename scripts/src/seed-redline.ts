import { pool } from "@workspace/db";

// Development-only examples; never provision real accounts or a shared test password.
const date = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
function trace(seed: number) {
  return Array.from({ length: 60 }, (_, i) => ({
    x: .1 + i / 59 * .8,
    y: Math.max(.08, Math.min(.92, .5 + Math.sin((i + seed) / 5) * .19 + Math.sin((i + seed) / 2.5) * .08)),
  }));
}
async function seed(table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row);
  const values = keys.map(key => ["trace", "route_points"].includes(key) ? JSON.stringify(row[key]) : row[key]);
  await pool.query(`INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(",")}) VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}) ON CONFLICT DO NOTHING`, values);
}
async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Example data can only be seeded in development.");
  const riders = [
    { id: "demo-rider-maya", created_by_id: "demo-maya", display_name: "Maya Chen", handle: "mayarides", region: "Front Range, CO", friend_code: "RDL-MAYA", experience: "Weekend warrior", bio: "Canyon roads, early starts, good coffee. Example rider for exploring Redline." },
    { id: "demo-rider-james", created_by_id: "demo-james", display_name: "James Walker", handle: "jamesw", region: "Boulder, CO", friend_code: "RDL-JWKR", experience: "Long-haul veteran", bio: "Taking the long way home. Example rider for exploring Redline." },
    { id: "demo-rider-sofia", created_by_id: "demo-sofia", display_name: "Sofia Reyes", handle: "sofiaonwheels", region: "Denver, CO", friend_code: "RDL-SFRA", experience: "Everyday rider", bio: "Every ride counts, whatever the pace. Example rider for exploring Redline." },
  ];
  for (const row of riders) await seed("riders", row);
  const roads = [
    { id: "demo-road-1", name: "Peak to Peak Highway", region: "Front Range, Colorado", distance_mi: 55, difficulty: "Moderate", description: "Sweepers, mountain air and a view that makes you pull over. Ride north from Nederland toward Estes Park and leave time for a coffee stop. Watch for gravel after storms.", tags: ["Sweepers", "Mountain views", "Scenic"], best_season: "May – October" },
    { id: "demo-road-2", name: "Golden Gate Canyon", region: "Golden, Colorado", distance_mi: 24.8, difficulty: "Challenging", description: "A local favourite with tight turns through the pines. The surface changes in the shade, so give your tyres time to warm up. Weekday mornings are quiet.", tags: ["Twisties", "Forest", "Local favourite"], best_season: "April – October" },
    { id: "demo-road-3", name: "The Million Dollar Highway", region: "Ouray, Colorado", distance_mi: 25, difficulty: "Expert", description: "High mountain passes and long views across the San Juans. Narrow sections and steep drops call for an unhurried pace. Check weather and road closures before setting out.", tags: ["Alpine", "Bucket list", "Scenic"], best_season: "June – September" },
  ];
  for (const [i, road] of roads.entries()) await seed("roads", { ...road, created_by_id: "demo-maya", added_by_name: "Maya Chen", trace: trace(i * 4) });
  await seed("motorcycles", { id: "demo-bike-1", created_by_id: "demo-maya", nickname: "Nightshift", make: "Triumph", model: "Street Triple RS", year: 2024, engine_cc: 765, bike_type: "Naked", is_primary: true, notes: "Example motorcycle" });
  await seed("motorcycles", { id: "demo-bike-2", created_by_id: "demo-james", nickname: "The long way", make: "BMW", model: "R 1250 GS", year: 2023, engine_cc: 1254, bike_type: "Adventure", is_primary: true, notes: "Example motorcycle" });
  for (const [i, r] of riders.entries()) {
    await seed("rides", {
      id: `demo-ride-${i + 1}`, created_by_id: r.created_by_id, rider_name: r.display_name,
      title: ["Sunday canyon cruise", "Taking the long way home", "A little mountain therapy"][i],
      ride_date: date(i), ride_type: ["Twisties", "Touring", "City cruise"][i],
      distance_mi: [68.4, 124.6, 32.8][i], duration_min: [92, 165, 56][i],
      avg_speed_mph: [45, 45, 35][i], max_speed_mph: [62, 67, 48][i],
      road_id: roads[i]!.id, road_name: roads[i]!.name, motorcycle_id: i === 0 ? "demo-bike-1" : i === 1 ? "demo-bike-2" : "",
      motorcycle_label: i === 0 ? "Nightshift · Triumph Street Triple RS" : i === 1 ? "The long way · BMW R 1250 GS" : "",
      weather: "Clear", road_conditions: "Dry", trace: trace(i * 4),
      notes: "Example ride. Explore Redline, then sign in to start logging your own miles. Every ride counts, whatever the pace.",
    });
  }
  const nextSaturday = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await seed("events", { id: "demo-event-1", created_by_id: "demo-maya", title: "Coffee & canyon miles", description: "Example group ride. All paces welcome — coffee first, miles second.", event_date: nextSaturday, meet_time: "8:30 AM", meet_location: "Golden Mill, Golden", region: "Front Range, CO", ride_type: "Twisties", invite_types: ["Naked", "Sport", "Adventure"], organizer_id: "demo-maya", organizer_name: "Maya Chen", pace: "Relaxed" });
}
main().then(() => { process.stdout.write("Redline development examples seeded.\n"); }).finally(() => pool.end());
