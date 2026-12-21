// kbd: 00-index.md#1-5
// 서류의 식별값만 대조한다. 같은 제품의 증빙인지 확인하기 전에는 초안으로 옮기지 않는다.
import type { BaseEntity } from "../ontology/schema.js";
import { evidenceText } from "./draft.js";

const SOURCES = ["approval", "delivery", "certificate"] as const;
const LOT_SOURCES = ["delivery", "certificate"] as const;
const LABELS = { approval: "승인자료", delivery: "납품서", certificate: "시험성적서" };
const FIELDS = {
  sourceRef: "원본 식별값", material: "자재", specification: "규격", supplier: "공급원", lot: "로트",
};
type Source = typeof SOURCES[number];
type Field = keyof typeof FIELDS;
export type MaterialReceipt = Partial<Record<Source, Partial<Record<Field, string>>>>;

function documentSchema(source: Source) {
  return {
    type: "object", description: LABELS[source], additionalProperties: false,
    properties: {
      sourceRef: { type: "string", description: "이 문서만의 원본 번호 또는 파일과 쪽 위치" },
      material: { type: "string", description: "같은 표기로 적은 자재명 또는 자재 id" },
      specification: { type: "string", description: "원본에 적힌 제품 규격" },
      supplier: { type: "string", description: "원본에 적힌 공급원" },
      ...(source === "approval" ? {} : { lot: { type: "string", description: "로트 번호. 앞자리 0을 보존한다." } }),
    },
  };
}

export const receiptSchema = {
  type: "object", additionalProperties: false,
  description: "반입 로트 한 건의 원본별 식별값. 받지 못한 서류나 빈 항목은 생략하면 대조를 보류한다.",
  properties: Object.fromEntries(SOURCES.map((source) => [source, documentSchema(source)])),
};

// 조회용 부분 일치는 증빙을 연결할 때 쓰지 않는다. 서로 다른 등급 별칭도 같은 자재로 합치지 않는다.
function sameMaterial(mat: BaseEntity | undefined, requested: string, value: string) {
  if (mat?.type !== "Material") return false;
  const names = [mat.id, mat.name];
  const query = requested.trim();
  const known = [...names, ...(mat.aliases ?? [])];
  return known.includes(query) && known.includes(value) &&
    (query === value || names.includes(query) || names.includes(value));
}

export function reviewReceipt(receipt: MaterialReceipt, requested: string, mat?: BaseEntity) {
  const checks = (Object.keys(FIELDS) as Field[]).map((field) => {
    const sources: readonly Source[] = field === "lot" ? LOT_SOURCES : SOURCES;
    const values = Object.fromEntries(sources.map((source) => [source, evidenceText(receipt[source]?.[field]) || null]));
    const missing = sources.filter((source) => !values[source]);
    const observed = Object.values(values).filter((v): v is string => v !== null);
    const distinct = new Set(observed).size;
    const issues: string[] = [];
    if (missing.length) issues.push(`${missing.map((s) => LABELS[s]).join("·")}에 ${FIELDS[field]} 정보가 없습니다.`);
    if (field === "sourceRef") {
      if (distinct < observed.length) issues.push("같은 원본 식별값이 여러 서류에 쓰였습니다. 서류별 원본 위치를 확인하세요.");
    } else {
      if (distinct > 1) issues.push(`서류에 적힌 ${FIELDS[field]} 값이 다릅니다. 원본을 대조하세요.`);
      if (field === "material" && (!mat || observed.some((v) => !sameMaterial(mat, requested, v)))) {
        issues.push("조회한 자재와 서류의 자재가 같은지 확인하세요. 정확한 자재명 또는 자재 id가 필요합니다.");
      }
    }
    return { field, values, missing, issues };
  });
  const recheck = checks.filter((check) => check.issues.length);
  const drafts: { docId: string; formValues: Record<string, string> }[] = [];
  if (!recheck.length) {
    // 공급원과 제조업체는 다를 수 있다. 문서 참조를 첨부 실적이나 성적서 번호로 쓰지 않는다.
    const approval = receipt.approval!;
    drafts.push({ docId: "material_source_approval", formValues: {
      productName: approval.material!, specification: approval.specification!,
    } });
    if (mat?.id === "material.ready_mixed_concrete") {
      drafts.push({ docId: "concrete_delivery_record", formValues: {
        supplier: receipt.delivery!.supplier!, strengthGrade: receipt.delivery!.specification!,
      } });
    }
  }
  return {
    status: recheck.length ? "held" : "matched", checks, recheck, drafts,
    reviewOnly: true, canUse: false, autoApprove: false,
    guidance: recheck.length ? "서류가 누락되거나 일치하지 않아 작성을 보류했습니다. 원자료를 확인하세요."
      : "서류의 식별값만 일치합니다. 원본 진위와 시험 결과, 자재 성능과 사용 여부는 담당자가 확인하세요.",
  };
}
