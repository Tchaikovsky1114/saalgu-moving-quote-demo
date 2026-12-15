import assert from 'node:assert/strict';
export async function chooseSelect(control, value) {
  const trigger = control.locator('..').locator('[data-select-trigger]');
  await trigger.click();
  const menu = control.page().locator('[data-select-menu]');
  await menu.waitFor({ state: 'visible' });
  const list = menu.locator('[role="option"]');
  const i = await list.evaluateAll(
    (nodes, v) => nodes.findIndex((n) => n.dataset.value === v),
    String(value),
  );
  assert.ok(i >= 0, 'missing option ' + value);
  await list.nth(i).click();
  await menu.waitFor({ state: 'detached' });
}
