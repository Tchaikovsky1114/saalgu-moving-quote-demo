import { main } from './dom.mjs';

async function loadCatalog() {
  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/catalog.json', { signal: controller.signal });
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data?.items) && data.items.length) return data;
      }
    } catch {
      // Keep the saved draft untouched until the catalog is ready.
    } finally {
      clearTimeout(timer);
    }
    main.innerHTML =
      '<section class="card"><p role="alert">품목 목록을 불러오지 못했어요. 연결을 확인해 주세요.</p><button type="button" class="primary block">다시 시도</button></section>';
    const retry = main.querySelector('button');
    await new Promise((resolve) => retry.addEventListener('click', resolve, { once: true }));
    retry.disabled = true;
    retry.textContent = '불러오는 중…';
  }
}
const catalog = await loadCatalog();
export { catalog };
