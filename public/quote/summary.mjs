const summaryChanges = new Set();
function itemHighlightRows(root, changes) {
  return [
    ...root.querySelectorAll(
      '.catalog-row[data-action="open-item"],.catalog-row[data-base-id],.manual-item-row,.selected-row,.review-tap-row,.review-fixed-row,.review-confirmation[data-category]',
    ),
  ].filter((row) => {
    if (row.classList.contains('catalog-row') || row.classList.contains('review-fixed-row'))
      return changes.has('base:' + (row.dataset.baseId || row.dataset.id));
    if (row.classList.contains('review-confirmation')) return changes.has('category:' + row.dataset.category);
    if (row.dataset.ids) {
      try {
        return JSON.parse(row.dataset.ids).some((id) => changes.has('item:' + id));
      } catch {}
    }
    return changes.has('item:' + (row.dataset.itemId || row.dataset.id));
  });
}
export { summaryChanges, itemHighlightRows };
