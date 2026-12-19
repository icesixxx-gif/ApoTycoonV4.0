import type { GameState } from "../core/types";
const labels: Record<string,string> = {energy:"Énergie",scrap:"Ferraille",credits:"Crédits",wood:"Bois",stone:"Pierre",steel:"Acier",food:"Vivres",technology:"Technologie",copper:"Cuivre"};
export function renderHud(state: GameState, root: ParentNode): void {
  const host = root.querySelector("#resource-bar");
  if (!host) return;
  host.replaceChildren();
  for (const [key,value] of Object.entries(state.resources)) {
    const item = document.createElement("div"); item.className="resource";
    const label = document.createElement("span"); label.textContent=labels[key] ?? key;
    const amount = document.createElement("strong"); amount.textContent=String(value);
    item.append(label,amount); host.append(item);
  }
}
