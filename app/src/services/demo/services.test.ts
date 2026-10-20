import { activityContract } from "../activity-suite";
import { servicesContract } from "../contract-suite";
import { phase3Contract } from "../phase3-suite";
import { phase4Contract } from "../phase4-suite";
import { demoFactory } from "../factories";

servicesContract(demoFactory());
activityContract(demoFactory());
phase3Contract(demoFactory());
phase4Contract(demoFactory());
