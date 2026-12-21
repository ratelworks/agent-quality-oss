// kbd: 00-index.md#1-1
import { testAcceptanceCriteria } from "../ontology/queries.js";
import { planStandards, planPreview, projectRowsOf, requiresSeparateCriteria, standardRowsOf } from "./test-standard-links.js";
import type { OntologyGraph } from "../ontology/graph.js";
import type { BaseEntity } from "../ontology/schema.js";

/** 자재가 같은 다른 공종의 시험을 제외하고, 자재 없이 공종에 직접 연결된 시험도 찾는다. */
export function workTests(graph: OntologyGraph, workId: string): BaseEntity[] {
  const work = graph.get(workId, "WorkType");
  if (!work) return [];
  const neighbors = graph.neighbors(workId);
  const tests = new Map<string, BaseEntity>();
  function add(test: BaseEntity) {
    const scope = test.relations?.["relatedWork"];
    if (test.type === "TestItem" && (!scope?.length || scope.includes(workId))) tests.set(test.id, test);
  }
  for (const material of neighbors["usesMaterial"] ?? []) {
    for (const test of graph.neighbors(material.id)["requiresTest"] ?? []) add(test);
  }
  for (const test of neighbors["requiresTest"] ?? []) add(test);
  for (const test of graph.allOf("TestItem")) {
    if (test.relations?.["relatedWork"]?.includes(workId)) add(test);
  }
  return [...tests.values()];
}

// kbd: 00-index.md#1-3
/** 옛 기준은 기록 조회에 남기되, 현장에 적용할 기준 후보에는 올리지 않는다. */
export function activeCriteria(graph: OntologyGraph, testId: string) {
  return testAcceptanceCriteria(graph, testId).filter((c) => c.meta.deprecated !== true);
}

/** 현장별로 고를 조건을 함께 보인다. 출처 미확정 기준은 수치·기준명까지 내보내지 않는다. */
export function testGuidance(graph: OntologyGraph, test: BaseEntity, workId?: string) {
  const neighbors = graph.neighbors(test.id);
  const criteria = requiresSeparateCriteria(workId, test.id) ? [] : activeCriteria(graph, test.id);
  const verifiedCriteria = criteria.filter((c) => c.meta?.["sourceStatus"] === "verified").map((c) => ({
    id: c.id, name: c.name, condition: c.meta?.["condition"] ?? null, reference: c.meta?.["reference"] ?? null,
  }));
  const materials = neighbors["targetMaterial"] ?? [];
  const rows = materials.length === 1 ? planStandards(materials[0]!, test, workId) : undefined;
  const frequencyInfo = rows
    ? planPreview(rows)
    : { frequency: (test.meta.frequency as string | undefined) ?? null, standardRows: standardRowsOf(test) };
  return {
    ...frequencyInfo,
    timing: test.meta?.["timing"] ?? null,
    evidence: (neighbors["requiresEvidence"] ?? []).map(({ id, name }) => ({ id, name })),
    verifiedCriteria,
    projectRows: projectRowsOf(test, criteria, rows),
    needsProjectCriteria: !verifiedCriteria.length || verifiedCriteria.length < criteria.length ||
      criteria.some((c) => c.meta.fallbackToProject === true || c.meta.operator === "condition_dependent"),
  };
}

/** '해체 압축강도' 속 '압축강도'는 같은 위치의 한 종목이다. 별도로 나온 이름은 지우지 않는다. */
export function mentionedTests(graph: OntologyGraph, text: string, selected?: string) {
  const compact = (s: string) => s.toLowerCase().replace(/\s+/gu, "");
  const sentence = compact(text);
  const names = graph.allOf("TestItem").flatMap((test) =>
    [test.name, ...test.aliases].map((name) => ({ test, name: compact(name) })))
    .filter(({ name }) => name && sentence.includes(name))
    .sort((a, b) => b.name.length - a.name.length);
  const found = new Set<string>();
  let remaining = sentence;
  for (const { name } of names) {
    if (!remaining.includes(name)) continue;
    // 서로 다른 시험이 같은 별칭을 쓸 때는 그 별칭만으로 종목을 단정하지 않는다.
    const matches = names.filter((item) => item.name === name);
    if (selected && matches.some((item) => item.test.id === selected)) found.add(selected);
    else for (const match of matches) found.add(match.test.id);
    remaining = remaining.replaceAll(name, " ");
  }
  return [...found];
}

/** 성적서와 부적합 보고서는 시험 한 종목당 한 기록을 전제로 한다. */
export function conflictingTests(graph: OntologyGraph, observation: string, selected?: string) {
  const ids = mentionedTests(graph, observation, selected);
  return ids.length > 1 || (selected && ids.length && !ids.includes(selected)) ? ids : [];
}
