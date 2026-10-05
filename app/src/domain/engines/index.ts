// The 2C domain engines: pure rules behind every number on screen and every agent decision (spec §3).
// Screens (2D/2E) and the agent runtime (2F) import from here; nothing here does I/O or reads a clock.
// common.ts stays outside the barrel (formatting and date helpers); undecidedAmount is the one helper screens share.
export { undecidedAmount } from "./common";
export * from "./envelope";
export * from "./authority";
export * from "./settings";
export * from "./routing";
export * from "./stageCompat";
export * from "./activity";
export * from "./activityFlow";
export * from "./tax";
export * from "./posting";
export * from "./postingRound";
export * from "./lineClaims";
export * from "./deductionMatch";
export * from "./financeReview";
export * from "./principalAcceptance";
export * from "./configChecks";
export * from "./claimCalc";
export * from "./mechanics";
export * from "./anomalies";
export * from "./geofence";
export * from "./evidenceGate";
export * from "./matching";
export * from "./uplift";
export * from "./forecast";
export * from "./fundsRisk";
export * from "./bounce";
export * from "./rulesVerdict";
export * from "./cockpit";
export * from "./claimPack";
export * from "./agents/policy";
export * from "./agents/claimIntake";
export * from "./agents/settler";
export * from "./agents/exceptionRecheck";
export * from "./agents/budgetGuardian";
export * from "./agents/evidenceChaser";
export * from "./agents/deadlineShepherd";
