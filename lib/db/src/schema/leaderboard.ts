import { pgTable, text, timestamp, boolean, integer, primaryKey, index } from "drizzle-orm/pg-core";
import { events, rides, users } from "./redline";

const instant = (name: string) => timestamp(name, { withTimezone: true });
export const leaderboardMembers = pgTable("leaderboard_members", {
  owner_id: text("owner_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  opt_in: boolean("opt_in").default(false).notNull(),
  updated_at: instant("updated_at").defaultNow().notNull(),
});
export const leaderboardEventJobs = pgTable("leaderboard_event_jobs", {
  event_id: text("event_id").primaryKey().references(() => events.id, { onDelete: "cascade" }),
  generation: integer("generation").default(1).notNull(),
  cursor: text("cursor").default("").notNull(),
  due_at: instant("due_at").defaultNow().notNull(),
  locked_until: instant("locked_until"),
});
/** Durable corroboration, not another copy of either participant's raw GPS. */
export const leaderboardEventProofs = pgTable("leaderboard_event_proofs", {
  event_id: text("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  host_ride_id: text("host_ride_id").notNull().references(() => rides.id, { onDelete: "cascade" }),
  attendee_ride_id: text("attendee_ride_id").notNull().references(() => rides.id, { onDelete: "cascade" }),
  host_revision: integer("host_revision").notNull(),
  attendee_revision: integer("attendee_revision").notNull(),
  event_start: instant("event_start").notNull(),
  event_end: instant("event_end").notNull(),
  together_seconds: integer("together_seconds").notNull(),
  overlap_seconds: integer("overlap_seconds").notNull(),
  verified_at: instant("verified_at").defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.event_id, t.host_ride_id, t.attendee_ride_id] }), index("leaderboard_proofs_attendee").on(t.attendee_ride_id)]);
