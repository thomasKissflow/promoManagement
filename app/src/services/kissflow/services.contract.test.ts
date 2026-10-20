// The shared services contract on the Kissflow services, over the simulated Kissflow (D22 applied): the same rules,
// messages and results as the demo, with every write saved to Kissflow first and read back.
import { activityContract } from "../activity-suite";
import { servicesContract } from "../contract-suite";
import { phase3Contract } from "../phase3-suite";
import { phase4Contract } from "../phase4-suite";
import { phase5Contract } from "../phase5-suite";
import { kissflowFactory } from "../factories";

servicesContract(kissflowFactory());
activityContract(kissflowFactory());
phase3Contract(kissflowFactory());
phase4Contract(kissflowFactory());
phase5Contract(kissflowFactory());
