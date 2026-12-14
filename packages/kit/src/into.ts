export function drawInto(node: HTMLElement, card: HTMLElement): number {
  const scrolled = node.scrollTop;
  const active = document.activeElement;
  const key = active instanceof HTMLElement && node.contains(active) ? active.getAttribute("data-focus") : null;
  const kind = active?.localName === "select" ? "select" : "button";
  const held = [...node.querySelectorAll(kind)].findIndex((b) => b === active);
  for (const name of node.getAttributeNames()) if (name !== "style" && name !== "class") node.removeAttribute(name);
  for (const name of card.getAttributeNames())
    if (name !== "style" && name !== "class") node.setAttribute(name, card.getAttribute(name) ?? "");
  node.className = card.className;
  node.replaceChildren(...card.childNodes);
  const controls = [...node.querySelectorAll(kind)];
  const next = key !== null ? controls.find((b) => b.getAttribute("data-focus") === key) : controls[held];
  next?.focus({ preventScroll: true });
  return scrolled;
}
