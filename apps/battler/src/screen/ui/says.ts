export function lineGone(line: Element): void {
  line.classList.add("gone");
  const says = line.parentElement;
  if (says && [...says.children].every((c) => c.classList.contains("gone"))) says.replaceChildren();
}
