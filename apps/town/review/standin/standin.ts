import { fromTown, leave, tell } from "@sequoia-leaf/kit/shell.ts";

const on = (id: string, fn: () => void): void => {
  document.getElementById(id)?.addEventListener("click", fn);
};

on("leave", leave);
on("news", () => {
  tell({ town: "news", text: "The stand-in game says hello.", tone: "leaf" });
});
fromTown((msg) => {
  const heard = document.getElementById("heard");
  if (heard)
    heard.textContent =
      msg.town === "purse"
        ? `The town said: ${msg.purse.leaf} Leaf, ${msg.purse.coins} Coins.`
        : "The town said: closing.";
});
if (!new URLSearchParams(location.search).has("silent")) tell({ town: "ready" });
