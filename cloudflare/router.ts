import { routeToApplication } from "./runtime";

// Deploy separately so edge isolates never load the Next.js application bundle.
const worker = { fetch: routeToApplication };
export default worker;
