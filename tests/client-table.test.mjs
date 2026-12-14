import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { elements, fixture, mount, pick, projectView } from './client-harness.mjs';

test('the raw table renders one page for ten thousand rows', async (t) => {
  const host = await fixture(t);
  const panel = host.open('first');
  panel.render();
  const rows = Array.from({ length: 10000 }, (_, index) => ({
    id: index + 1,
    file: 0,
    sheet: '',
    row: index + 2,
    raw: { sample: 'S' + index, group: 'A', value: String(index) },
    mapped: { x: 'A', y: index, series: 'A' },
  }));
  const view = projectView('alpha', 'v2', [{ id: 'p1', records: [1] }]);
  view.output.rows = rows;
  host.take('view', 'alpha').reply(view);
  await setImmediate();
  pick(panel.render(), '数据').onClick();
  const dataElement = elements(panel.render()).find(({ type }) => type.name === 'DataRecords');
  assert.ok(dataElement, '没有渲染数据记录组件');
  const dataView = mount({ type: dataElement.type, props: dataElement.props });
  const recordElement = elements(dataView.render()).find(
    ({ type }) => type.name === 'RecordTable',
  );
  assert.ok(recordElement, '没有渲染原始数据表');
  assert.equal(recordElement.props.rows.length, 15, '一万行只应取 15 行');
  const recordView = mount({ type: recordElement.type, props: recordElement.props });
  const table = elements(recordView.render()).find(
    ({ props }) => props.className === 'fw-data-table',
  );
  assert.ok(table, '没有渲染原始数据表');
  assert.equal(
    elements(table).filter(({ type }) => type === 'tr').length,
    16,
    '一万行只应渲染表头和 15 行',
  );
});
