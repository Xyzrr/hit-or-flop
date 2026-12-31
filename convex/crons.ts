import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.hourly("start and end daily games", {}, internal.daily.tick);
// Both of these do nothing when nothing is due.
crons.hourly("refresh review counts and add new games", {}, internal.upkeep.start, {});
crons.hourly("plan more days", {}, internal.plan.extend, {});
crons.interval("refresh review languages", { minutes: 2 }, internal.languages.refresh, {});
crons.interval("count new guesses", { minutes: 1 }, internal.guesses.tallyOpen, {});
crons.daily("clear old group standings", { hourUTC: 13, minuteUTC: 20 }, internal.groups.clear, {});
crons.interval("sample Steam activity", { minutes: 1 }, internal.activity.refresh, {});
export default crons;
