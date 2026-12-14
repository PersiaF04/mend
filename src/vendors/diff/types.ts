/** Shapes for diffing two versions of a vendor's OpenAPI spec. */

/** The minimal slice of an OpenAPI 3 document the differ reads. */
export interface OpenApiSchema {
  $ref?: string;
  type?: string | string[];
  description?: string;
  properties?: Record<string, OpenApiSchema>;
  required?: string[];
  items?: OpenApiSchema;
  enum?: unknown[];
  anyOf?: OpenApiSchema[];
  oneOf?: OpenApiSchema[];
  allOf?: OpenApiSchema[];
  nullable?: boolean;
  /** Stripe lists the fields that hold another, expandable API resource. */
  "x-expandableFields"?: string[];
}

export interface OpenApiSpec {
  info?: { title?: string; version?: string };
  paths?: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, OpenApiSchema> };
}

/** One field of a flattened schema, keyed by dotted path, e.g. "invoice.parent.type". */
export interface FieldInfo {
  /** Sorted, "|"-joined JSON types, e.g. "object" or "null|string". */
  type: string;
  required: boolean;
  enum?: string[];
  description?: string;
}

export interface FlatSpec {
  fields: Map<string, FieldInfo>;
  /** "GET /v1/invoices/{invoice}" style operation keys. */
  endpoints: Set<string>;
}

export type SpecChangeKind =
  | "field-removed"
  | "field-moved"
  | "type-changed"
  | "newly-required"
  | "enum-narrowed"
  | "endpoint-removed";

/** One classified breaking change between two spec versions. */
export interface SpecChange {
  kind: SpecChangeKind;
  /** The path as client automations read it in the old version. */
  fieldPath: string;
  before: string | null;
  after: string | null;
  severity: "high" | "medium" | "low";
}
