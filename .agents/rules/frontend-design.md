---
paths:
  - 'apps/app/**'
  - 'apps/dash/**'
  - 'apps/gate/**'
  - 'packages/ui/**'
  - 'packages/styles/**'
---

# Frontend design

Put shared UI in `@fuda/ui` and its classes in `packages/styles`. Keep each product's visual design in its own app.

Prefer daisyUI components when they fit the behavior and look, composed with Tailwind utilities. Use `@apply` for reusable selector-driven rules, and plain CSS only for what Tailwind cannot say clearly: custom properties, keyframes, pseudo-elements, compound state selectors. Compose conditional or conflicting classes with `cn`; keep static classes as string literals.
