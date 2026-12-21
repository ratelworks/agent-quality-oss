import { getSchema } from "../../src/schemas/loader.js";
import { enumValues, fieldKind } from "../../src/schemas/fields.js";

const COUNT_COLUMN = /^(?:testCount|planned|executed|passed|failed|retest|(?:prev|month|total)(?:Executed|Passed|Failed|Retest)|(?:total|pass|fail)Count)$/;

/** 양식의 모든 칸을 종류에 맞는 값으로 채운다 — 특수 문자를 일부러 넣는다 */
export function sampleValues(docId: string): Record<string, unknown> {
  const schema = getSchema(docId);
  if (!schema) throw new Error(`양식 없음: ${docId}`);
  const values: Record<string, unknown> = {};
  for (const section of schema.sections) {
    for (const field of section.fields) {
      const kind = fieldKind(field);
      const subs = field.fields ?? [];
      if (kind === "number") values[field.name] = 12.5;
      else if (kind === "date") values[field.name] = "2026-03-15";
      else if (kind === "datetime") values[field.name] = "2026-03-15 09:30";
      else if (kind === "choice") values[field.name] = enumValues(field)[0];
      else if (kind === "group") values[field.name] = Object.fromEntries(subs.map((k) => [k, `${k} 값 <A&B>`]));
      else if (kind === "list") values[field.name] = ["첫째 항목", '둘째 "항목"'];
      else if (kind === "rows") values[field.name] = [1, 2].map((n) => Object.fromEntries(subs.map((k) => {
        if (k === "inspectionDate") return [k, `2026-03-1${n}`];
        if (COUNT_COLUMN.test(k)) return [k, String(n)];
        return [k, n === 1 ? `${k} 1` : `${k} 2 | 세로줄`];
      })));
      else if (kind === "longText") values[field.name] = "첫 줄 내용\n둘째 줄 내용 & 기호 <태그>";
      else values[field.name] = `${field.name} 값`;
    }
  }
  return values;
}
