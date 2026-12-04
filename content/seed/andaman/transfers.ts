import { todo } from "@/lib/content/todo";
import type { TransferRouteSeed } from "../types";

/**
 * Inter-island and road routes used by itineraries. Only the existence of
 * each route and its mode is seeded; operators, durations, fares and
 * departures are TODO-VERIFY until an editor checks them against official
 * sources (transfer_routes.needs_verification stays true).
 */
const ferry = (from: string, to: string): TransferRouteSeed[] => [
  {
    from,
    to,
    mode: "ferry_govt",
    notes: todo("government ferry: operator, crossing time, fares, departure times and booking method"),
  },
  {
    from,
    to,
    mode: "ferry_private",
    notes: todo("private ferries: operators, crossing time, fares, departure times and booking method"),
  },
];

export const andamanTransfers: TransferRouteSeed[] = [
  ...ferry("port-blair", "havelock-island"),
  ...ferry("havelock-island", "port-blair"),
  ...ferry("havelock-island", "neil-island"),
  ...ferry("neil-island", "havelock-island"),
  ...ferry("port-blair", "neil-island"),
  ...ferry("neil-island", "port-blair"),
  {
    from: "port-blair",
    to: "baratang-island",
    mode: "road",
    notes: `Road trip with a vehicle ferry crossing, through the Jarawa Tribal Reserve. ${todo("departure times, convoy rules and travel time")}`,
  },
  {
    from: "baratang-island",
    to: "port-blair",
    mode: "road",
    notes: `Road trip with a vehicle ferry crossing, through the Jarawa Tribal Reserve. ${todo("departure times, convoy rules and travel time")}`,
  },
  {
    from: "port-blair",
    to: "ross-island",
    mode: "boat",
    notes: todo("departure jetty, boat timings, fares and closed days"),
  },
  {
    from: "ross-island",
    to: "port-blair",
    mode: "boat",
    notes: todo("last boat back and closed days"),
  },
];
