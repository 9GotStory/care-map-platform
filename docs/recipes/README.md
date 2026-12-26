# Recipes

Optional how-tos for a `Connected Project`. Nothing here is part of the `Base Template`: follow a recipe only when a project needs it, so the template itself stays lean.

| Recipe                                                   | Use it when                                                |
| -------------------------------------------------------- | ---------------------------------------------------------- |
| [Sign-in with Cloudflare Access](./cloudflare-access.md) | Only named people may use the app                          |
| [Scheduled jobs](./scheduled-jobs.md)                    | Work must run on a schedule                                |
| [D1 backup and restore](./d1-backup.md)                  | You need to undo a bad change or keep a copy outside of D1 |

After following a recipe, run `pnpm verify`.

The examples use `items`, the template's sample table, which Care Map does not have. The Cloudflare Access recipe is not used (ADR-0049).
