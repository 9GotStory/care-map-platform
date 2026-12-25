# Domain Docs

How engineering skills consume Care Map's domain documentation when exploring the codebase. Care Map is a **single-context** repository with canonical domain documents at the repo root (`GLOSSARY.md`, `docs/adr/`, and `DESIGN.md`).

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root — canonical Care Map domain vocabulary (Thai and English terms, plus `_Avoid_` synonyms).
- **`docs/adr/`** at the repo root — canonical Care Map Architecture Decision Records (`ADR-0001` onwards); read the ADRs that touch the area you are working in.
- **`DESIGN.md`** and **`docs/design/`** — canonical Care Map visual system and specimen (`ADR-0027`), required for any UI task.
- **`docs/archive/` is reference-only:** it holds the ADRs, glossary, product record and screen briefs of the product before `ADR-0046`. Where it disagrees with `GLOSSARY.md`, `PRODUCT.md` or `docs/adr/`, those govern.
- **`docs/template/` is reference-only:** it holds the starter template's own historical ADRs, glossary, and deployment guide. Where `docs/template/` (or template-inherited prose) disagrees with `GLOSSARY.md`, `docs/adr/`, or `DESIGN.md`, the Care Map documents govern.

## File structure

```text
/
├── GLOSSARY.md              <- canonical Care Map domain language
├── DESIGN.md                <- canonical Care Map design system (ADR-0027)
├── PRODUCT.md               <- product framing
├── docs/
│   ├── adr/                 <- canonical Care Map ADRs
│   ├── architecture/        <- rule catalog, exception registry, handoff
│   ├── design/              <- information architecture, screen briefs, specimen
│   └── template/            <- starter template reference only (non-authoritative)
└── src/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, refactor proposal, hypothesis, route, schema, or test name), use the exact term defined in `GLOSSARY.md` (for example: `Person`, `Dwelling`, `Service Unit`, `Care Responsibility`, `Module Activation Status`, `Synthetic Data`) and avoid synonyms listed under `_Avoid_`.

If the concept you need is not in `GLOSSARY.md` yet, either you are inventing language the project does not use (reconsider) or there is a real domain gap (note it for `/domain-modeling`). Do not add tooling or workflow terms to `GLOSSARY.md`.

## Flag ADR conflicts

If your proposal or output contradicts an existing Care Map ADR under `docs/adr/`, surface the conflict explicitly rather than silently overriding it:

> _Contradicts ADR-0018 (Synthetic Data only), but worth reopening because…_
