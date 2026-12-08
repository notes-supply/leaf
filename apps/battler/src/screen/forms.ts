import { nameOf } from "@sequoia-leaf/figures/sprites.ts";
import type { Form, Unit } from "@sequoia-leaf/raid";
import type { Catalog } from "@sequoia-leaf/raid/content/catalog.ts";
import { specOf, type UnitKind } from "@sequoia-leaf/raid/content/figures.ts";
import { formText, hasTrueForm, TRUE_FORMS } from "@sequoia-leaf/raid/content/graid.ts";

export const formOf = (u: Pick<Unit, "form"> | undefined): Form => u?.form ?? "plain";

const isTrue = (kind: UnitKind, u: Pick<Unit, "form"> | undefined): boolean =>
  formOf(u) === "true" && hasTrueForm(kind);

export const shownName = (cat: Catalog, kind: UnitKind, u?: Pick<Unit, "form">): string =>
  isTrue(kind, u) && hasTrueForm(kind) ? TRUE_FORMS[kind].name : nameOf(cat, kind);

export const attacks = (cat: Catalog, kind: UnitKind, u?: Pick<Unit, "speed">): boolean =>
  (u ? u.speed : specOf(cat, kind).speed) > 0;

export const formLines = (cat: Catalog, kind: UnitKind, u?: Pick<Unit, "form">): string[] =>
  isTrue(kind, u) ? [`${shownName(cat, kind, u)}: ${formText(kind)}`] : [];
