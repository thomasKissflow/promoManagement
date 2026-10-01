// Proves the read-only guard without touching the network: every write shape is refused, the reads pass.
import assert from "node:assert/strict";
import { assertRead } from "./kf-readonly.mjs";

const writes = [
  ["PUT", "/form/2/A/F/123"], ["PATCH", "/form/2/A/F/123"], ["DELETE", "/form/2/A/F/123"],
  ["POST", "/form/2/A/F"], ["POST", "/form/2/A/F/batch"], ["POST", "/process/2/A/P"], ["POST", "/process/2/A/P/123/submit"],
  ["POST", "/process/2/A/P/123/456/reject"], ["POST", "/metadata/2/A/process/P/draft/publish"], ["PUT", "/metadata/2/A/process/P/draft"],
  ["POST", "/form/2/A/F/allitems/list/../../123"], ["POST", "/process/2/A/P/myitems/approve"], ["POST", "/app_role/2/A/R"]
];
for (const [m, p] of writes) assert.throws(() => assertRead(m, p), /READ-ONLY/, `${m} ${p} should be refused`);
for (const [m, p] of [["GET", "/flow/2/A/application/X"], ["GET", "/form/2/A/F/allfields"], ["POST", "/form/2/A/F/allitems/list?page_size=200&page_number=1"], ["POST", "/process/2/A/P/myitems/inprogress?page_size=200"]]) assert.doesNotThrow(() => assertRead(m, p));
console.log(`guard ok: ${writes.length} write shapes refused, reads allowed`);
