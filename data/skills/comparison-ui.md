---
name: Comparison & Picker UI
description: Best practices when building interactive product/food/service pickers from web data
---

1. Search and fetch real options first using search_web / fetch_page.
2. Build a responsive card grid with live client-side search, category/tag filter chips, and price sorting.
3. Include a comparison tray or cart drawer so the user can shortlist items.
4. Wire primary action buttons (e.g. "Select", "Load more", "Refine") to window.workspace.sendAction(action, payload).
