/**
 * Tool: get_material_quality_profile
 */

import { searchEntities } from '../ontology/resolver.js';
import { buildResponse, entityBasis } from './_response.js';
import { dutyBlock, mergeBasis, schemaLegalBasisRefs } from './_compile-common.js';
import { testGuidance } from '../knowledge/work-tests.js';
import { receiptSchema, reviewReceipt, type MaterialReceipt } from '../lib/material-receipt.js';
import type { ToolSpec } from '../lib/types.js';
import type { OntologyGraph } from '../ontology/graph.js';

export const spec: ToolSpec = {
  name: 'get_material_quality_profile',
  description:
    '자재 하나의 시험·증빙·기준·관련 리스크·부적합을 반환한다. receipt를 주면 승인자료·납품서·시험성적서의 자재·규격·공급원과 납품서·성적서의 로트를 대조한다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]',
  inputSchema: {
    type: 'object',
    properties: {
      material: { type: 'string', description: '자재 id(material.*) 또는 자연어 표현' },
      receipt: receiptSchema,
    },
    required: ['material'],
  },
};

export interface MaterialProfileArgs {
  material: string;
  receipt?: MaterialReceipt;
}

export function run(args: MaterialProfileArgs, graph: OntologyGraph) {
  const { material } = args ?? ({ material: '' } as MaterialProfileArgs);
  if (!material) throw new Error('material은 필수입니다.');

  const matId = graph.get(material) ? material : searchEntities(graph, material, 'Material', 1)[0]?.id;
  const mat = matId ? graph.get(matId) : undefined;
  const receipt = args.receipt ? reviewReceipt(args.receipt, material, mat) : undefined;
  const refs = receipt?.checks.find((check) => check.field === 'sourceRef')?.values ?? {};
  const originals = Object.entries(refs).flatMap(([key, ref]) => typeof ref === 'string' && ref ? [{
    type: 'project_meta', id: `receipt.${key}`, priority: 1, note: ref, sourceStatus: 'unknown' as const,
  }] : []);
  if (!mat || mat.type !== 'Material') {
    return buildResponse(
      'get_material_quality_profile',
      graph.version,
      { input: material, profile: null, ...(receipt ? { receipt } : {}) },
      [{ type: 'ontology_meta', id: mat ? 'not_material' : 'no_match', priority: 3 }, ...originals],
      { required: true, reason: mat ? `id ${matId}는 Material이 아닙니다.` : `자재 해석 실패: ${material}` },
    );
  }

  const n1 = graph.neighbors(mat.id);
  const tests = (n1['requiresTest'] ?? []).map((t) => {
    const guidance = testGuidance(graph, t);
    return {
      id: t.id, name: t.name, method: t.meta.method ?? null,
      ...guidance, requiredEvidence: guidance.evidence,
      typicalAcceptance: guidance.needsProjectCriteria ? null : t.meta.typicalAcceptance ?? null,
    };
  });
  const documents = (n1['requiresDocument'] ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    mandatory: Boolean(d.meta?.['mandatory']),
  }));
  const standards = (n1['requiresStandard'] ?? []).map((s) => ({ id: s.id, name: s.name }));

  const incoming = graph
    .incoming(mat.id)
    .filter((x) => x.relation === 'usesMaterial')
    .map((x) => ({ id: x.from.id, name: x.from.name }));

  const ncrs = graph
    .incoming(mat.id)
    .filter((x) => x.relation === 'relatedMaterial' && x.from.type === 'Nonconformance')
    .map((x) => ({ id: x.from.id, name: x.from.name }));

  const result = {
    material: { id: mat.id, name: mat.name, category: (mat.meta?.['category'] as string | undefined) ?? null },
    ...(receipt ? { receipt } : {}),
    tests,
    documents,
    standards,
    relatedWorks: incoming,
    possibleNonconformance: ncrs,
    // 자재가 현장에 들어올 때 감리가 할 일(송장 확인·수량 검사·검수부 기록·공인계량소 계량 등) — 사업관리지침 검수ㆍ관리 조 전체
    ...dutyBlock(['tool:get_material_quality_profile']),
  };

  const basisIds = [
    mat.id,
    ...tests.map((t) => t.id),
    ...tests.flatMap((t) => t.requiredEvidence.map((d) => d.id)),
    ...tests.flatMap((t) => t.verifiedCriteria.map((c) => c.id)),
    ...documents.map((d) => d.id),
    ...standards.map((s) => s.id),
    ...incoming.map((w) => w.id),
    ...ncrs.map((n) => n.id),
  ];

  const drafts = receipt?.drafts ?? [];
  return buildResponse('get_material_quality_profile', graph.version, result,
    mergeBasis(entityBasis(basisIds, 1), originals, ...drafts.map((draft) => schemaLegalBasisRefs(graph, draft.docId))),
    receipt ? { required: true, reason: receipt.guidance } : undefined,
    receipt ? drafts.map((draft) => ({ tool: 'review_quality_document', args: draft, reason: '원본과 대조하고 초안의 빠진 항목을 확인하세요.' })) : undefined);
}
