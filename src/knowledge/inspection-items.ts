// kbd: 00-index.md#1-1
import steps from "../ontology/inspection-steps.json" with { type: "json" };
import type { BaseEntity } from "../ontology/schema.js";

const SECTION_STARTS: Record<string, string[][]> = steps;
const NUMBERED = /^[①-⑳]\s*/u;
const SEPARATOR = /\s+[+/]\s*$/u;

/** 검측점에 기록된 원문을 지정한 경계에서만 나눈다. 소수점, 적용 조건, 예외 문장을 보존한다. */
export function inspectionItems(point: BaseEntity) {
  const rule = point.meta?.["rule"];
  const reference = point.meta?.["reference"];
  if (point.meta?.["sourceStatus"] !== "verified" || typeof rule !== "string" ||
      !rule.trim() || typeof reference !== "string" || !reference.trim()) return [];
  const sections = SECTION_STARTS[point.id];
  const fallback = [{ checkItem: point.name, criterion: rule, reference }];
  if (!sections) return fallback;
  const offsets = sections.map(([, start]) => start ? rule.indexOf(start) : -1);
  // 원문 개정으로 경계가 어긋난 경우 문구를 잃지 않도록 원래 검측점 단위로 제공한다.
  if (offsets.some((pos, i) => pos < 0 || (i > 0 && pos <= offsets[i - 1]!))) return fallback;
  return sections.map(([label], i) => ({
    checkItem: label!,
    criterion: rule.slice(i === 0 ? 0 : offsets[i], offsets[i + 1]).replace(NUMBERED, "").replace(SEPARATOR, "").trim(),
    reference,
  }));
}
