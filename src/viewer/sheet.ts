import type { DocumentSchema } from "../schemas/loader.js";
import {
  groupPairs, listItems, prepareDocumentBody, rowTable, scalarText, sealRow,
} from "../lib/document-body.js";

// 마크다운을 다시 해석하지 않고 정본과 같은 순서·값·빈 행·날인란을 인쇄한다.
export function printSheet(schema: DocumentSchema, values: unknown) {
  const { body } = prepareDocumentBody(schema, values);
  const sections = body.sections.map(({ title, statement, outsideForm, fields }) => ({
    title, statement, outsideForm,
    fields: fields.map((field) => {
      const { name, label, kind } = field;
      if (kind === "rows") return { name, label, kind, table: rowTable(field) };
      const pairs = kind === "group" ? groupPairs(field)
        : [{ label, value: kind === "list" ? listItems(field).join("\n") : scalarText(field) }];
      if (field.seal) {
        const [sealLabel, value] = sealRow(field);
        pairs.push({ label: sealLabel, value });
      }
      return { name, label, kind, pairs };
    }),
  }));
  return {
    title: body.title, sections,
    notes: [...(body.autoFilled ?? []), ...body.draft.fields.flatMap(f => f.hints ?? [])],
  };
}
