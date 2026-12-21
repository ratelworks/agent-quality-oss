// kbd: 00-index.md#1-4
// 시험 노드 요약이나 화면에 보이는 일부 후보가 아닌 연결된 별표 2 전체에서 빈도를 구한다.
import { linksOf, planStandards } from "../knowledge/test-standard-links.js";
import type { TestStandardRow } from "../knowledge/test-standards.js";
import { loadOntologySync } from "../ontology/loader.js";
import type { BaseEntity } from "../ontology/schema.js";

const SOURCE = "업무지침 별표 2";
const HOLD = "시험 빈도 보류";
const UNITS = new Map([
  ["㎥", "세제곱미터"], ["m³", "세제곱미터"], ["m3", "세제곱미터"], ["세제곱미터", "세제곱미터"],
  ["㎡", "제곱미터"], ["m²", "제곱미터"], ["m2", "제곱미터"], ["제곱미터", "제곱미터"],
  ["톤", "톤"], ["t", "톤"],
]);
export const quantityUnits = [...UNITS.keys()];
const SIMPLE = /^·([\d,]+)(세제곱미터|제곱미터|톤)마다$/u;
const DAILY = /^·배합이다를때마다·콘크리트1일타설량이([\d,]+)세제곱미터미만인경우:1일타설량마다·콘크리트1일타설량이\1세제곱미터이상인경우:\1세제곱미터마다$/u;
const compact = (s: string) => s.replace(/\s+/g, "");
const UNIT_IN_RULE = /[\d,]+(세제곱미터|제곱미터|톤|미터|아르|매|개(?!소|지구))/gu;
const CONDITION = "자재 종별·규격과 적용 조건을 확인하세요.";
const planLabel = (material: BaseEntity, test: BaseEntity) => material.name + " · " + test.name;
let planIndex: Map<string, TestStandardRow[]> | undefined;
const MATRIX_KEYS = new Set(["workTypeId", "workType", "materialId", "material", "testId", "test", "frequency", "method", "sourceStatus", "standardRows", "quantityInput"]);

export interface PlanQuantity {
  workTypeId: string;
  materialId: string;
  quantity: number;
  unit: string;
  singleDaySingleMix?: boolean;
}

export function validQuantity(q: PlanQuantity): boolean {
  return Number.isFinite(q.quantity) && q.quantity > 0 && q.quantity <= Number.MAX_SAFE_INTEGER && UNITS.has(q.unit) &&
    (q.singleDaySingleMix === undefined || typeof q.singleDaySingleMix === "boolean");
}

/** 비고를 수정해도 공종과 자재·시험의 정식 명칭이 같으면 원래 연결을 쓴다. */
export function exactPlanStandards(workType: string, testItem: string) {
  if (!testItem.includes("·")) return;
  if (!planIndex) {
    const { entities } = loadOntologySync();
    planIndex = new Map();
    for (const work of entities.values()) {
      if (work.type !== "WorkType") continue;
      for (const materialId of work.relations.usesMaterial ?? []) {
        const material = entities.get(materialId);
        if (!material) continue;
        for (const testId of material.relations.requiresTest ?? []) {
          const test = entities.get(testId);
          if (!test || !applicable(work, material, test)) continue;
          const key = compact(work.name + "|" + planLabel(material, test));
          const rows = planStandards(material, test, work.id);
          planIndex.set(key, [...new Set([...(planIndex.get(key) ?? []), ...rows])]);
        }
      }
    }
  }
  return planIndex.get(compact(workType + "|" + testItem));
}

function applicable(work: BaseEntity, material: BaseEntity, test: BaseEntity) {
  return (!test.relations.relatedWork?.length || test.relations.relatedWork.includes(work.id)) &&
    (!test.relations.targetMaterial?.length || test.relations.targetMaterial.includes(material.id)) && linksOf(test).length > 0;
}

function countFor(rows: TestStandardRow[], frequency?: string, q?: PlanQuantity) {
  if (!q) return { reason: frequency ? "시험 계획물량과 단위를 확인하세요." : CONDITION };
  // 계획물량은 현장 입력이다. 원문의 단위와 충돌하지 않으면 횟수가 미정이어도 옮긴다.
  const units = new Set(rows.flatMap(row => [...compact(row.frequency).matchAll(UNIT_IN_RULE)]
    .map(m => m[1] === "아르" ? "제곱미터" : m[1])));
  if (units.size && !units.has(UNITS.get(q.unit))) {
    return { reason: "시험 계획물량의 단위를 확인하세요." + (frequency ? "" : " " + CONDITION) };
  }
  const plannedQuantity = String(q.quantity) + q.unit;
  if (!frequency) return { plannedQuantity, reason: CONDITION };
  const key = compact(frequency);
  const simple = SIMPLE.exec(key);
  const daily = DAILY.exec(key);
  if (!daily && !simple) return { plannedQuantity, reason: "물량 외에 원문이 요구하는 구분과 시험 시점을 확인하세요." };
  const unit = simple?.[2] ?? "세제곱미터";
  if (unit !== UNITS.get(q.unit)) return { reason: "시험 계획물량의 단위를 확인하세요." };
  if (daily && !q.singleDaySingleMix) return { plannedQuantity, reason: "하루에 같은 배합으로 타설하는 물량인지 확인하세요." };
  const size = Number((daily ?? simple)?.[1]?.replaceAll(",", ""));
  if (!Number.isSafeInteger(size) || size <= 0) return { reason: "원문의 물량 단위를 확인하세요." };
  if (daily && q.quantity < size) return { plannedQuantity, count: "1" };
  // 잔량의 처리 방법을 원문에서 정하지 않으면 반올림하거나 올리지 않는다.
  const n = q.quantity / size;
  if (!Number.isSafeInteger(n) || n < 1 || n * size !== q.quantity) return { plannedQuantity, reason: "남는 물량의 시험 횟수를 설계도서와 대조하세요." };
  return { plannedQuantity, count: String(n) };
}

export function planRow(work: BaseEntity, material: BaseEntity, test: BaseEntity, quantity?: PlanQuantity) {
  const rows = planStandards(material, test, work.id);
  const frequencies = new Set(rows.map(r => compact(r.frequency)));
  const frequency = frequencies.size === 1 ? rows[0]?.frequency.trim() : undefined;
  const count = countFor(rows, frequency, quantity);
  const sourceIds = rows.map(r => r.id);
  const methods = [...new Set(rows.map(r => r.method))];
  const method = methods.length === 1 ? methods[0] : undefined;
  const formRow = {
    workType: work.name,
    testItem: planLabel(material, test),
    plannedQuantity: count.plannedQuantity ?? "",
    testFrequency: frequency ? frequency + " (" + SOURCE + ")" : "",
    testCount: count.count ?? "",
    remarks: frequency
      ? [method || "종별 시험방법 확인", count.reason].filter(Boolean).join(" · ")
      : HOLD + " — " + count.reason,
  };
  return { formRow, sourceIds, rows, frequency, method, reason: count.reason };
}

/** 기존 testMatrix를 시험계획 표로 바로 보낼 때도 입력에 적힌 빈도를 믿지 않고 같은 원문에서 다시 만든다. */
export function normalizePlanRows(value: unknown): unknown {
  if (!Array.isArray(value) || !value.some(row => row?.testId)) return value;
  const { entities } = loadOntologySync();
  return value.map(row => {
    if (!row || typeof row !== "object" || !row.testId || Object.keys(row).some(k => !MATRIX_KEYS.has(k))) return row;
    const work = entities.get(row.workTypeId);
    const material = entities.get(row.materialId);
    const test = entities.get(row.testId);
    if (!work || !material || !test || work.name !== row.workType || material.name !== row.material || test.name !== row.test ||
        !work.relations.usesMaterial?.includes(material.id) || !material.relations.requiresTest?.includes(test.id) ||
        !applicable(work, material, test)) return row;
    const q = row.quantityInput;
    if (q !== undefined && (!q || !validQuantity(q) || q.workTypeId !== work.id || q.materialId !== material.id)) return row;
    return planRow(work, material, test, q).formRow;
  });
}
