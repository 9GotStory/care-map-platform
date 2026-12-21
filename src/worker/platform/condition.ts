/** A SQL condition on the rows a query names, with the values it binds. */
export interface Condition {
  sql: string;
  binds: readonly unknown[];
}
