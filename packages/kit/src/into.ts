export function drawInto(node: HTMLElement, card: HTMLElement): number {
  const scrolled = node.scrollTop;
  const active = document.activeElement;
  const key = active instanceof HTMLElement && node.contains(active) ? active.getAttribute("data-focus") : null;
  const held = [...node.querySelectorAll("button")].findIndex((b) => b === active);
  for (const name of node.getAttributeNames()) if (name !== "style" && name !== "class") node.removeAttribute(name);
  for (const name of card.getAttributeNames())
    if (name !== "style" && name !== "class") node.setAttribute(name, card.getAttribute(name) ?? "");
  node.className = card.className;
  node.replaceChildren(...card.childNodes);
  const buttons = [...node.querySelectorAll("button")];
  const next = key !== null ? buttons.find((b) => b.getAttribute("data-focus") === key) : buttons[held];
  next?.focus({ preventScroll: true });
  return scrolled;
}
