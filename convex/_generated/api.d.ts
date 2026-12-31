/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as catalog from "../catalog.js";
import type * as crons from "../crons.js";
import type * as daily from "../daily.js";
import type * as games from "../games.js";
import type * as groups from "../groups.js";
import type * as guesses from "../guesses.js";
import type * as languages from "../languages.js";
import type * as load from "../load.js";
import type * as plan from "../plan.js";
import type * as social from "../social.js";
import type * as steam from "../steam.js";
import type * as suggestions from "../suggestions.js";
import type * as upkeep from "../upkeep.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  catalog: typeof catalog;
  crons: typeof crons;
  daily: typeof daily;
  games: typeof games;
  groups: typeof groups;
  guesses: typeof guesses;
  languages: typeof languages;
  load: typeof load;
  plan: typeof plan;
  social: typeof social;
  steam: typeof steam;
  suggestions: typeof suggestions;
  upkeep: typeof upkeep;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
