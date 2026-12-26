import { createInitialState } from "../core/GameState";
import type { ArchetypeId, CityEntityType, GameState, Level, Resources, TerrainType } from "../core/types";
import { SaveManager } from "../core/SaveManager";
import { CityMapView } from "../render/CityMapView";
import { CityManagementSystem } from "../systems/CityManagementSystem";
import { CHARACTER_RULES, CharacterSystem } from "../systems/CharacterSystem";
import { ChallengeSystem, type D20Result } from "../systems/ChallengeSystem";
import { ARCHETYPES, CHARACTER_STATS, type CharacterStat } from "../data/archetypes";
import { BRIDGE_COST, MAX_ENERGY, RATION_COST, RATION_ENERGY_GAIN, RATION_FATIGUE_RECOVERY, REFIT } from "../data/balance";
import { INTERIORS, type InteriorChallenge, type InteriorRoom } from "../data/interiors";
import { getBridgeRoute } from "../data/world";

const RESOURCE_LABELS: Partial<Record<keyof Resources, string>> = {
  energy: "Énergie", credits: "Crédits", scrap: "Ferraille", wood: "Bois",
  stone: "Pierre", steel: "Acier", food: "Vivres", technology: "Composants"
};
const BUILDING_TYPES = new Set<CityEntityType>(["house", "shop", "workshop", "apartment", "warehouse", "factory", "police", "hospital", "mall"]);
const FIELD_TYPES = new Set<CityEntityType>(["prairie", "forest", "hills", "mountain"]);
const OUTDOOR_TERRAINS = new Set<TerrainType>(["grass", "road", "prairie", "forest", "hills", "mountain", "rock", "empty"]);
const ARCHETYPE_ICONS: Record<ArchetypeId, string> = {
  warrior: "⚔", scout: "⌖", thief: "◈", technical: "⚙"
};
const STAT_ICONS: Record<CharacterStat, string> = {
  strength: "⚔", constitution: "♥", agility: "➤", perception: "◉"
};
const MAX_LOG_ENTRIES = 100;

interface ChallengeSession {
  roomId: string;
  useAdvantage: boolean;
  useItem: boolean;
  lastRoll: D20Result | null;
  rerolled: boolean;
  itemBonus: number;
  itemName?: string;
  rolling: boolean;
}

function createD20Element(value: number, rolling: boolean): HTMLElement {
  const die = document.createElement("div");
  die.className = `d20${rolling ? " is-rolling" : ""}`;
  die.setAttribute("role", "img");
  die.setAttribute("aria-label", rolling ? "Dé à vingt faces en cours de lancer" : `Résultat du dé : ${value}`);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 120 120");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<defs><linearGradient id="d20-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe8a0"/><stop offset=".48" stop-color="#d89a43"/><stop offset="1" stop-color="#8f452d"/></linearGradient></defs>
    <path d="M60 5 108 39 90 101 30 101 12 39Z" fill="url(#d20-body)" stroke="#fff0bd" stroke-width="2"/>
    <path d="m60 5-9 37 57-3M60 5 12 39l39 3m9-37 9 37 21 59m-30-59-30 59m30-59 30 59m-30-59-39-3m39 3 39-3m-39 3-9 59m9-59 9 59" fill="none" stroke="#70452b" stroke-width="1.5" opacity=".8"/>
    <path d="m60 5 9 37 39-3-18 62H30L12 39Z" fill="none" stroke="#fff1bc" stroke-width=".8" opacity=".65"/>`;
  const face = document.createElementNS("http://www.w3.org/2000/svg", "text");
  face.setAttribute("x", "60");
  face.setAttribute("y", "69");
  face.setAttribute("text-anchor", "middle");
  face.setAttribute("dominant-baseline", "middle");
  face.setAttribute("class", "d20-value");
  face.textContent = String(value);
  svg.append(face);
  die.append(svg);
  return die;
}

export class CityDemoController {
  private state: GameState = createInitialState();
  private readonly saveManager = new SaveManager();
  private readonly management = new CityManagementSystem();
  private readonly characterSystem = new CharacterSystem();
  private readonly challengeSystem = new ChallengeSystem();
  private mapView: CityMapView | null = null;
  private selectedCell: { x: number; y: number } | null = null;
  private currentInteriorId: string | null = null;
  private selectedRoomId: string | null = null;
  private activeChallenge: ChallengeSession | null = null;
  private diceAnimationInterval = 0;
  private diceAnimationTimeout = 0;
  private toastTimeout = 0;
  private diceAnimationId = 0;
  private lastTick = performance.now();
  private suppressNextMapSelect = false;
  private consumeOutsideClick = false;

  constructor(private root: HTMLElement) {}

  async start(): Promise<void> {
    try {
      const saved = await this.saveManager.load();
      if (saved?.schemaVersion === 5) this.state = saved;
    } catch (error) {
      console.warn("Sauvegarde locale indisponible :", error);
    }
    this.currentInteriorId = null;
    this.activeChallenge = null;
    const interiorView = this.root.querySelector<HTMLElement>("#interior-view");
    if (interiorView) interiorView.hidden = true;
    this.root.querySelector("#save-btn")?.addEventListener("click", () => void this.save());
    this.root.querySelector("#reset-btn")?.addEventListener("click", () => this.reset());
    this.root.querySelector("#character-btn")?.addEventListener("click", () => this.openCharacterPanel());
    this.root.querySelector<HTMLButtonElement>("#fullscreen-btn")?.addEventListener("click", () => void this.toggleFullscreen());
    this.root.querySelector<HTMLButtonElement>("#sidebar-toggle")?.addEventListener("click", () => this.toggleSidebar());
    document.addEventListener("fullscreenchange", () => this.updateFullscreenButton());
    this.root.querySelectorAll<HTMLButtonElement>("[data-character-tab]").forEach(button => {
      button.addEventListener("click", () => this.selectCharacterTab(button.dataset.characterTab ?? "profile"));
    });
    this.root.querySelector("#settings-close")?.addEventListener("click", () => this.closeSettingsPanel());
    this.root.querySelector("#settings-backdrop")?.addEventListener("pointerdown", event => { if (event.target === event.currentTarget) this.closeSettingsPanel(); });
    this.root.querySelector("#settings-open-sidebar")?.addEventListener("click", () => this.openSettingsPanel());
    this.root.querySelector("#settings-save")?.addEventListener("click", () => void this.save());
    this.root.querySelector("#settings-new")?.addEventListener("click", () => this.reset());
    this.root.querySelector("#settings-export")?.addEventListener("click", () => this.exportSave());
    this.root.querySelector("#settings-import")?.addEventListener("click", () => {
      this.root.querySelector<HTMLInputElement>("#settings-import-file")?.click();
    });
    this.root.querySelector<HTMLInputElement>("#settings-import-file")?.addEventListener("change", event => {
      const input = event.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      if (file) void this.importSave(file);
      input.value = "";
    });
    this.root.querySelector<HTMLSelectElement>("#archetype-select")?.addEventListener("change", event => {
      const id = (event.currentTarget as HTMLSelectElement).value as ArchetypeId;
      if (!this.isAtBunker()) {
        this.renderCharacter();
        this.showResult("Le changement d’archétype se prépare uniquement au Bunker 7.", true);
        return;
      }
      this.characterSystem.selectArchetype(this.state.character, id);
      this.mapView?.update(this.level, this.state.currentPosition, this.state.entities, id);
      this.renderCharacter();
      this.renderInterior();
      this.pushLog(`Archétype du chef d’expédition : ${ARCHETYPES[id].name}.`);
      this.renderLog();
      void this.save(false);
    });
    this.root.querySelector("#rest-character")?.addEventListener("click", () => this.restAtBunker());
    this.root.querySelector("#take-ration")?.addEventListener("click", () => this.takeRation());
    this.root.querySelector("#deposit-bunker")?.addEventListener("click", () => this.depositToBunker());
    this.root.querySelector("#zoom-in")?.addEventListener("click", () => this.mapView?.zoomBy(1.35));
    this.root.querySelector("#zoom-out")?.addEventListener("click", () => this.mapView?.zoomBy(1 / 1.35));
    this.root.querySelector("#recenter-map")?.addEventListener("click", () => this.mapView?.recenter());
    this.root.querySelector("#context-close")?.addEventListener("click", () => this.closeContextMenu(true));
    this.root.addEventListener("pointerdown", event => {
      if (!this.isContextMenuOpen()) {
        this.suppressNextMapSelect = false;
        this.consumeOutsideClick = false;
        return;
      }
      const menu = this.root.querySelector<HTMLElement>("#context-menu");
      const actionMenu = this.root.querySelector<HTMLElement>("#action-menu");
      const target = event.target as Node;
      if (menu?.contains(target) || actionMenu?.contains(target)) return;

      const mapViewport = this.root.querySelector<HTMLElement>("#map-viewport");
      const onMap = Boolean(mapViewport?.contains(target));
      this.closeContextMenu(true);
      if (onMap) {
        this.suppressNextMapSelect = true;
      } else {
        this.consumeOutsideClick = true;
        event.preventDefault();
        event.stopPropagation();
      }
    }, { capture: true });
    this.root.addEventListener("pointerup", event => {
      if (this.consumeOutsideClick) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (this.suppressNextMapSelect) {
        window.setTimeout(() => { this.suppressNextMapSelect = false; }, 0);
      }
    }, { capture: true });
    this.root.addEventListener("pointercancel", () => {
      this.suppressNextMapSelect = false;
      this.consumeOutsideClick = false;
    }, { capture: true });
    this.root.addEventListener("click", event => {
      if (!this.consumeOutsideClick) return;
      this.consumeOutsideClick = false;
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true });
    this.root.querySelector("#exit-interior")?.addEventListener("click", () => this.exitInterior());
    window.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      if (this.isContextMenuOpen()) {
        this.closeContextMenu(true);
        return;
      }
      const settingsBackdrop = this.root.querySelector<HTMLElement>("#settings-backdrop");
      if (settingsBackdrop && !settingsBackdrop.hidden) {
        this.closeSettingsPanel();
      }
    });
    this.mountMap();
    this.render();
    window.setInterval(() => this.tick(), 1000);
  }

  private get level(): Level {
    const position = this.state.currentPosition;
    return this.state.spaces[position.spaceId].levels.find(item => item.id === position.levelId)!;
  }

  private pushLog(message: string): void {
    this.state.log.unshift(message);
    if (this.state.log.length > MAX_LOG_ENTRIES) {
      this.state.log.length = MAX_LOG_ENTRIES;
    }
  }

  private openCharacterPanel(tab = "profile"): void {
    this.selectCharacterTab(tab);
    this.renderCharacter();
    this.focusSidebarSection("#character-menu");
  }

  private selectCharacterTab(tab: string): void {
    this.root.querySelectorAll<HTMLElement>("[data-character-tab]").forEach(button => button.classList.toggle("is-active", button.dataset.characterTab === tab));
    this.root.querySelectorAll<HTMLElement>("[data-character-view]").forEach(view => view.classList.toggle("is-active", view.dataset.characterView === tab));
  }

  private openSettingsPanel(): void {
    this.root.querySelector<HTMLElement>("#settings-backdrop")!.hidden = false;
  }

  private closeSettingsPanel(): void {
    const backdrop = this.root.querySelector<HTMLElement>("#settings-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  private focusSidebarSection(selector: string): void {
    this.root.querySelector<HTMLElement>(selector)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  private toggleSidebar(): void {
    const layout = this.root.querySelector<HTMLElement>("#game-layout");
    const button = this.root.querySelector<HTMLButtonElement>("#sidebar-toggle");
    if (!layout || !button) return;
    const collapsed = layout.classList.toggle("sidebar-collapsed");
    const label = collapsed ? "Ouvrir le menu latéral" : "Fermer le menu latéral";
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn("Plein écran indisponible sur cet appareil :", error);
      this.showResult("Le plein écran n’est pas disponible dans ce navigateur.", true);
    }
    this.updateFullscreenButton();
  }

  private updateFullscreenButton(): void {
    const button = this.root.querySelector<HTMLButtonElement>("#fullscreen-btn");
    if (!button) return;
    const icon = button.querySelector("span");
    const label = button.querySelector("small");
    const active = Boolean(document.fullscreenElement);
    if (icon) icon.textContent = active ? "◱" : "⛶";
    if (label) label.textContent = active ? "Quitter" : "Plein écran";
    button.setAttribute("aria-label", active ? "Quitter le plein écran" : "Activer le plein écran");
  }

  private renderCharacter(): void {
    const character = this.state.character;
    const archetype = ARCHETYPES[character.archetypeId];
    const select = this.root.querySelector<HTMLSelectElement>("#archetype-select");
    if (!select) return;
    if (select.options.length !== Object.keys(ARCHETYPES).length) {
      select.replaceChildren(...Object.values(ARCHETYPES).map(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        return option;
      }));
    }
    select.value = character.archetypeId;
    this.setText("#character-title", archetype.name);
    const archetypeIcon = this.root.querySelector<HTMLElement>("#character-archetype-icon");
    if (archetypeIcon) {
      archetypeIcon.textContent = ARCHETYPE_ICONS[character.archetypeId];
      archetypeIcon.title = archetype.name;
    }
    select.setAttribute("aria-label", "Archétype du chef");
    const health = this.characterSystem.healthIndex(character);
    const fatigueBar = this.root.querySelector<HTMLProgressElement>("#character-fatigue");
    const healthBar = this.root.querySelector<HTMLProgressElement>("#character-health");
    if (fatigueBar) fatigueBar.value = character.fatigue;
    if (healthBar) healthBar.value = health;
    this.setText("#character-fatigue-value", `${Math.round(character.fatigue)} / 100`);
    this.setText("#character-health-value", `${health} / 100`);
    const stats = this.root.querySelector<HTMLElement>("#character-stats")!;
    stats.replaceChildren(...CHARACTER_STATS.map(stat => {
      const item = document.createElement("div"); item.className = "character-stat";
      const icon = document.createElement("span");
      icon.className = "character-stat-icon";
      icon.setAttribute("role", "img");
      icon.setAttribute("aria-label", stat.label);
      icon.textContent = STAT_ICONS[stat.id];
      const base = archetype.attributes[stat.id];
      const permBonus = character.permanentBonuses?.[stat.id] ?? 0;
      const bonus = archetype.challengeBonus[stat.id] ?? 0;
      const totalBase = base + permBonus;
      item.title = permBonus > 0 ? `${stat.label} (inclut +${permBonus} permanent)` : stat.label;
      const value = document.createElement("strong");
      value.textContent = bonus ? `${totalBase}+${bonus}` : `${totalBase}`;
      item.append(icon, value);
      return item;
    }));
    const inventory = this.root.querySelector<HTMLElement>("#character-inventory");
    if (inventory) {
      inventory.replaceChildren();
      const entries = Object.entries(character.inventory ?? {}).filter(([, count]) => count > 0);
      if (!entries.length) {
        const empty = document.createElement("p"); empty.className = "muted"; empty.textContent = "Aucun objet. Fouille les bâtiments pour trouver du matériel."; inventory.append(empty);
      } else entries.forEach(([name, count]) => {
        const item = document.createElement("div"); item.className = "inventory-item";
        const text = document.createElement("span"); text.textContent = name;
        const badge = document.createElement("strong"); badge.textContent = `×${count}`;
        item.append(text, badge);
        if (name === "Ration compacte") {
          const use = document.createElement("button"); use.type = "button"; use.className = "tool-button"; use.textContent = "Utiliser";
          use.addEventListener("click", () => this.useInventoryItem(name)); item.append(use);
        }
        inventory.append(item);
      });
    }
    const atBunker = this.isAtBunker();
    const usedSlots = this.management.inventoryCount(character.inventory);
    const capacity = this.management.carryCapacity(this.state);
    this.setText("#inventory-capacity", `${usedSlots} / ${capacity}`);
    const depositButton = this.root.querySelector<HTMLButtonElement>("#deposit-bunker");
    if (depositButton) depositButton.hidden = !atBunker || usedSlots === 0;
    const stashHost = this.root.querySelector<HTMLElement>("#bunker-stash");
    if (stashHost) {
      stashHost.replaceChildren();
      const stashEntries = Object.entries(this.state.bunkerStash ?? {}).filter(([, count]) => count > 0);
      if (atBunker && stashEntries.length > 0) {
        stashEntries.forEach(([name, count]) => {
          const item = document.createElement("div"); item.className = "inventory-item";
          const text = document.createElement("span"); text.textContent = `Coffre · ${name}`;
          const badge = document.createElement("strong"); badge.textContent = `×${count}`;
          const take = document.createElement("button"); take.type = "button"; take.className = "tool-button"; take.textContent = "Reprendre";
          take.disabled = usedSlots >= capacity;
          take.addEventListener("click", () => this.withdrawFromBunker(name));
          item.append(text, badge, take);
          stashHost.append(item);
        });
      }
    }
    select.disabled = !atBunker;
    const restButton = this.root.querySelector<HTMLButtonElement>("#rest-character")!;
    restButton.disabled = !atBunker || (character.fatigue === 0 && this.state.resources.energy >= MAX_ENERGY - 1);
    restButton.querySelector(".action-copy strong")!.textContent = atBunker ? "Se reposer au Bunker 7" : "Repos disponible au Bunker 7";
    restButton.querySelector(".action-copy small")!.textContent = atBunker
      ? "Jusqu’à +10 énergie et −60 fatigue."
      : "Retourne au bunker pour récupérer.";
    const rationButton = this.root.querySelector<HTMLButtonElement>("#take-ration");
    if (rationButton) {
      rationButton.disabled = atBunker || this.state.resources.food < RATION_COST || (character.fatigue === 0 && this.state.resources.energy >= MAX_ENERGY);
      rationButton.querySelector(".action-copy small")!.textContent = atBunker
        ? "Disponible en expédition hors du Bunker 7."
        : `${RATION_COST} vivres · −${RATION_FATIGUE_RECOVERY} fatigue, +${RATION_ENERGY_GAIN} ⚡.`;
    }
  }

  private restAtBunker(): void {
    const position = this.state.currentPosition;
    if (this.level.cells[position.y]?.[position.x]?.terrain !== "bunker") return;
    const fatigue = this.characterSystem.restAtBunker(this.state.character);
    const energyBefore = this.state.resources.energy;
    this.state.resources.energy = Math.min(MAX_ENERGY, energyBefore + CHARACTER_RULES.bunkerRestEnergy);
    this.pushLog(`Repos au Bunker 7 · fatigue −${fatigue}, énergie +${this.state.resources.energy - energyBefore}.`);
    this.render();
    this.renderCharacter();
    this.showResult("Le chef récupère au Bunker 7.");
    void this.save(false);
  }

  private takeRation(): void {
    if (this.isAtBunker()) return;
    const result = this.management.takeRation(this.state);
    if (!result.ok) {
      return this.showResult(result.reason === "insufficient-resources" ? "Vivres insuffisants." : "Énergie et fatigue déjà optimales.", true);
    }
    this.render();
    this.renderCharacter();
    this.showResult(result.message);
    void this.save(false);
  }

  private depositToBunker(): void {
    if (!this.isAtBunker()) return;
    const result = this.management.depositAllToBunker(this.state);
    if (!result.ok) return;
    this.renderCharacter();
    this.renderLog();
    this.showResult(result.message);
    void this.save(false);
  }

  private withdrawFromBunker(itemName: string): void {
    if (!this.isAtBunker()) return;
    const result = this.management.withdrawFromBunker(this.state, itemName);
    if (!result.ok) return this.showResult("Inventaire plein.", true);
    this.renderCharacter();
    this.renderLog();
    this.showResult(result.message);
    void this.save(false);
  }

  private useInventoryItem(name: string): void {
    const inventory = this.state.character.inventory ??= {};
    if (!inventory[name]) return;
    if (name === "Ration compacte") {
      inventory[name] -= 1;
      const before = this.state.character.fatigue;
      this.state.character.fatigue = Math.max(0, before - 20);
      const recovered = before - this.state.character.fatigue;
      this.state.resources.energy = Math.min(MAX_ENERGY, this.state.resources.energy + 2);
      this.pushLog(`Ration consommée · fatigue −${recovered}, énergie +2.`);
      this.showResult(`Ration consommée · fatigue −${recovered}, énergie +2.`);
      this.renderResources(); this.renderCharacter(); this.renderLog(); void this.save(false);
    }
  }

  private isAtBunker(): boolean {
    const position = this.state.currentPosition;
    return this.level.cells[position.y]?.[position.x]?.terrain === "bunker";
  }

  private restAtRestoredPlace(entityId: string): void {
    const entity = this.state.entities[entityId];
    const position = this.state.currentPosition;
    const cell = this.level.cells[position.y]?.[position.x];
    if (!entity || !BUILDING_TYPES.has(entity.type) || entity.mode !== "restored" || cell?.entityId !== entityId) return;
    const recovered = this.characterSystem.restAtRestoredSite(this.state.character);
    const energyBefore = this.state.resources.energy;
    this.state.resources.energy = Math.min(MAX_ENERGY, energyBefore + CHARACTER_RULES.bunkerRestEnergy);
    this.pushLog(`Repos dans ${entity.label} · fatigue −${recovered}, énergie +${this.state.resources.energy - energyBefore}.`);
    this.render();
    this.showResult(`Repos dans ${entity.label}.`);
    void this.save(false);
  }

  private spendExpeditionEnergy(amount: number): void {
    this.state.resources.energy = Math.max(0, this.state.resources.energy - amount);
    if (amount > 0) this.characterSystem.addFatigue(this.state.character, amount * CHARACTER_RULES.fatiguePerEnergySpent);
  }

  private restAtHospital(): void {
    const character = this.state.character;
    const now = Date.now();
    const recovery = this.characterSystem.hospitalRest(character, now);
    if (!recovery) return this.showResult("Le lit sera de nouveau disponible après le délai de récupération.", true);
    const energyBefore = this.state.resources.energy;
    this.state.resources.energy = Math.min(MAX_ENERGY, energyBefore + CHARACTER_RULES.hospitalRestEnergy);
    this.pushLog(`Repos à l’hôpital · fatigue −${recovery.recovered}, énergie +${this.state.resources.energy - energyBefore}.`);
    this.renderCharacter();
    this.renderResources();
    this.renderLog();
    this.renderInterior();
    this.showResult("Le chef récupère dans le lit des urgences.");
    void this.save(false);
  }

  private mountMap(): void {
    const host = this.root.querySelector<HTMLElement>("#map-viewport");
    if (!host) return;
    this.mapView?.destroy();
    host.replaceChildren();
    this.mapView = new CityMapView(
      host, this.level, this.state.currentPosition, this.state.entities,
      (x, y, cursor) => this.selectCell(x, y, cursor),
      zoom => this.setText("#zoom-level", `${Math.round(zoom * 100)} %`),
      this.state.character.archetypeId
    );
    void this.mapView.init().then(() => this.mapView?.update(this.level, this.state.currentPosition, this.state.entities, this.state.character.archetypeId));
  }

  private selectCell(x: number, y: number, cursor?: { x: number; y: number }): void {
    if (this.suppressNextMapSelect) {
      this.suppressNextMapSelect = false;
      return;
    }
    if (this.currentInteriorId) return;
    const cell = this.level.cells[y]?.[x];
    if (!cell) return;
    this.selectedCell = { x, y };
    this.mapView?.highlight(x, y);
    const entity = cell.entityId ? this.state.entities[cell.entityId] : undefined;
    const current = this.state.currentPosition;
    const isAdjacent = Math.abs(current.x - x) + Math.abs(current.y - y) === 1;

    if (cell.visibility === "adjacent") {
      const energyCost = this.management.exploreCost(this.state, x, y);
      const actions = this.root.querySelector<HTMLElement>("#actions")!;
      this.renderInspection(entity?.label ?? cell.label ?? "Lieu à découvrir", entity?.description ?? "Cette partie du quartier n’a pas encore été explorée.", "À découvrir");
      this.addAction(actions, `Explorer · ${energyCost} énergie`, "Révèle le lieu et ouvre la frontière de l’expédition.", { energy: energyCost }, () => {
        const result = this.management.explore(this.state, x, y);
        if (!result.ok) return this.showResult(result.reason === "insufficient-resources" ? "Énergie insuffisante pour explorer." : "Cette case n’est plus accessible.", true);
        this.selectedCell = { x, y };
        const streetEvent = this.triggerStreetEvent(cell.terrain);
        this.afterAction(streetEvent?.message ?? result.message, streetEvent?.warning ?? false);
        this.selectCell(x, y);
      });
      this.showContextMenu(x, y, cursor);
      return;
    }

    if (!entity) {
      this.renderInspection(cell.label ?? "Quartier", this.terrainDescription(cell.terrain), cell.visibility === "restored" ? "Aménagé" : "Exploré");
      const actions = this.root.querySelector<HTMLElement>("#actions")!;
      actions.replaceChildren();
      if (isAdjacent && cell.walkable && (cell.visibility === "revealed" || cell.visibility === "restored")) {
        this.addAction(actions, "Déplacer le chef d’expédition", "Rejoindre cette case déjà connue.", {}, () => {
          const result = this.management.move(this.state, x, y);
          if (!result.ok) return this.showResult("Déplacement impossible.", true);
          this.afterAction(result.message);
        });
      }
      this.showContextMenu(x, y);
      return;
    }

    this.renderInspection(entity.label, entity.description, this.entityStatus(entity.mode, entity.level));
    const actions = this.root.querySelector<HTMLElement>("#actions")!;
    actions.replaceChildren();
    if (isAdjacent && cell.walkable && (cell.visibility === "revealed" || cell.visibility === "restored") && (current.x !== x || current.y !== y)) {
      this.addAction(actions, "Déplacer le chef d’expédition", "Rejoindre cette case déjà connue.", {}, () => {
        const result = this.management.move(this.state, x, y);
        if (!result.ok) return this.showResult("Déplacement impossible.", true);
        this.afterAction(result.message);
      });
    }
    const onEntity = current.x >= entity.x && current.x < entity.x + entity.width &&
      current.y >= entity.y && current.y < entity.y + entity.height;
    if (BUILDING_TYPES.has(entity.type) && entity.mode === "restored" && onEntity) {
      this.addAction(actions, "Se reposer dans ce lieu restauré", "Récupère jusqu’à 60 fatigue et 10 énergie.", {}, () => this.restAtRestoredPlace(cell.entityId!));
    }
    this.addEntityActions(actions, entity.type, entity.mode, entity.level, cell.entityId!);
    this.showContextMenu(x, y);
  }

  private addEntityActions(actions: HTMLElement, type: CityEntityType, mode: string, level: number, id: string): void {
    if (type === "bridge" && mode !== "repaired") {
      const cost = this.bridgeCost(id);
      this.addAction(actions, "Réparer ce passage", "Ouvre une route alternative vers l’autre rive.", { ...cost, energy: 3 }, () => this.runEntityAction(() => this.management.repairBridge(this.state, id)));
      return;
    }
    if (type === "road" && mode !== "restored") {
      this.addAction(actions, "Dégager la rue · 5 ferrailles", "Premier palier : un chemin praticable et un petit revenu passif.", { scrap: 5, energy: 1 }, () => this.runEntityAction(() => this.management.improve(this.state, id)));
      return;
    }
    if (type === "road" && level < 3) {
      const costs = [
        { scrap: 12, stone: 4, energy: 1 }, { scrap: 26, steel: 6, credits: 6, energy: 2 }
      ][level - 1];
      if (costs) this.addAction(actions, level === 1 ? "Paver la rue" : "Aménager un axe majeur", "Améliore le quartier et augmente sa production.", costs, () => this.runEntityAction(() => this.management.improve(this.state, id)));
    }
    if (FIELD_TYPES.has(type) && (mode !== "restored" || level < 3)) {
      const names: Partial<Record<CityEntityType, string>> = { prairie: "Installer des cultures", forest: "Monter une scierie", hills: "Aménager une carrière", mountain: "Installer une extraction de métal" };
      const fieldCosts: Partial<Record<CityEntityType, (Partial<Resources> & { energy: number })[]>> = {
        prairie: [{ scrap: 8, energy: 1 }, { scrap: 20, wood: 6, energy: 2 }, { scrap: 40, stone: 8, steel: 4, energy: 2 }],
        forest: [{ scrap: 10, energy: 1 }, { scrap: 24, stone: 5, energy: 2 }, { scrap: 48, steel: 6, energy: 2 }],
        hills: [{ scrap: 12, wood: 4, energy: 1 }, { scrap: 28, wood: 8, energy: 2 }, { scrap: 52, steel: 6, energy: 2 }],
        mountain: [{ scrap: 20, wood: 6, energy: 2 }, { scrap: 40, stone: 8, energy: 3 }, { scrap: 70, technology: 2, energy: 3 }]
      };
      const cost = fieldCosts[type]?.[level] ?? { energy: 0 };
      this.addAction(actions, level ? `Améliorer · palier ${level + 1}` : names[type] ?? "Aménager le terrain", "La production de matériaux commence et augmente avec les améliorations.", cost, () => this.runEntityAction(() => this.management.improve(this.state, id)));
    }
    if (BUILDING_TYPES.has(type)) {
      if (mode === "ruined" && ["house", "shop", "workshop", "apartment", "warehouse", "factory"].includes(type)) {
        const energy = type === "apartment" || type === "warehouse" || type === "factory" ? 4 : 2;
        this.addAction(actions, `Trier la ruine · ${energy} énergie`, "Récupère immédiatement des matériaux. Ce lieu ne pourra ensuite plus être réfectionné.", { energy }, () => this.runEntityAction(() => this.management.recycle(this.state, id)));
      }
      if (type === "shop" && mode === "restored") {
        this.addAction(actions, "Marchand itinérant", "Échange des crédits contre des objets utiles aux tests et à la récupération.", {}, () => this.openMerchant(id));
      }
      if (mode === "ruined") {
        const cost = this.refitCost(type);
        this.addAction(actions, "Réfectionner le bâtiment", "Investis des matériaux pour relancer une production passive.", { ...cost, energy: this.refitEnergy(type) }, () => this.runEntityAction(() => this.management.restore(this.state, id)));
      }
      if (mode === "recycled") {
        const note = document.createElement("p"); note.className = "feature-note";
        note.textContent = "Le site est nettoyé. Cette ruine a été triée plutôt que remise en service.";
        actions.append(note);
      }
      if (["police", "hospital", "mall"].includes(type)) {
        const definition = INTERIORS[type];
        const here = this.state.currentPosition;
        const insideBuilding = here.x >= this.state.entities[id].x && here.x < this.state.entities[id].x + this.state.entities[id].width &&
          here.y >= this.state.entities[id].y && here.y < this.state.entities[id].y + this.state.entities[id].height;
        if (definition && insideBuilding) this.addAction(actions, "Entrer dans le bâtiment · 2 énergie", "Parcours les pièces accessibles et relève les indices de ce lieu.", { energy: 2 }, () => this.openInterior(id));
      }
    }
    if (type === "bridge" && mode === "repaired") {
      const note = document.createElement("p"); note.className = "feature-note"; note.textContent = "Passage ouvert · explore l’autre rive."; actions.append(note);
    }
  }

  private runEntityAction(action: () => { ok: boolean; message?: string; reason?: string }): void {
    const result = action();
    if (!result.ok) return this.showResult(result.reason === "insufficient-resources" ? "Ressources ou énergie insuffisantes." : "Cette action n’est pas disponible.", true);
    this.afterAction(result.message ?? "Action terminée.");
  }

  private afterAction(message: string, warning = false): void {
    this.showResult(message, warning);
    this.closeContextMenu();
    this.mapView?.update(this.level, this.state.currentPosition, this.state.entities, this.state.character.archetypeId);
    this.render();
    this.renderCharacter();
  }

  private triggerStreetEvent(terrain: TerrainType): { message: string; warning: boolean } | null {
    const messages: string[] = [];
    let warning = false;
    if (OUTDOOR_TERRAINS.has(terrain) && !this.state.character.inventory?.["Tente"] && Math.random() < 0.12) {
      this.state.character.inventory ??= {};
      this.state.character.inventory["Tente"] = 1;
      this.pushLog("Trouvaille · une tente encore utilisable, abandonnée dans les décombres.");
      messages.push("Trouvaille : une tente encore utilisable a été ajoutée à l’inventaire.");
    }
    if (Math.random() < 0.18) {
      const events = [
        { title: "Signal radio du secteur nord", stat: "perception" as CharacterStat, difficulty: 12, success: "Le signal révèle une cache : +4 composants.", failure: "Le signal se brouille : fatigue +8." },
        { title: "Champ de débris instables", stat: "agility" as CharacterStat, difficulty: 12, success: "Tu récupères des câbles : +8 ferraille.", failure: "Une poutre glisse : fatigue +10." },
        { title: "Pilleurs de ferraille", stat: "strength" as CharacterStat, difficulty: 13, success: "Les maraudeurs fuient : +6 crédits.", failure: "Tu te replies sans blessure : fatigue +12." }
      ];
      const event = events[Math.floor(Math.random() * events.length)];
      const result = this.challengeSystem.rollD20(this.state.character, event.stat, event.difficulty);
      if (result.success) {
        if (event.stat === "perception") this.state.resources.technology += 4;
        else if (event.stat === "agility") this.state.resources.scrap += 8;
        else this.state.resources.credits += 6;
        this.pushLog(`${event.title} · réussite (${result.total}/${event.difficulty}).`);
        messages.push(`${event.title} · ${event.success}`);
      } else {
        const fatigue = this.characterSystem.addFatigue(this.state.character, event.stat === "strength" ? 12 : event.stat === "agility" ? 10 : 8);
        this.pushLog(`${event.title} · échec (${result.total}/${event.difficulty}) · fatigue +${fatigue}.`);
        messages.push(`${event.title} · ${event.failure}`);
        warning = true;
      }
    }
    if (!messages.length) return null;
    void this.save(false);
    return { message: messages.join(" | "), warning };
  }

  private openInterior(entityId: string): void {
    if (this.currentInteriorId) return;
    const entity = this.state.entities[entityId];
    const definition = entity && INTERIORS[entity.type];
    if (!entity || !definition) return;
    if (this.state.resources.energy < 2) return this.showResult("Il faut 2 énergies pour entrer.", true);
    this.spendExpeditionEnergy(2);
    this.currentInteriorId = entityId;
    this.state.interiorProgress ??= {};
    this.state.interiorProgress[entityId] ??= { visitedRoomIds: [definition.rooms[0].id], completedChallenges: {} };
    this.state.interiorProgress[entityId].completedChallenges ??= {};
    this.state.interiorProgress[entityId].challengeAttempts ??= {};
    this.activeChallenge = null;
    this.selectedRoomId = this.state.interiorProgress[entityId].visitedRoomIds[0] ?? definition.rooms[0].id;
    this.pushLog(`Entrée dans ${definition.title}.`);
    this.closeContextMenu();
    const mapViewport = this.root.querySelector<HTMLElement>("#map-viewport");
    const mapControls = this.root.querySelector<HTMLElement>("#map-controls");
    if (mapViewport) mapViewport.hidden = true;
    if (mapControls) mapControls.hidden = true;
    this.root.querySelector<HTMLElement>("#interior-view")!.hidden = false;
    this.renderInterior();
    this.renderResources();
    this.renderLog();
    void this.save(false);
    this.showResult(`Tu entres dans ${definition.title}.`);
  }

  private openMerchant(entityId: string): void {
    const entity = this.state.entities[entityId];
    const actions = this.root.querySelector<HTMLElement>("#actions");
    if (!actions || !entity) return;
    actions.replaceChildren();
    this.renderInspection("Marchand itinérant", "Une caravane de l’Abri 14 s’est installée dans le commerce restauré. Choisis un objet à acheter.", `Crédits : ${this.format(this.state.resources.credits)}`);
    ([
      ["Ration compacte", 4, "Récupère 20 fatigue et 2 énergie."],
      ["Lampe de poche", 6, "+2 au prochain test de Perception."],
      ["Pièces détachées", 6, "+2 au prochain test de Constitution."]
    ] as const).forEach(([name, cost, detail]) => {
      const owned = this.state.character.inventory?.[name] ?? 0;
      this.addAction(actions, `Acheter · ${name} (×${owned})`, detail, { credits: cost }, () => {
        if (this.state.resources.credits < cost) return this.showResult("Crédits insuffisants.", true);
        this.state.resources.credits -= cost;
        this.state.character.inventory ??= {};
        this.state.character.inventory[name] = (this.state.character.inventory[name] ?? 0) + 1;
        this.pushLog(`Marchand · ${name} acheté pour ${cost} crédits.`);
        this.showResult(`${name} ajouté à l’inventaire.`);
        this.renderResources(); this.renderCharacter(); this.renderLog(); void this.save(false);
        this.openMerchant(entityId);
      });
    });
    this.showContextMenu(entity.x, entity.y);
  }

  private exitInterior(): void {
    this.stopDiceAnimation();
    this.activeChallenge = null;
    this.currentInteriorId = null;
    this.root.querySelector<HTMLElement>("#interior-view")!.hidden = true;
    const mapViewport = this.root.querySelector<HTMLElement>("#map-viewport");
    const mapControls = this.root.querySelector<HTMLElement>("#map-controls");
    if (mapViewport) mapViewport.hidden = false;
    if (mapControls) mapControls.hidden = false;
    this.renderStatus();
    void this.save(false);
  }

  private renderInterior(): void {
    if (!this.currentInteriorId) {
      this.root.querySelector<HTMLElement>("#interior-view")?.setAttribute("hidden", "");
      return;
    }
    const entity = this.state.entities[this.currentInteriorId];
    const definition = entity && INTERIORS[entity.type];
    if (!entity || !definition) {
      this.exitInterior();
      this.showResult("Le bâtiment n’est plus disponible. Retour à la carte.", true);
      return;
    }
    const progress = this.state.interiorProgress?.[this.currentInteriorId] ?? { visitedRoomIds: [definition.rooms[0].id], completedChallenges: {} };
    progress.completedChallenges ??= {};
    progress.challengeAttempts ??= {};
    progress.searchedRoomIds ??= [];
    this.setText("#interior-title", definition.title);
    this.setText("#interior-subtitle", definition.subtitle);
    this.setText("#interior-progress", `${progress.visitedRoomIds.length}/${definition.rooms.length} salles explorées`);
    const grid = this.root.querySelector<HTMLElement>("#interior-grid")!;
    grid.replaceChildren();
    for (const room of definition.rooms) {
      const visited = progress.visitedRoomIds.includes(room.id);
      const adjacent = visited || definition.rooms.some(other => progress.visitedRoomIds.includes(other.id) && Math.abs(other.x - room.x) + Math.abs(other.y - room.y) === 1);
      const affordable = visited || this.state.resources.energy >= room.energy;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `room-card${visited ? " visited" : adjacent ? " available" : " locked"}${this.selectedRoomId === room.id ? " selected" : ""}`;
      button.disabled = !adjacent || !affordable || Boolean(this.activeChallenge?.rolling);
      if (adjacent) {
        const art = document.createElement("div");
        art.className = "room-art";
        const interiorFamily = this.currentInteriorId
          ? `interior-${this.state.entities[this.currentInteriorId]?.type}`
          : "interior";
        art.setAttribute("role", "img");
        art.setAttribute("aria-label", visited ? room.name : "Salle à explorer");
        art.style.backgroundImage = `url("${new URL(`generated/${interiorFamily}/${interiorFamily}.png`, document.baseURI).href}")`;
        art.style.backgroundSize = "300% 200%";
        art.style.backgroundPosition = `${room.x * 50}% ${room.y * 100}%`;
        button.append(art);
      }
      const title = document.createElement("strong"); title.textContent = adjacent ? room.name : "Pièce inconnue";
      const status = document.createElement("small");
      status.textContent = visited
        ? "Explorée"
        : adjacent
          ? (affordable ? `À fouiller · ${room.energy} énergie` : `Énergie insuffisante (${room.energy} ⚡)`)
          : "Non révélée";
      button.append(title, status);
      button.addEventListener("click", () => this.selectRoom(room, visited));
      grid.append(button);
    }
    const currentRoom = definition.rooms.find(room => room.id === this.selectedRoomId) ?? definition.rooms[0];
    const outcome = this.root.querySelector<HTMLElement>("#room-outcome");
    if (outcome) {
      outcome.hidden = true;
      outcome.replaceChildren();
    }
    const completed = currentRoom.challenge && progress.completedChallenges[currentRoom.challenge.id];
    const outcomeText = completed && currentRoom.challenge
      ? ` ${completed.success ? currentRoom.challenge.successText : currentRoom.challenge.failureText}`
      : "";
    this.setText("#room-copy", `${currentRoom.description}${outcomeText}`);
    const lootText = currentRoom.loot ? `Butin probable : ${currentRoom.loot.min}–${currentRoom.loot.max} ${RESOURCE_LABELS[currentRoom.loot.resource] ?? currentRoom.loot.resource}.` : "Aucun butin repéré.";
    const riskText = currentRoom.riskChance && currentRoom.risks?.length
      ? `Risque ${Math.round(currentRoom.riskChance * 100)} % · ${currentRoom.risks.map(risk => risk.name).join(" / ")}`
      : "Aucun danger repéré.";
    this.setText("#room-risk", `${lootText} ${riskText}`);
    const actions = this.root.querySelector<HTMLElement>("#room-actions")!;
    actions.replaceChildren();
    const alreadySearched = progress.searchedRoomIds.includes(currentRoom.id);
    if (progress.visitedRoomIds.includes(currentRoom.id) && currentRoom.loot && !alreadySearched) {
      const energyCost = 1;
      this.addAction(actions, "Fouiller les débris", "Le butin est garanti ; les dangers annoncés peuvent coûter énergie et fatigue.", { energy: energyCost }, () => this.searchRoom(currentRoom));
    } else if (alreadySearched) {
      const note = document.createElement("p"); note.className = "feature-note"; note.textContent = "Cette salle a déjà été fouillée ; son butin est épuisé."; actions.append(note);
    }
    const panel = this.root.querySelector<HTMLElement>("#challenge-panel")!;
    if (currentRoom.challenge && !completed && this.activeChallenge?.roomId !== currentRoom.id) {
      const attempts = progress.challengeAttempts[currentRoom.challenge.id] ?? 0;
      const start = document.createElement("button");
      start.type = "button"; start.className = "action-button primary-action";
      start.innerHTML = `<span class="action-copy"><strong>${attempts ? "Retenter" : "Tenter le test"} · DD ${currentRoom.challenge.difficulty}</strong><small>${this.statLabel(currentRoom.challenge.stat)} · ${attempts ? "dernière tentative après échec" : "un échec permet une retentative"}</small></span><span class="action-cost">${attempts ? "2 ⚡" : "d20"}</span>`;
      start.addEventListener("click", () => this.startRoomChallenge(currentRoom.challenge!));
      actions.append(start);
    }
    if (currentRoom.challenge && !completed && this.activeChallenge?.roomId === currentRoom.id) {
      this.renderChallengePanel(currentRoom.challenge, panel);
    } else {
      panel.hidden = true;
      panel.replaceChildren();
    }
    if (entity.type === "hospital" && currentRoom.id === "emergency") this.renderHospitalRest(actions);
    if (this.activeChallenge?.rolling) {
      actions.querySelectorAll<HTMLButtonElement>("button").forEach(button => { button.disabled = true; });
    }
  }

  private searchRoom(room: InteriorRoom): void {
    const interiorId = this.currentInteriorId;
    if (!interiorId || !room.loot) return;
    const progress = this.state.interiorProgress?.[interiorId];
    if (!progress?.visitedRoomIds.includes(room.id)) return;
    progress.searchedRoomIds ??= [];
    if (progress.searchedRoomIds.includes(room.id)) return;
    const searchCost = 1;
    if (this.state.resources.energy < searchCost) return this.showResult("Il faut 1 énergie pour fouiller cette salle.", true);
    this.spendExpeditionEnergy(searchCost);

    const amount = room.loot.min + Math.floor(Math.random() * (room.loot.max - room.loot.min + 1));
    this.state.resources[room.loot.resource] += amount;
    progress.searchedRoomIds.push(room.id);
    const rewardName = RESOURCE_LABELS[room.loot.resource] ?? room.loot.resource;
    let message = `Butin trouvé : ${amount} ${rewardName}.`;
    let foundItem: string | null = null;
    let incident: string | null = null;
    const itemByResource: Partial<Record<keyof Resources, string>> = { technology: "Lampe de poche", scrap: "Pièces détachées", food: "Ration compacte" };
    const item = itemByResource[room.loot.resource];
    if (item && Math.random() < 0.35) {
      this.state.character.inventory ??= {};
      this.state.character.inventory[item] = (this.state.character.inventory[item] ?? 0) + 1;
      foundItem = item;
      message += ` Objet : ${item}.`;
    }
    if (room.riskChance && room.risks?.length && Math.random() < room.riskChance) {
      const risk = room.risks[Math.floor(Math.random() * room.risks.length)];
      const fatigue = this.characterSystem.addFatigue(this.state.character, risk.fatigue);
      const energyLoss = Math.min(this.state.resources.energy, risk.energyLoss ?? 0);
      if (energyLoss > 0) this.state.resources.energy = Math.max(0, this.state.resources.energy - energyLoss);
      incident = `Incident : ${risk.name}. ${risk.description} Fatigue +${fatigue}${energyLoss ? ` · énergie −${energyLoss}` : ""}.`;
      message += ` ${incident}`;
    } else {
      message += " Tu repars sans incident.";
    }
    this.pushLog(`${room.name} fouillée · ${amount} ${rewardName}${incident ? " · incident" : " · sans incident"}.`);
    this.renderInterior();
    this.setText("#room-copy", room.description);
    this.showRoomOutcome(
      "BUTIN RÉCUPÉRÉ",
      `+${amount} ${rewardName}`,
      [foundItem ? `Objet trouvé : +1 ${foundItem}.` : "", incident ?? "Fouille sans incident."].filter(Boolean).join(" ")
    );
    this.renderResources();
    this.renderCharacter();
    this.renderLog();
    this.showResult(message, Boolean(incident));
    void this.save(false);
  }

  private renderHospitalRest(actions: HTMLElement): void {
    const button = document.createElement("button");
    button.id = "hospital-rest";
    button.type = "button";
    button.className = "action-button";
    button.innerHTML = `<span class="action-copy"><strong>Se reposer · lit des urgences</strong><small>Récupère jusqu’à 100 fatigue · délai de 90 s</small></span><span class="action-cost">+4 ⚡</span>`;
    button.addEventListener("click", () => this.restAtHospital());
    actions.append(button);
    this.updateHospitalRestButton();
  }

  private updateHospitalRestButton(): void {
    const button = this.root.querySelector<HTMLButtonElement>("#hospital-rest");
    if (!button) return;
    const remaining = this.characterSystem.hospitalRestCooldown(this.state.character, Date.now());
    const copy = button.querySelector(".action-copy small");
    if (remaining > 0) {
      button.disabled = true;
      if (copy) copy.textContent = `Lit disponible dans ${Math.ceil(remaining / 1000)} s.`;
    } else {
      button.disabled = this.state.character.fatigue === 0 && this.state.resources.energy >= MAX_ENERGY;
      if (copy) copy.textContent = "Récupère jusqu’à 100 fatigue · délai de 90 s.";
    }
  }

  private startRoomChallenge(challenge: InteriorChallenge): void {
    const progress = this.state.interiorProgress?.[this.currentInteriorId ?? ""];
    const attempts = progress?.challengeAttempts?.[challenge.id] ?? 0;
    if (attempts > 0) {
      if (this.state.resources.energy < 2) return this.showResult("Il faut 2 énergies pour retenter ce défi.", true);
      this.spendExpeditionEnergy(2);
      this.pushLog(`Nouvelle tentative · ${challenge.title} · 2 énergie.`);
      this.renderResources();
      this.renderLog();
      void this.save(false);
    }
    this.activeChallenge = { roomId: this.selectedRoomId ?? challenge.id, useAdvantage: false, useItem: false, lastRoll: null, rerolled: false, itemBonus: 0, rolling: false };
    this.renderInterior();
  }

  private renderChallengePanel(challenge: InteriorChallenge, panel: HTMLElement): void {
    const session = this.activeChallenge;
    if (!session) return;
    panel.hidden = false;
    panel.replaceChildren();
    const title = document.createElement("h3"); title.textContent = challenge.title;
    const description = document.createElement("p"); description.textContent = challenge.description;
    panel.append(title, description, createD20Element(session.lastRoll?.die ?? 20, session.rolling));

    const options = document.createElement("label"); options.className = "challenge-options";
    const advantage = document.createElement("input"); advantage.type = "checkbox";
    advantage.checked = session.useAdvantage; advantage.disabled = session.lastRoll !== null || session.rolling;
    advantage.addEventListener("change", () => {
      session.useAdvantage = advantage.checked;
      this.renderInterior();
    });
    options.append(advantage, document.createTextNode("Avantage · lancer 2d20 et garder le meilleur (1 usage)"));
    panel.append(options);

    const eligibleItem = challenge.stat === "perception" ? "Lampe de poche" : challenge.stat === "constitution" ? "Pièces détachées" : undefined;
    const itemCount = eligibleItem ? (this.state.character.inventory?.[eligibleItem] ?? 0) : 0;
    if (eligibleItem && itemCount > 0) {
      const itemOption = document.createElement("label"); itemOption.className = "challenge-options";
      const itemCheck = document.createElement("input"); itemCheck.type = "checkbox";
      itemCheck.checked = session.useItem; itemCheck.disabled = session.lastRoll !== null || session.rolling;
      itemCheck.addEventListener("change", () => {
        session.useItem = itemCheck.checked;
        this.renderInterior();
      });
      itemOption.append(itemCheck, document.createTextNode(`Utiliser ${eligibleItem} (+2, stock ×${itemCount})`));
      panel.append(itemOption);
    }

    if (session.rolling) {
      const rollingNote = document.createElement("p"); rollingNote.className = "d20-rolling-note";
      rollingNote.textContent = "Le dé roule…";
      panel.append(rollingNote);
    } else if (session.lastRoll) {
      const result = session.lastRoll;
      const naturalText = result.natural === "critical-success" ? " · 20 naturel : réussite automatique" :
        result.natural === "critical-failure" ? " · 1 naturel : échec automatique" : "";
      const details = document.createElement("div");
      details.className = `challenge-result ${result.success ? "success" : "failure"}`;
      const dice = result.dice.length > 1 ? `d20 ${result.dice.join(" / ")} · retenu ${result.die}` : `d20 ${result.die}`;
      details.textContent = `${dice} + ${this.statLabel(result.stat)} ${result.attribute} + archétype ${result.archetypeBonus} + objet ${result.itemBonus} − fatigue ${result.fatiguePenalty} = ${result.total} / DD ${result.difficulty}${naturalText}`;
      panel.append(details);

      const buttons = document.createElement("div"); buttons.className = "challenge-options";
      if (!session.rerolled) {
        const reroll = document.createElement("button"); reroll.type = "button"; reroll.className = "tool-button";
        reroll.textContent = "Relancer · 1 fois";
        reroll.addEventListener("click", () => this.rollRoomChallenge(true));
        buttons.append(reroll);
      }
      const confirm = document.createElement("button"); confirm.type = "button"; confirm.className = "tool-button primary-action";
      confirm.textContent = "Valider le résultat";
      confirm.addEventListener("click", () => this.finishRoomChallenge(challenge, result));
      buttons.append(confirm);
      panel.append(buttons);
    } else {
      const roll = document.createElement("button"); roll.type = "button"; roll.className = "tool-button primary-action";
      roll.textContent = "Lancer le d20";
      roll.addEventListener("click", () => this.rollRoomChallenge(false));
      panel.append(roll);
      const note = document.createElement("p"); note.textContent = "Le résultat animé applique les caractéristiques, le bonus d’archétype et l’objet coché (consommé uniquement à la validation).";
      panel.append(note);
    }
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "tool-button";
    cancel.textContent = session.rolling ? "Lancer en cours…" : "Fermer le test";
    cancel.disabled = session.rolling;
    cancel.addEventListener("click", () => { this.activeChallenge = null; this.renderInterior(); });
    panel.append(cancel);
  }

  private rollRoomChallenge(reroll: boolean): void {
    const session = this.activeChallenge;
    if (!session || session.rolling || (reroll && (session.rerolled || !session.lastRoll))) return;
    const entity = this.currentInteriorId ? this.state.entities[this.currentInteriorId] : undefined;
    const definition = entity && INTERIORS[entity.type];
    const challenge = definition?.rooms.find(room => room.id === this.selectedRoomId)?.challenge;
    if (!challenge) return;
    if (!reroll && session.itemBonus === 0 && session.useItem) {
      const itemName = challenge.stat === "perception" ? "Lampe de poche" : challenge.stat === "constitution" ? "Pièces détachées" : undefined;
      if (itemName && (this.state.character.inventory?.[itemName] ?? 0) > 0) {
        session.itemBonus = 2;
        session.itemName = itemName;
      }
    }
    const result = this.challengeSystem.rollD20(this.state.character, challenge.stat, challenge.difficulty, session.useAdvantage, Math.random, session.itemBonus);
    session.rolling = true;
    this.renderInterior();
    this.stopDiceAnimation();
    const animationId = ++this.diceAnimationId;
    this.diceAnimationInterval = window.setInterval(() => {
      if (animationId !== this.diceAnimationId || this.activeChallenge !== session) return;
      const face = this.root.querySelector<SVGTextElement>(".d20-value");
      if (face) face.textContent = String(1 + Math.floor(Math.random() * 20));
    }, 65);
    this.diceAnimationTimeout = window.setTimeout(() => {
      if (animationId !== this.diceAnimationId || this.activeChallenge !== session) return;
      this.stopDiceAnimation();
      session.rolling = false;
      session.lastRoll = result;
      if (reroll) session.rerolled = true;
      this.renderInterior();
    }, 1250);
  }

  private stopDiceAnimation(): void {
    this.diceAnimationId++;
    if (this.diceAnimationInterval) window.clearInterval(this.diceAnimationInterval);
    if (this.diceAnimationTimeout) window.clearTimeout(this.diceAnimationTimeout);
    this.diceAnimationInterval = 0;
    this.diceAnimationTimeout = 0;
  }

  private finishRoomChallenge(challenge: InteriorChallenge, result: D20Result): void {
    if (!this.currentInteriorId) return;
    const session = this.activeChallenge;
    this.state.interiorProgress ??= {};
    const progress = this.state.interiorProgress[this.currentInteriorId] ??= { visitedRoomIds: [], completedChallenges: {} };
    progress.completedChallenges ??= {};
    progress.challengeAttempts ??= {};
    if (progress.completedChallenges[challenge.id]) return;
    if (session?.itemName && (this.state.character.inventory?.[session.itemName] ?? 0) > 0) {
      this.state.character.inventory[session.itemName] -= 1;
    }
    const attempts = (progress.challengeAttempts[challenge.id] ?? 0) + 1;
    progress.challengeAttempts[challenge.id] = attempts;
    const finalResult = result.success || attempts >= 2;
    if (finalResult) progress.completedChallenges[challenge.id] = { success: result.success, total: result.total, die: result.die };
    const fatigue = result.success ? 0 : this.characterSystem.addFatigue(this.state.character, challenge.failureFatigue);
    const message = result.success ? challenge.successText : `${challenge.failureText} Fatigue +${fatigue}.${finalResult ? "" : " Une dernière tentative est possible pour 2 énergie."}`;
    this.pushLog(`${challenge.title} · ${result.success ? "réussite" : `échec non létal, tentative ${attempts}/2`} (${result.total}/DD ${result.difficulty}).`);
    this.activeChallenge = null;
    this.renderInterior();
    this.setText("#room-copy", `${challenge.title} · ${message}`);
    this.showRoomOutcome(result.success ? "RÉSOLUTION POSITIVE" : "RÉSULTAT NÉGATIF", result.success ? "Réussite" : "Échec", message, result.success);
    this.renderResources();
    this.renderCharacter();
    this.renderLog();
    this.showResult(message, !result.success);
    void this.save(false);
  }

  private statLabel(stat: CharacterStat): string {
    return CHARACTER_STATS.find(item => item.id === stat)?.label ?? stat;
  }

  private showRoomOutcome(label: string, summary: string, detail: string, success = true): void {
    const host = this.root.querySelector<HTMLElement>("#room-outcome");
    if (!host) return;
    const heading = document.createElement("span");
    heading.className = "room-outcome-label";
    heading.textContent = label;
    const value = document.createElement("strong");
    value.className = "room-outcome-summary";
    value.textContent = summary;
    const copy = document.createElement("p");
    copy.textContent = detail;
    host.className = `room-outcome ${success ? "success" : "failure"}`;
    host.replaceChildren(heading, value, copy);
    host.hidden = false;
  }

  private selectRoom(room: InteriorRoom, alreadyVisited: boolean): void {
    if (!this.currentInteriorId) return;
    if (this.activeChallenge?.rolling) return;
    const entity = this.state.entities[this.currentInteriorId];
    const definition = entity && INTERIORS[entity.type];
    if (!definition) return;
    this.state.interiorProgress ??= {};
    const progress = this.state.interiorProgress[this.currentInteriorId] ??= { visitedRoomIds: [definition.rooms[0].id] };
    if (!alreadyVisited && !progress.visitedRoomIds.includes(room.id)) {
      if (this.state.resources.energy < room.energy) return this.showResult("Énergie insuffisante pour fouiller cette pièce.", true);
      this.spendExpeditionEnergy(room.energy);
      progress.visitedRoomIds.push(room.id);
      this.pushLog(`${definition.title} · ${room.name} explorée.`);
      this.showResult(`${room.name} explorée.`);
      if (progress.visitedRoomIds.length >= definition.rooms.length) this.grantInteriorReward(this.currentInteriorId, entity.type);
      this.renderResources();
      this.renderLog();
      void this.save(false);
    }
    this.selectedRoomId = room.id;
    this.renderInterior();
  }

  private grantInteriorReward(entityId: string, type: CityEntityType): void {
    const rewards: Partial<Record<CityEntityType, { item: string; stat: CharacterStat; text: string }>> = {
      police: { item: "Insigne du commissariat", stat: "strength", text: "+1 Force permanente" },
      hospital: { item: "Bracelet médical", stat: "constitution", text: "+1 Constitution permanente" },
      mall: { item: "Carte du réseau urbain", stat: "perception", text: "+1 Perception permanente" }
    };
    const reward = rewards[type];
    if (!reward) return;
    this.state.interiorProgress ??= {};
    const progress = this.state.interiorProgress[entityId] ??= { visitedRoomIds: [] };
    if (progress.rewardClaimed) return;
    progress.rewardClaimed = true;
    this.state.character.permanentBonuses ??= {};
    this.state.character.inventory ??= {};
    this.state.character.permanentBonuses[reward.stat] = (this.state.character.permanentBonuses[reward.stat] ?? 0) + 1;
    this.state.character.inventory[reward.item] = (this.state.character.inventory[reward.item] ?? 0) + 1;
    this.pushLog(`Récompense majeure · ${reward.item} : ${reward.text}.`);
    this.showResult(`Bâtiment sécurisé · ${reward.item} (${reward.text}).`);
  }

  private render(): void {
    this.renderResources();
    this.renderGoal();
    this.renderStatus();
    this.renderLog();
    this.renderCharacter();
    this.mapView?.update(this.level, this.state.currentPosition, this.state.entities, this.state.character.archetypeId);
    if (!this.selectedCell) this.closeContextMenu();
  }

  private renderResources(): void {
    const host = this.root.querySelector<HTMLElement>("#resource-bar");
    if (!host) return;
    host.replaceChildren();
    const production = this.management.production(this.state);
    const ordered: (keyof Resources)[] = ["energy", "credits", "scrap", "wood", "stone", "steel", "food", "technology"];
    const icons: Partial<Record<keyof Resources, string>> = { energy: "⚡", credits: "¢", scrap: "◆", wood: "♣", stone: "●", steel: "▣", food: "✚", technology: "⌁" };
    for (const key of ordered) {
      const item = document.createElement("div"); item.className = key === "energy" ? "resource energy-resource" : "resource";
      if (key === "energy") item.title = "Réserve d’effort : chaque action consomme de l’énergie et augmente la fatigue. Plus la fatigue est élevée, plus la récupération ralentit.";
      const name = document.createElement("span"); name.className = "resource-name";
      const icon = document.createElement("b"); icon.className = "resource-icon"; icon.textContent = icons[key] ?? "•";
      name.append(icon, document.createTextNode(RESOURCE_LABELS[key] ?? key));
      const value = document.createElement("strong"); value.textContent = this.format(this.state.resources[key]);
      item.append(name, value);
      const rate = key === "energy" ? 0.7 * this.characterSystem.energyRegenMultiplier(this.state.character) : production[key] ?? 0;
      if (rate > 0) { const delta = document.createElement("small"); delta.textContent = `+${this.format(rate)}/s`; item.append(delta); }
      if (key === "energy") {
        const track = document.createElement("i"); track.className = "energy-track";
        const fill = document.createElement("b"); fill.style.width = `${Math.max(0, Math.min(100, this.state.resources.energy / MAX_ENERGY * 100))}%`; track.append(fill); item.append(track);
      }
      host.append(item);
    }
    const health = this.characterSystem.healthIndex(this.state.character);
    const statusItems = [
      { label: "Santé", value: health, className: "health-resource", title: "Indice santé calculé à partir de la fatigue." },
      { label: "Fatigue", value: Math.round(this.state.character.fatigue), className: "fatigue-resource", title: "Fatigue cumulée ; augmente les pénalités aux tests." }
    ];
    for (const status of statusItems) {
      const item = document.createElement("div"); item.className = `resource status-resource ${status.className}`; item.title = status.title;
      const name = document.createElement("span"); name.textContent = status.label;
      const value = document.createElement("strong"); value.textContent = `${status.value}/100`;
      const track = document.createElement("i"); track.className = "status-track"; track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", status.label); track.setAttribute("aria-valuemin", "0"); track.setAttribute("aria-valuemax", "100"); track.setAttribute("aria-valuenow", String(status.value));
      const fill = document.createElement("b"); fill.style.width = `${Math.max(0, Math.min(100, status.value))}%`; track.append(fill);
      item.append(name, value, track); host.append(item);
    }
  }

  private renderGoal(): void {
    const restoredRoad = Object.values(this.state.entities).some(entity => entity.type === "road" && entity.level > 0);
    const restoredBuilding = Object.values(this.state.entities).some(entity => BUILDING_TYPES.has(entity.type) && entity.mode === "restored");
    const bridgeOpen = Object.values(this.state.entities).some(entity => entity.type === "bridge" && entity.mode === "repaired");
    const recycled = Object.values(this.state.entities).some(entity => entity.mode === "recycled");
    const goal = this.state.explorationCount < 5 ? ["Explorer autour du bunker", `${this.state.explorationCount}/5 découvertes`] :
      !recycled ? ["Récupérer les matériaux d’une ruine", "Choisis une ruine ou réfectionne-la directement"] :
      !restoredRoad ? ["Dégager une rue", "La restauration lance la production passive"] :
      !restoredBuilding ? ["Réfectionner un lieu", "Les bâtiments remis en service produisent des ressources"] :
      !bridgeOpen ? ["Ouvrir une voie vers l’autre rive", "Deux passages à réparer sont disposés sur la carte"] :
      ["Premier secteur sécurisé", "La ville s’ouvre sur plusieurs routes"];
    this.setText("#goal-title", goal[0]); this.setText("#goal-progress", goal[1]);
    this.setText("#goal-sheet-copy", goal[0]); this.setText("#goal-sheet-progress", goal[1]);
  }

  private renderStatus(): void {
    const p = this.state.currentPosition;
    this.setText("#position", `Chef d’expédition · case ${p.x + 1}, ${p.y + 1}`);
    const explored = this.level.cells.flat().filter(cell => cell.visibility === "revealed" || cell.visibility === "restored").length;
    this.setText("#map-status", `${explored} cases visibles · ${this.state.explorationCount} découvertes`);
    const production = this.management.production(this.state);
    const rates = Object.entries(production).filter(([, amount]) => amount! > 0).map(([key, amount]) => `+${this.format(amount!)} ${RESOURCE_LABELS[key as keyof Resources] ?? key}/s`);
    this.setText("#production", rates.length ? rates.join(" · ") : "Aucune production active · restaure une rue, un terrain ou un bâtiment.");
  }

  private renderLog(): void {
    const renderLines = (selector: string, lines: string[]): void => {
      const host = this.root.querySelector<HTMLElement>(selector);
      if (!host) return;
      host.replaceChildren(...lines.map(line => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      }));
    };
    renderLines("#log", this.state.log.slice(0, 5));
    renderLines("#journal-sheet-list", this.state.log.slice(0, 30));
  }

  private renderInspection(title: string, description: string, status: string): void {
    this.setText("#inspection-title", title);
    this.setText("#inspection-copy", description);
    this.setText("#inspection-status", status);
    this.root.querySelector<HTMLElement>("#actions")?.replaceChildren();
  }

  private isContextMenuOpen(): boolean {
    const backdrop = this.root.querySelector<HTMLElement>("#context-backdrop");
    const actionBackdrop = this.root.querySelector<HTMLElement>("#action-backdrop");
    return Boolean((backdrop && !backdrop.hidden) || (actionBackdrop && !actionBackdrop.hidden));
  }

  private closeContextMenu(deselect = false): void {
    for (const selector of ["#context-backdrop", "#action-backdrop"]) {
      const backdrop = this.root.querySelector<HTMLElement>(selector);
      if (backdrop) { backdrop.hidden = true; backdrop.classList.remove("is-open"); }
    }
    if (deselect) {
      this.selectedCell = null;
      this.mapView?.highlight(null);
    }
  }

  private showContextMenu(x: number, y: number, cursor?: { x: number; y: number }): void {
    const backdrop = this.root.querySelector<HTMLElement>("#context-backdrop");
    const actionBackdrop = this.root.querySelector<HTMLElement>("#action-backdrop");
    const actionMenu = this.root.querySelector<HTMLElement>("#action-menu");
    const infoMenu = backdrop?.querySelector<HTMLElement>("#context-menu") ?? null;
    const rawTile = this.mapView?.cellScreenBounds(x, y);
    const point = rawTile ? null : this.mapView?.cellScreenPosition(x, y);
    const tile = rawTile
      ? new DOMRect(rawTile.left, rawTile.top, rawTile.width, rawTile.height)
      : point ? new DOMRect(point.x - 16, point.y - 16, 32, 32) : null;
    if (!backdrop || !actionBackdrop || !actionMenu || (!tile && !cursor)) return;

    backdrop.hidden = false;
    actionBackdrop.hidden = false;
    backdrop.classList.add("is-open");
    actionBackdrop.classList.add("is-open");

    if (window.innerWidth < 700) {
      actionMenu.style.removeProperty("left");
      actionMenu.style.removeProperty("top");
      actionMenu.style.removeProperty("right");
      actionMenu.style.removeProperty("bottom");
      actionMenu.style.removeProperty("max-width");
      infoMenu?.style.removeProperty("--context-menu-top");
      infoMenu?.style.removeProperty("--context-menu-right");
      return;
    }

    const edgeGap = 12;
    const mapBounds = this.root.querySelector<HTMLElement>("#map-viewport")?.getBoundingClientRect() ?? null;
    actionMenu.style.removeProperty("right");
    actionMenu.style.removeProperty("bottom");
    if (mapBounds) actionMenu.style.maxWidth = `${Math.max(200, Math.min(320, mapBounds.width - edgeGap * 2))}px`;
    infoMenu?.style.removeProperty("--context-menu-top");
    infoMenu?.style.removeProperty("--context-menu-right");
    const bounds = actionMenu.getBoundingClientRect();

    if (cursor) {
      const menuStyle = window.getComputedStyle(actionMenu);
      const insetX = Number.parseFloat(menuStyle.borderLeftWidth) + Number.parseFloat(menuStyle.paddingLeft);
      const insetY = Number.parseFloat(menuStyle.borderTopWidth) + Number.parseFloat(menuStyle.paddingTop);
      const left = Math.max(edgeGap, Math.min(window.innerWidth - bounds.width - edgeGap, cursor.x - insetX));
      const top = Math.max(edgeGap, Math.min(window.innerHeight - bounds.height - edgeGap, cursor.y - insetY));
      actionMenu.style.left = `${left}px`;
      actionMenu.style.top = `${top}px`;
      this.moveContextMenuIfOverlapping(infoMenu, actionMenu, mapBounds, tile);
      return;
    }

    if (!tile) return;
    const playerPos = this.state.currentPosition;
    const playerTile = Math.abs(playerPos.x - x) <= 1 && Math.abs(playerPos.y - y) <= 1
      ? this.mapView?.cellScreenBounds(playerPos.x, playerPos.y)
      : null;
    const avoidLeft = Math.min(tile.left, playerTile?.left ?? tile.left);
    const avoidTop = Math.min(tile.top, playerTile?.top ?? tile.top);
    const avoidRight = Math.max(tile.right, playerTile?.right ?? tile.right);
    const avoidBottom = Math.max(tile.bottom, playerTile?.bottom ?? tile.bottom);
    const avoid = new DOMRect(avoidLeft, avoidTop, avoidRight - avoidLeft, avoidBottom - avoidTop);

    const tileGap = 14;
    const infoRect = infoMenu?.getBoundingClientRect() ?? null;
    const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
    const rectsOverlap = (left: number, top: number, w: number, h: number, rect: DOMRect, pad = 0): boolean =>
      left < rect.right + pad && left + w > rect.left - pad &&
      top < rect.bottom + pad && top + h > rect.top - pad;

    const areas = mapBounds
      ? [mapBounds, new DOMRect(0, 0, window.innerWidth, window.innerHeight)]
      : [new DOMRect(0, 0, window.innerWidth, window.innerHeight)];

    let chosen: { left: number; top: number } | null = null;
    let fallback: { left: number; top: number } | null = null;
    for (const area of areas) {
      const minLeft = Math.max(edgeGap, area.left + edgeGap);
      const maxLeft = Math.max(minLeft, Math.min(window.innerWidth - bounds.width - edgeGap, area.right - bounds.width - edgeGap));
      const minTop = Math.max(edgeGap, area.top + edgeGap);
      const maxTop = Math.max(minTop, Math.min(window.innerHeight - bounds.height - edgeGap, area.bottom - bounds.height - edgeGap));
      const candidates = [
        { left: avoid.right + tileGap, top: clamp(avoid.top, minTop, maxTop) },
        { left: avoid.left - bounds.width - tileGap, top: clamp(avoid.top, minTop, maxTop) },
        { left: clamp(avoid.left, minLeft, maxLeft), top: avoid.bottom + tileGap },
        { left: clamp(avoid.left, minLeft, maxLeft), top: avoid.top - bounds.height - tileGap }
      ];
      const inArea = candidates.filter(p => p.left >= minLeft && p.left <= maxLeft && p.top >= minTop && p.top <= maxTop);
      const clearOfTile = inArea.filter(p => !rectsOverlap(p.left, p.top, bounds.width, bounds.height, avoid, tileGap - 2));
      const clearOfBoth = infoRect
        ? clearOfTile.filter(p => !rectsOverlap(p.left, p.top, bounds.width, bounds.height, infoRect, 10))
        : clearOfTile;
      if (clearOfBoth.length) { chosen = clearOfBoth[0]; break; }
      if (!fallback && clearOfTile.length) fallback = clearOfTile[0];
    }

    if (!chosen && !fallback) {
      const minLeft = edgeGap;
      const maxLeft = Math.max(minLeft, window.innerWidth - bounds.width - edgeGap);
      const minTop = edgeGap;
      const maxTop = Math.max(minTop, window.innerHeight - bounds.height - edgeGap);
      const candidates = [
        { left: clamp(avoid.right + tileGap, minLeft, maxLeft), top: clamp(avoid.top, minTop, maxTop) },
        { left: clamp(avoid.left - bounds.width - tileGap, minLeft, maxLeft), top: clamp(avoid.top, minTop, maxTop) },
        { left: clamp(avoid.left, minLeft, maxLeft), top: clamp(avoid.bottom + tileGap, minTop, maxTop) },
        { left: clamp(avoid.left, minLeft, maxLeft), top: clamp(avoid.top - bounds.height - tileGap, minTop, maxTop) }
      ];
      fallback = candidates.find(p => !rectsOverlap(p.left, p.top, bounds.width, bounds.height, avoid, 4)) ?? candidates[0];
    }

    const placement = chosen ?? fallback!;
    actionMenu.style.left = `${placement.left}px`;
    actionMenu.style.top = `${placement.top}px`;
    this.moveContextMenuIfOverlapping(infoMenu, actionMenu, mapBounds, avoid);
  }

  private moveContextMenuIfOverlapping(infoMenu: HTMLElement | null, actionMenu: HTMLElement, mapBounds: DOMRect | null, avoidTile: DOMRect | null = null): void {
    if (!infoMenu) return;
    infoMenu.style.removeProperty("--context-menu-top");
    infoMenu.style.removeProperty("--context-menu-right");
    const info = infoMenu.getBoundingClientRect();
    const action = actionMenu.getBoundingClientRect();
    const gap = 10;
    const overlapsRect = (left: number, top: number, rect: DOMRect, pad = gap): boolean =>
      left < rect.right + pad && left + info.width > rect.left - pad &&
      top < rect.bottom + pad && top + info.height > rect.top - pad;
    const overlaps = (left: number, top: number): boolean =>
      overlapsRect(left, top, action, gap) || Boolean(avoidTile && overlapsRect(left, top, avoidTile, 10));
    if (!overlaps(info.left, info.top)) return;

    const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
    const areas = mapBounds
      ? [mapBounds, new DOMRect(0, 0, window.innerWidth, window.innerHeight)]
      : [new DOMRect(0, 0, window.innerWidth, window.innerHeight)];
    const candidates: Array<{ left: number; top: number }> = [];
    for (const area of areas) {
      const minLeft = Math.max(8, area.left + 8);
      const maxLeft = Math.min(window.innerWidth - info.width - 8, area.right - info.width - 8);
      const minTop = Math.max(8, area.top + 8);
      const maxTop = Math.min(window.innerHeight - info.height - 8, area.bottom - info.height - 8);
      if (maxLeft < minLeft || maxTop < minTop) continue;
      const positions = [
        { left: info.left, top: action.bottom + gap },
        { left: info.left, top: action.top - info.height - gap },
        { left: action.right + gap, top: info.top },
        { left: action.left - info.width - gap, top: info.top }
      ];
      candidates.push(...positions.map(point => ({
        left: clamp(point.left, minLeft, maxLeft),
        top: clamp(point.top, minTop, maxTop)
      })).filter(point => !overlaps(point.left, point.top)));
      if (candidates.length) break;
    }

    if (candidates.length === 0) return;
    candidates.sort((a, b) =>
      Math.abs(a.left - info.left) + Math.abs(a.top - info.top) -
      Math.abs(b.left - info.left) - Math.abs(b.top - info.top)
    );
    const position = candidates[0];
    infoMenu.style.setProperty("--context-menu-top", `${position.top}px`);
    infoMenu.style.setProperty("--context-menu-right", `${window.innerWidth - position.left - info.width}px`);
  }

  private addAction(parent: HTMLElement, title: string, detail: string, cost: Partial<Resources> & { energy?: number }, action: () => void): void {
    const button = document.createElement("button"); button.type = "button"; button.className = "action-button";
    if (!parent.querySelector(".action-button")) button.classList.add("primary-action");
    const icon = document.createElement("span"); icon.className = "action-icon";
    icon.textContent = title.toLowerCase().includes("fouill") ? "⌕" : title.toLowerCase().includes("entrer") ? "↘" : title.toLowerCase().includes("repos") ? "☾" : title.toLowerCase().includes("réparer") || title.toLowerCase().includes("réfection") ? "⚒" : title.toLowerCase().includes("explor") ? "⌖" : "◆";
    const text = document.createElement("span"); text.className = "action-copy";
    const name = document.createElement("strong"); name.textContent = title;
    const sub = document.createElement("small"); sub.textContent = detail;
    text.append(name, sub);
    const costView = document.createElement("span"); costView.className = "action-cost";
    const costs = Object.entries(cost).filter(([, amount]) => amount !== 0).map(([key, amount]) => `${amount} ${key === "energy" ? "⚡" : this.resourceShort(key as keyof Resources)}`);
    costView.textContent = costs.join(" · ");
    button.append(icon, text, costView);
    button.dataset.costs = JSON.stringify(cost);
    button.disabled = Object.entries(cost).some(([key, amount]) => this.state.resources[key as keyof Resources] < amount!);
    let pointerDownAt = Number.NEGATIVE_INFINITY;
    button.addEventListener("pointerdown", event => {
      pointerDownAt = event.isPrimary && event.button === 0 ? performance.now() : Number.NEGATIVE_INFINITY;
    });
    button.addEventListener("pointercancel", () => { pointerDownAt = Number.NEGATIVE_INFINITY; });
    button.addEventListener("click", event => {
      const pointerActivated = performance.now() - pointerDownAt < 1000;
      pointerDownAt = Number.NEGATIVE_INFINITY;
      if (event.detail !== 0 && !pointerActivated) {
        event.preventDefault();
        return;
      }
      action();
    });
    parent.append(button);
  }

  private tick(): void {
    const now = performance.now();
    this.management.tick(this.state, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.renderResources(); this.renderStatus();
    this.root.querySelectorAll<HTMLButtonElement>(".action-button[data-costs]").forEach(button => {
      const cost = JSON.parse(button.dataset.costs ?? "{}") as Partial<Resources>;
      button.disabled = Object.entries(cost).some(([key, amount]) => this.state.resources[key as keyof Resources] < amount!);
    });
    this.updateHospitalRestButton();
  }

  private async save(showSuccess = true): Promise<void> {
    try {
      await this.saveManager.save(this.state);
      if (showSuccess) this.showResult("Progression sauvegardée sur cet appareil.");
    }
    catch (error) { console.error("Échec de la sauvegarde :", error); this.showResult("La sauvegarde locale est indisponible.", true); }
  }

  private exportSave(): void {
    try {
      const { filename, content } = this.saveManager.exportSave(this.state);
      const blob = new Blob([content], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      this.showResult("Sauvegarde exportée en JSON.");
    } catch (error) {
      console.error("Échec de l’export JSON :", error);
      this.showResult("Impossible d’exporter la sauvegarde.", true);
    }
  }

  private async importSave(file: File): Promise<void> {
    try {
      const text = await file.text();
      const restored = await this.saveManager.importSave(text);
      this.stopDiceAnimation();
      this.state = restored;
      this.selectedCell = null;
      this.currentInteriorId = null;
      this.selectedRoomId = null;
      this.activeChallenge = null;
      this.lastTick = performance.now();
      this.closeContextMenu(true);
      this.closeSettingsPanel();
      const interiorView = this.root.querySelector<HTMLElement>("#interior-view");
      if (interiorView) interiorView.hidden = true;
      const mapViewport = this.root.querySelector<HTMLElement>("#map-viewport");
      const mapControls = this.root.querySelector<HTMLElement>("#map-controls");
      if (mapViewport) mapViewport.hidden = false;
      if (mapControls) mapControls.hidden = false;
      this.mountMap();
      this.render();
      this.showResult("Sauvegarde importée avec succès.");
    } catch (error) {
      console.error("Échec de l’import JSON :", error);
      const message = error instanceof Error ? error.message : "Fichier de sauvegarde invalide.";
      this.showResult(message, true);
    }
  }

  private reset(): void {
    if (!window.confirm("Recommencer la démo et remplacer la sauvegarde locale ?")) return;
    this.stopDiceAnimation();
    this.state = createInitialState(); this.selectedCell = null; this.currentInteriorId = null; this.selectedRoomId = null;
    this.activeChallenge = null;
    this.lastTick = performance.now();
    this.closeContextMenu(true);
    this.root.querySelector<HTMLElement>("#interior-view")!.hidden = true;
    this.root.querySelector<HTMLElement>("#map-viewport")!.hidden = false;
    this.root.querySelector<HTMLElement>("#map-controls")!.hidden = false;
    this.mountMap(); this.render(); void this.save(false); this.showResult("Nouvelle expédition lancée.");
  }

  private bridgeCost(id: string): Partial<Resources> {
    return BRIDGE_COST[getBridgeRoute(this.state.entities, id)] ?? BRIDGE_COST[0];
  }
  private refitCost(type: CityEntityType): Partial<Resources> {
    return REFIT[type]?.cost ?? {};
  }
  private refitEnergy(type: CityEntityType): number { return REFIT[type]?.energy ?? 0; }
  private entityStatus(mode: string, level: number): string {
    if (mode === "repaired") return "Passage ouvert";
    if (mode === "recycled") return "Ruine triée";
    if (mode === "restored") return `En service · niveau ${level}`;
    return "À l’abandon";
  }
  private terrainDescription(terrain: string): string {
    const labels: Record<string, string> = { water: "Le cours d’eau bloque la progression. Répare un des deux passages pour rejoindre l’autre rive.", empty: "Des gravats et des débris occupent cette case.", prairie: "Terrain dégagé, qui pourra accueillir une petite production de vivres.", forest: "La végétation peut fournir du bois si une scierie est aménagée.", hills: "Les reliefs peuvent accueillir une carrière.", mountain: "Le relief escarpé peut fournir du métal après aménagement." };
    return labels[terrain] ?? "Une partie du quartier révélée par l’expédition.";
  }
  private resourceShort(key: keyof Resources): string { return ({ energy: "énergie", credits: "crédits", scrap: "ferraille", wood: "bois", stone: "pierre", steel: "acier", food: "vivres", technology: "composants", copper: "cuivre" } as Record<string, string>)[key] ?? key; }
  private format(value: number): string { return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "").replace(".", ","); }
  private showResult(message: string, warning = false): void {
    this.setText("#action-result", message);
    const toast = this.root.querySelector<HTMLElement>("#toast");
    if (!toast) return;
    toast.textContent = message; toast.classList.toggle("warning", warning); toast.classList.add("visible");
    if (this.toastTimeout) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      toast.classList.remove("visible");
      this.toastTimeout = 0;
    }, 2400);
  }
  private setText(selector: string, value: string): void { const element = this.root.querySelector(selector); if (element) element.textContent = value; }
}