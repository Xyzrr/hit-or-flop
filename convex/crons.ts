import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.hourly("start and end daily games", {}, internal.daily.tick);
export default crons;
