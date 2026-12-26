# Domain Docs

How engineering skills consume Care Map's domain documentation. Care Map is a **single-context** repository.

## Before exploring, read these

- **`GLOSSARY.md`** — the domain vocabulary (Thai and English terms, with `_Avoid_` synonyms).
- **`docs/adr/`** — the decisions in force. Read the ones that touch the area; `docs/architecture/decision-index.md` lists them. A number that is not there is in `docs/archive/adr/` and is not in force.
- **`PRODUCT.md`** — what Care Map is, for any screen.
- **`docs/template/adr/`** — the starter template's decisions, in force for the structure of the code. Cite one as "template ADR-0002": Care Map has its own records of those numbers.

`docs/archive/` is history. Where it disagrees with the documents above, they govern.

## File structure

```text
/
├── GLOSSARY.md              <- domain language
├── PRODUCT.md               <- product record
├── docs/
│   ├── adr/                 <- decisions in force
│   ├── architecture/        <- decision index, open items
│   ├── agents/              <- agent configuration
│   ├── template/            <- the starter template's own ADRs and glossary
│   └── archive/             <- history, not in force
└── src/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a hypothesis, a route, a schema or a test name), use the exact term of `GLOSSARY.md` (for example `Dwelling`, `Service Unit`, `Risk Area`, `Added Person`, `Synthetic Data`) and avoid the synonyms under `_Avoid_`.

If the concept you need is not there, either you are inventing language the project does not use (reconsider) or there is a real gap (note it for `/domain-modeling`). Tooling and workflow terms do not go into `GLOSSARY.md`; the template's four (`Verification Gate` among them) are in `docs/template/GLOSSARY.md`.

## Flag ADR conflicts

If your output contradicts an ADR in `docs/adr/`, say so rather than silently overriding it:

> _Contradicts ADR-0018 (Synthetic Data only), but worth reopening because…_
