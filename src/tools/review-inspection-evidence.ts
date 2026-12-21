/** 검측 인계 자료를 한 건씩 읽는다. 원자료나 현장 판정을 변경하지 않는다. */
import { FIELD_SCHEMA, isFieldRecord, reviewFieldRecord } from "../lib/inspection-record.js";
import { RECORDS, AUDIT, COOPER, reviewImportedEvidence } from "../lib/inspection-import.js";
import { buildResponse } from "../lib/response.js";
import type { ToolSpec } from "../lib/types.js";
import type { OntologyGraph } from "../ontology/graph.js";
import { mergeBasis, schemaLegalBasisRefs } from "./_compile-common.js";

export const spec: ToolSpec = {
  name: "review_inspection_evidence",
  description: "현장 검측표의 기준과 실측값을 대조해 재확인 항목과 서류 초안을 만든다. 외부 대조 결과도 선택해서 받을 수 있다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      schema: { type: "string", enum: [FIELD_SCHEMA, RECORDS, AUDIT, COOPER], description: "직접 입력은 quality.inspection/1" },
      project: { type: "string", description: "현장" }, inspectionId: { type: "string", description: "현장 안에서 고유한 검측 번호" },
      location: { type: "string", description: "검측 위치와 대상" }, workType: { type: "string", description: "공종" },
      recordRef: { type: "string", description: "이번 검측 기록의 번호 또는 위치" },
      items: { type: "array", items: { type: "object" },
        description: "항목별 id, name, basis, actual(미측정은 null). 수치는 unit과 min 또는 max, 문자는 expected를 지정한다." },
      reviewOnly: { type: "boolean", enum: [true] }, canStart: { type: "boolean", enum: [false] },
      autoPromote: { type: "boolean", enum: [false] },
      checks: { type: "array", items: { type: "object" } },
      trace: { type: "object" }, summary: { type: "object" },
      recheck: { type: "array", items: { type: "string" } },
      cases: { type: "object" }, inputs: { type: "string" }, orchestrator: { type: "string" },
      sessions: { type: "number" }, priorChecks: { type: "number" },
      recordDigest: { type: "string" }, drawingDigest: { type: "string" },
      computed: { type: "object" }, knowledge: { type: "object" }, review: { type: "object" },
    },
    required: ["schema"],
    additionalProperties: true,
  },
};

export function run(input: unknown, graph: OntologyGraph) {
  const { schema, review } = isFieldRecord(input)
    ? { schema: FIELD_SCHEMA, review: reviewFieldRecord(input) }
    : reviewImportedEvidence(input);
  const basis = mergeBasis(
    [{ type: "project_meta", id: schema, priority: 1, sourceStatus: "unknown", note: "제공된 검측 자료. 원본 확인 필요" }],
    ...[...new Set(review.drafts.map((d) => d.docId))].map((docId) => schemaLegalBasisRefs(graph, docId)),
  );
  return buildResponse(spec.name, graph.version,
    { sourceSchema: schema, reviewOnly: true, canStart: false, autoPromote: false, ...review },
    basis, { required: true, reason: "원자료의 진위와 현장 적용 여부, 합격·시정·작업 개시 여부는 담당자가 확인합니다." },
    review.drafts.length ? [
      { tool: "generate_quality_document", reason: "drafts에서 원하는 초안 한 건을 골라 입력하세요." },
      { tool: "review_quality_document", reason: "작성한 서류의 필수 항목과 누락을 확인하세요." },
    ] : []);
}
