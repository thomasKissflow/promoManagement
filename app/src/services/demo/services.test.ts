import { activityContract } from "../activity-suite";
import { servicesContract } from "../contract-suite";
import { demoFactory } from "../factories";

servicesContract(demoFactory());
activityContract(demoFactory());
