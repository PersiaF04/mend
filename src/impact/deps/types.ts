/** One vendor field a workflow node reads: the unit a vendor change is matched against. */
export interface Dep {
  vendor: string; // e.g. "stripe"
  /** Where the data comes from: an event (`invoice.paid`) or an endpoint (`GET /v1/invoices/{id}`). */
  source: string;
  nodeId: string; // the platform's node, module or step id
  nodeName: string;
  /** The vendor field, e.g. `invoice.subscription`. */
  fieldPath: string;
  /** The read as written in the node, e.g. `$json.subscription`, so the UI can highlight it. */
  expr: string;
}
