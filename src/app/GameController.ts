import { createInitialState } from "../core/GameState";
import type { GameState, Position } from "../core/types";
import { SaveManager } from "../core/SaveManager";
import { PixiMapView } from "../render/PixiMapView";
import { PlanetView } from "../render/PlanetView";
import { ExplorationSystem } from "../systems/ExplorationSystem";
import { MovementSystem } from "../systems/MovementSystem";
import { renderHud } from "../ui/HUD";

export class GameController {
  state: GameState = createInitialState();
  readonly saveManager = new SaveManager();
  private mapView: PixiMapView | null = null;
  private planetView: PlanetView | null = null;
  private exploration = new ExplorationSystem();
  private movement = new MovementSystem();

  constructor(private root: HTMLElement) {}

  async start(): Promise<void> {
    try {
      const saved = await this.saveManager.load();
      if (saved && saved.schemaVersion === 1) this.state = saved;
    } catch (error) {
      console.warn("Chargement de sauvegarde indisponible :", error);
    }
    this.bindUI();
    this.showSurface();
    this.refresh();
  }

  private bindUI(): void {
    this.root.querySelector("#save-button")?.addEventListener("click", async () => {
      try {
        await this.saveManager.save(this.state);
        this.notify("Partie sauvegardée.");
      } catch (error) {
        console.error("Échec de la sauvegarde :", error);
        this.notify("Sauvegarde impossible sur cet appareil.");
      }
    });
    this.root.querySelector("#planet-button")?.addEventListener("click", () => this.showPlanet());
  }

  private getSpace() { return this.state.spaces[this.state.currentPosition.spaceId]; }
  private getLevel() {
    return this.getSpace().levels.find((level) => level.id === this.state.currentPosition.levelId)!;
  }

  private async showSurface(): Promise<void> {
    this.destroyViews();
    const space = this.getSpace();
    const subtitle = space.type === "surface" ? "Surface · une case représente 100 m × 100 m" : `${space.type} · navigation case par case`;
    this.setHeading(space.name, subtitle);
    const viewport = this.root.querySelector<HTMLElement>("#viewport")!;
    this.mapView = new PixiMapView(
      viewport,
      this.getLevel(),
      (x, y) => this.selectCell(x, y),
      { x: this.state.currentPosition.x, y: this.state.currentPosition.y }
    );
    await this.mapView.init();
    this.refresh();
  }

  private async showPlanet(): Promise<void> {
    this.destroyViews();
    this.setHeading("Vue planétaire", "Sélection du secteur de départ");
    const viewport = this.root.querySelector<HTMLElement>("#viewport")!;
    this.planetView = new PlanetView(viewport, () => {
      this.state.currentPosition = { worldId: "world-01", spaceId: "surface-01", levelId: "surface-ground", x: 5, y: 5 };
      this.showSurface();
    });
    await this.planetView.init();
    this.setText("#view-help", "Fais glisser pour faire tourner la planète. Sélectionne le secteur lumineux pour rejoindre la surface.");
    this.refresh();
  }

  private destroyViews(): void {
    this.mapView?.destroy(); this.mapView = null;
    this.planetView?.destroy(); this.planetView = null;
    this.root.querySelector("#viewport")!.replaceChildren();
  }

  private selectCell(x: number, y: number): void {
    this.state.selectedCell = { x, y };
    const cell = this.getLevel().cells[y]?.[x];
    if (!cell) return;
    const pos = this.state.currentPosition;
    const adjacent = Math.abs(pos.x - x) + Math.abs(pos.y - y) === 1;
    const revealed = cell.visibility === "revealed" || cell.visibility === "restored";
    const inspection = this.root.querySelector("#inspection")!;
    inspection.innerHTML = `<strong>${cell.label ?? cell.terrain}</strong><p class="muted">Coordonnées ${x}, ${y} · ${cell.visibility}</p><p class="muted">${cell.resource ? `Ressource : ${cell.resource} (${cell.amount ?? 0})` : cell.walkable ? "Terrain accessible." : "Obstacle."}</p>`;
    const actions = this.root.querySelector<HTMLElement>("#actions")!;
    actions.replaceChildren();
    if (adjacent && cell.visibility === "adjacent") {
      this.addAction(actions, "Explorer (−5 énergie)", () => {
        const result = this.exploration.explore(this.state, { ...this.state.currentPosition, x, y });
        if (!result.ok) {
          this.notify(result.reason === "insufficient-energy" ? "Énergie insuffisante." : "Cette case n'est plus accessible depuis votre position actuelle.");
          return;
        }
        this.mapView?.setPlayer(x, y);
        this.mapView?.refresh();
        this.mapView?.highlight(x, y);
        this.refresh();
      });
    } else if (revealed && cell.walkable) {
      this.addAction(actions, "Se déplacer", () => {
        const current = this.state.currentPosition;
        const next: Position = { ...current, x, y };
        if (this.movement.canMove(this.state, next)) {
          this.state.currentPosition = next;
          this.state.selectedCell = { x, y };
          this.mapView?.setPlayer(x, y);
          this.mapView?.highlight(x, y);
          this.refresh();
        } else {
          this.notify("Déplacement impossible depuis cette position.");
        }
      });
    }
    this.mapView?.highlight(x, y);
  }

  private travelThroughConnector(connectorId: string): void {
    const connector = Object.values(this.state.spaces).flatMap(space => space.connectors).find(item => item.id === connectorId);
    if (!connector || !connector.unlocked) return;
    this.state.currentPosition = { ...connector.to };
    this.state.selectedCell = null;
    this.state.log.unshift(`Passage emprunté : ${connector.label}.`);
    this.showSurface();
  }

  private addAction(parent: HTMLElement, label: string, action: () => void): void {
    const button = document.createElement("button");
    button.className = "primary"; button.textContent = label; button.addEventListener("click", action);
    parent.append(button);
  }

  private refresh(): void {
    renderHud(this.state, this.root);
    const p = this.state.currentPosition;
    this.setText("#position", `${p.spaceId} · ${p.levelId} · ${p.x}, ${p.y}`);
    this.setText("#location-path", "Monde : " + p.worldId);
    this.setText("#log", this.state.log.slice(0, 6).join("\n"));
    const actions = this.root.querySelector<HTMLElement>("#actions");
    if (actions) {
      actions.replaceChildren();
      const p = this.state.currentPosition;
      const connectors = Object.values(this.state.spaces).flatMap(space => space.connectors)
        .filter(connector => connector.unlocked && connector.from.worldId === p.worldId && connector.from.spaceId === p.spaceId && connector.from.levelId === p.levelId && connector.from.x === p.x && connector.from.y === p.y);
      if (connectors.length) connectors.forEach(connector => this.addAction(actions, `${connector.label} →`, () => this.travelThroughConnector(connector.id)));
      else actions.innerHTML = '<span class="muted">Aucun passage connecté à cette position.</span>';
    }
  }
  private setHeading(title: string, subtitle: string): void {
    this.setText("#view-title", title); this.setText("#view-subtitle", subtitle);
  }
  private setText(selector: string, text: string): void {
    const el = this.root.querySelector(selector);
    if (el) el.textContent = text;
  }
  private notify(message: string): void {
    const toast = this.root.querySelector<HTMLElement>("#toast");
    if (!toast) return;
    toast.textContent = message; toast.classList.add("visible");
    window.setTimeout(() => toast.classList.remove("visible"), 2200);
  }
}
