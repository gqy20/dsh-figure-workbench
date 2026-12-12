import * as React from 'react';
import { welchPlan, type RecordRow, type Plan, type Research, type View } from '../../shared/research';
import type { EvidenceRecord } from '../../shared/types';
import { EVIDENCE_LABELS, DEFAULT_EVIDENCE_FIELDS } from '../../shared/figure';

export function WelchAction({
  p,
  rows,
  disabled,
  start,
}: {
  p: Research;
  rows: RecordRow[];
  disabled: boolean;
  start: (plan: Plan) => void;
}) {
  const configured = p.policy.study?.task;
  const columns = rows[0]?.cleaned ? Object.keys(rows[0].cleaned) : p.profiles[0].columns;
  const mapping = configured?.mapping ?? { sampleId: 'sample_id', group: 'group', value: 'value' };
  if (!Object.values(mapping).every((k) => columns.includes(k))) return null;
  const pair =
    configured?.primaryPair ??
    Array.from(
      new Set(rows.map((r) => String((r.cleaned ?? r.raw)[mapping.group] ?? '').trim()).filter(Boolean)),
    );
  if (pair.length !== 2) return null;
  return (
    <button
      className="fw-welch fw-link"
      disabled={disabled}
      title={pair.join(' 与 ') + ' · ' + mapping.value + ' · 双侧 Welch t 检验'}
      onClick={() =>
        start(welchPlan(configured ?? { mapping, primaryPair: [pair[0], pair[1]] }, p.policy.study?.colors))
      }
    >
      Welch 检验
    </button>
  );
}
export function EvidenceFields({
  view,
  value,
  onChange,
}: {
  view: View;
  value: EvidenceRecord[];
  onChange: (records: EvidenceRecord[]) => void;
}) {
  const ids = view.version!.requiredEvidence;
  if (!ids.length) return null;
  return (
    <section className="fw-proof">
      <h3>剔除证据</h3>
      {ids.map((sampleId) => {
        const row = value.find((e) => e.sampleId === sampleId) ??
          view.evidence?.find((e) => e.sampleId === sampleId) ??
          view.project?.policy.study?.evidence.find((e) => e.sampleId === sampleId) ?? {
            sampleId,
            device: '',
            failure: '',
            source: '',
            recordedAt: '',
            status: 'missing',
          };
        return (
          <fieldset key={sampleId}>
            <legend>{sampleId}</legend>
            {(view.project?.policy.study?.requirements?.evidenceFields ?? DEFAULT_EVIDENCE_FIELDS).map(
              (field) => (
                <label key={field}>
                  {EVIDENCE_LABELS[field]}
                  <input
                    aria-label={sampleId + ' ' + EVIDENCE_LABELS[field]}
                    value={row[field as keyof EvidenceRecord] ?? ''}
                    onChange={(e) =>
                      onChange([
                        ...value.filter((item) => item.sampleId !== sampleId),
                        { ...row, [field]: e.target.value, status: 'documented' },
                      ])
                    }
                  />
                </label>
              ),
            )}
          </fieldset>
        );
      })}
    </section>
  );
}
