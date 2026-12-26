import { Application, Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import type { ArchetypeId, CityEntityState, Level, Position } from "../core/types";

const ATLAS_LAYOUT: Record<string, { columns: number; rows: number }> = {
  roads: { columns: 5, rows: 4 },
  bridges: { columns: 2, rows: 3 },
  "bunker-states": { columns: 2, rows: 1 },
  "house-states": { columns: 2, rows: 2 },
  "shop-states": { columns: 2, rows: 2 },
  "workshop-states": { columns: 2, rows: 2 },
  "apartment-states": { columns: 2, rows: 2 },
  "warehouse-states": { columns: 2, rows: 2 },
  "factory-states": { columns: 2, rows: 2 },
  "police-states": { columns: 3, rows: 1 },
  "hospital-states": { columns: 3, rows: 1 },
  "mall-states": { columns: 3, rows: 1 },
  prairie: { columns: 3, rows: 1 },
  forests: { columns: 3, rows: 1 },
  hills: { columns: 2, rows: 1 },
  mountain: { columns: 2, rows: 1 },
  "water-shores": { columns: 4, rows: 2 },
  "urban-ground": { columns: 2, rows: 1 }
};

const TERRAIN_COLOR: Record<string, number> = {
  bunker: 0x9b8060, road: 0x5b5e5b, house: 0x7d6250, shop: 0x806748,
  workshop: 0x6a6e68, apartment: 0x77736a, warehouse: 0x5c6866,
  factory: 0x677973, police: 0x627889, hospital: 0x7c6d68, mall: 0x82735e,
  prairie: 0x414d3f, forest: 0x34483d, hills: 0x56574c, mountain: 0x555d5d,
  water: 0x263e43, bridge: 0x786a55, empty: 0x303536
};

type Point = { x: number; y: number };
type DragGesture = { pointerId: number; start: Point; last: Point; moved: boolean };
type PinchGesture = { startDistance: number; startZoom: number; worldAnchor: Point };

export class CityMapView {
  private app = new Application();
  private world = new Container();
  private base = new Graphics();
  private art = new Container();
  private tiles = new Graphics();
  private labels = new Container();
  private player!: Sprite;
  private playerFallback!: Graphics;
  private playerSheet: Texture | null = null;
  private readonly playerFrames = new Map<string, Texture>();
  private playerDirection = 0;
  private selection!: Graphics;
  private initialized = false;
  private destroyed = false;
  private resizeObserver: ResizeObserver;
  private readonly textures = new Map<string, Texture>();
  private readonly loadingTextures = new Set<string>();
  private readonly atlasLoads = new Map<string, Promise<Texture>>();
  private pendingDraw = 0;
  private cellSize = 32;
  private zoom = 1.15;
  private readonly defaultZoom = 1.15;
  private selected: { x: number; y: number } | null = null;
  private readonly activePointers = new Map<number, Point>();
  private dragGesture: DragGesture | null = null;
  private pinchGesture: PinchGesture | null = null;

  constructor(
    private host: HTMLElement,
    private level: Level,
    private position: Position,
    private entities: Record<string, CityEntityState>,
    private onSelect: (x: number, y: number, cursor: Point) => void,
    private onZoomChange: (zoom: number) => void,
    private archetypeId: ArchetypeId = "scout"
  ) {
    this.resizeObserver = new ResizeObserver(() => this.resize());
  }

  async init(): Promise<void> {
    this.measure();
    await this.app.init({
      width: Math.max(1, this.host.clientWidth),
      height: Math.max(1, this.host.clientHeight),
      background: 0x171b1c,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true
    });
    this.host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.playerFallback = new Graphics();
    this.player = new Sprite();
    this.player.anchor.set(0.5, 0.5);
    this.player.visible = false;
    this.selection = new Graphics();
    this.world.addChild(this.base, this.art, this.tiles, this.labels, this.playerFallback, this.player, this.selection);
    const playerDirectionsUrl = new URL("generated/player-directions/player-directions.png", document.baseURI).href;
    void Assets.load<Texture>(playerDirectionsUrl)
      .then(texture => {
        if (this.destroyed) {
          texture.destroy(true);
          return;
        }
        texture.source.scaleMode = "nearest";
        this.playerSheet = texture;
        this.player.visible = true;
        this.drawOverlays();
      })
      .catch(error => {
        this.player.visible = false;
        console.warn("ApoTycoon: unable to load expedition character sprites", error);
      });
    this.app.canvas.setAttribute("role", "img");
    this.app.canvas.setAttribute("aria-label", "Carte interactive du Vieux-Centre");
    this.app.canvas.style.width = "100%";
    this.app.canvas.style.height = "100%";
    this.app.canvas.style.touchAction = "none";
    this.app.canvas.style.cursor = "grab";
    this.app.canvas.addEventListener("pointerdown", event => this.handlePointerDown(event));
    this.app.canvas.addEventListener("pointermove", event => this.handlePointerMove(event));
    this.app.canvas.addEventListener("pointerup", event => this.handlePointerUp(event));
    this.app.canvas.addEventListener("pointercancel", event => this.handlePointerCancel(event));
    this.app.canvas.addEventListener("wheel", event => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0012);
      this.zoomAt(this.toCanvasPoint(event.clientX, event.clientY), this.zoom * factor);
    }, { passive: false });
    this.initialized = true;
    this.draw();
    this.centerOnPlayer();
    this.preloadFrontierTextures();
    this.onZoomChange(this.zoom);
    this.resizeObserver.observe(this.host);
    (window as unknown as Record<string, unknown>).exportFullMap = (tileSize = 12) =>
      exportFullMapPng(this.level, tileSize);
  }

  update(level: Level, position: Position, entities: Record<string, CityEntityState>, archetypeId = this.archetypeId): void {
    const positionChanged = position.x !== this.position.x || position.y !== this.position.y;
    if (positionChanged) {
      const dx = position.x - this.position.x;
      const dy = position.y - this.position.y;
      this.playerDirection = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 3 : 1) : (dy < 0 ? 2 : 0);
    }
    this.level = level;
    this.position = position;
    this.entities = entities;
    this.archetypeId = archetypeId;
    if (!this.initialized) return;
    this.draw();
    this.preloadFrontierTextures();
    if (positionChanged) this.centerOnPlayer();
  }

  highlight(x: number | null, y?: number): void {
    this.selected = x === null || y === undefined ? null : { x, y };
    if (!this.initialized) return;
    this.drawOverlays();
  }

  cellScreenPosition(x: number, y: number): { x: number; y: number } | null {
    if (!this.initialized) return null;
    const bounds = this.app.canvas.getBoundingClientRect();
    const point = {
      x: this.world.position.x + (x + 0.5) * this.cellSize * this.zoom,
      y: this.world.position.y + (y + 0.5) * this.cellSize * this.zoom
    };
    return {
      x: bounds.left + point.x / this.app.screen.width * bounds.width,
      y: bounds.top + point.y / this.app.screen.height * bounds.height
    };
  }

  cellScreenBounds(x: number, y: number): { left: number; top: number; right: number; bottom: number; width: number; height: number } | null {
    if (!this.initialized) return null;
    const bounds = this.app.canvas.getBoundingClientRect();
    const scaleX = bounds.width / this.app.screen.width;
    const scaleY = bounds.height / this.app.screen.height;
    const left = bounds.left + (this.world.position.x + x * this.cellSize * this.zoom) * scaleX;
    const top = bounds.top + (this.world.position.y + y * this.cellSize * this.zoom) * scaleY;
    const width = this.cellSize * this.zoom * scaleX;
    const height = this.cellSize * this.zoom * scaleY;
    return { left, top, right: left + width, bottom: top + height, width, height };
  }

  private measure(): void {
    this.cellSize = Math.max(32, Math.min(64, Math.floor(this.host.clientWidth / 20 * 1.25)));
  }

  private resize(): void {
    this.measure();
    if (this.app.renderer) {
      this.app.renderer.resize(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
      this.draw();
      this.centerOnPlayer();
    }
  }

  private draw(): void {
    this.base.clear();
    this.tiles.clear();
    this.art.removeChildren().forEach(child => child.destroy());
    this.labels.removeChildren().forEach(child => child.destroy());
    for (const row of this.level.cells) for (const cell of row) {
      const x = cell.x * this.cellSize;
      const y = cell.y * this.cellSize;
      const hidden = cell.visibility === "unknown";
      const adjacent = cell.visibility === "adjacent";
      const restored = cell.visibility === "restored";
      const color = hidden ? 0x151a1b : TERRAIN_COLOR[cell.terrain] ?? 0x303536;
      const tile = this.base.roundRect(x, y, this.cellSize, this.cellSize, 1).fill(color);
      const entity = cell.entityId ? this.entities[cell.entityId] : undefined;
      const canPreview = !adjacent || !entity || (entity.width === 1 && entity.height === 1);
      if (!hidden && canPreview) {
        const asset = this.cellAsset(cell, entity);
        if (asset && (!entity || (entity.x === cell.x && entity.y === cell.y))) this.drawAsset(asset, x, y);
        else if (!asset && (!entity || (entity.x === cell.x && entity.y === cell.y))) this.paintTerrain(tile, cell.terrain, x, y);
      }
      if (adjacent) {
        this.tiles.roundRect(x + 2, y + 2, this.cellSize - 4, this.cellSize - 4, 3)
          .fill({ color: cell.terrain === "water" ? 0x263e43 : 0x7d8177, alpha: 0.62 })
          .stroke({ color: 0xc3c8b7, alpha: 0.55, width: 1 });
      }
      const interiorLargeCell = entity && (entity.x !== cell.x || entity.y !== cell.y);
      if (!interiorLargeCell) {
        this.tiles.roundRect(x + 0.5, y + 0.5, this.cellSize - 1, this.cellSize - 1, 1)
          .stroke({ color: hidden ? 0x202728 : restored ? 0xc2d196 : 0x1b2222, alpha: restored ? 0.75 : 0.55, width: restored ? 1.5 : 0.7 });
      }
    }
    this.drawOverlays();
  }

  private preloadFrontierTextures(): void {
    for (const row of this.level.cells) for (const cell of row) {
      if (cell.visibility !== "adjacent") continue;
      const entity = cell.entityId ? this.entities[cell.entityId] : undefined;
      const asset = this.cellAsset(cell, entity);
      if (asset) this.requestTexture(asset.file);
    }
  }

  private cellAsset(cell: Level["cells"][number][number], entity?: CityEntityState): { file: string; width: number; height: number; rotation?: number } | null {
    if (entity && (entity.x !== cell.x || entity.y !== cell.y)) return null;
    const state = entity?.mode ?? "ruined";
    const level = entity?.level ?? 0;
    const familyFile = (family: string, row: number, column: number) => `${family}-${row}-${column}.png`;
    switch (cell.terrain) {
      case "road": {
        const topology = this.roadTopology(cell.x, cell.y);
        const row = state === "restored" ? Math.max(1, Math.min(3, level)) : 0;
        return { file: familyFile("roads", row, topology.column), width: 1, height: 1, rotation: topology.rotation };
      }
      case "bridge":
        return { file: familyFile("bridges", state === "repaired" ? 2 : state === "restored" ? 1 : 0, 0), width: 1, height: 1 };
      case "bunker":
        return { file: familyFile("bunker-states", 0, state === "restored" ? 1 : 0), width: 1, height: 1 };
      case "house": case "shop": case "workshop": {
        const family = cell.terrain === "house" ? "house-states" : cell.terrain === "shop" ? "shop-states" : "workshop-states";
        const row = state === "restored" ? 1 : state === "recycled" ? 1 : 0;
        const column = state === "recycled" ? 1 : 0;
        return { file: familyFile(family, row, column), width: 1, height: 1 };
      }
      case "apartment": case "warehouse": case "factory": {
        const family = cell.terrain === "apartment" ? "apartment-states" : cell.terrain === "warehouse" ? "warehouse-states" : "factory-states";
        const row = state === "restored" ? 1 : state === "recycled" ? 1 : 0;
        const column = state === "recycled" ? 1 : 0;
        return { file: familyFile(family, row, column), width: entity?.width ?? 2, height: entity?.height ?? 2 };
      }
      case "police": case "hospital": case "mall": {
        const family = cell.terrain === "police" ? "police-states" : cell.terrain === "hospital" ? "hospital-states" : "mall-states";
        const column = state === "restored" ? 1 : state === "recycled" ? 2 : 0;
        return { file: familyFile(family, 0, column), width: entity?.width ?? 2, height: entity?.height ?? 2 };
      }
      case "prairie":
        return { file: familyFile("prairie", 0, (cell.x + cell.y) % 3), width: 1, height: 1 };
      case "forest":
        return { file: familyFile("forests", 0, (cell.x + cell.y) % 3), width: 1, height: 1 };
      case "hills":
        return { file: familyFile("hills", 0, (cell.x + cell.y) % 2), width: 1, height: 1 };
      case "mountain":
        return { file: familyFile("mountain", 0, (cell.x + cell.y) % 2), width: 1, height: 1 };
      case "water":
        return { file: familyFile("water-shores", 0, 1), width: 1, height: 1 };
      case "empty":
        return { file: familyFile("urban-ground", 0, (cell.x + cell.y) % 2), width: 1, height: 1 };
      default:
        return null;
    }
  }

  private roadTopology(x: number, y: number): { column: number; rotation: number } {
    const isRoad = (nx: number, ny: number) => this.level.cells[ny]?.[nx]?.terrain === "road";
    const mask = [isRoad(x, y - 1), isRoad(x + 1, y), isRoad(x, y + 1), isRoad(x - 1, y)];
    const directions = mask.flatMap((connected, index) => connected ? [index] : []);
    if (directions.length >= 4) return { column: 3, rotation: 0 };
    if (directions.length === 3) {
      const missing = mask.indexOf(false);
      const rotationByMissingSide = [Math.PI, Math.PI * 1.5, 0, Math.PI / 2];
      return { column: 2, rotation: rotationByMissingSide[missing] ?? 0 };
    }
    if (directions.length === 2) {
      if ((directions[0] + 2) % 4 === directions[1]) return { column: 0, rotation: directions.includes(1) ? Math.PI / 2 : 0 };
      const cornerRotation: Record<string, number> = { "0,1": 0, "1,2": Math.PI / 2, "2,3": Math.PI, "0,3": Math.PI * 1.5 };
      return { column: 1, rotation: cornerRotation[directions.join(",")] ?? 0 };
    }
    if (directions.length === 1) return { column: 4, rotation: directions[0] * Math.PI / 2 };
    return { column: 4, rotation: 0 };
  }

  private drawAsset(asset: { file: string; width: number; height: number; rotation?: number }, x: number, y: number): void {
    const texture = this.textures.get(asset.file);
    if (!texture) {
      this.requestTexture(asset.file);
      return;
    }
    const sprite = new Sprite(texture);
    const size = this.cellSize;
    sprite.width = size * asset.width;
    sprite.height = size * asset.height;
    if (asset.rotation !== undefined && asset.rotation !== 0) {
      sprite.anchor.set(0.5);
      sprite.position.set(x + size / 2, y + size / 2);
      sprite.rotation = asset.rotation;
    } else sprite.position.set(x, y);
    this.art.addChild(sprite);
  }

  private requestTexture(file: string): void {
    if (this.destroyed) return;
    const directory = Object.keys(ATLAS_LAYOUT).find(name => file.startsWith(`${name}-`));
    const coordinates = file.match(/-(\d+)-(\d+)\.png$/);
    if (!directory || !coordinates) {
      console.warn(`ApoTycoon: invalid atlas sprite reference ${file}`);
      return;
    }
    const layout = ATLAS_LAYOUT[directory];
    const row = Number(coordinates[1]);
    const column = Number(coordinates[2]);
    if (row >= layout.rows || column >= layout.columns) {
      console.warn(`ApoTycoon: sprite ${file} is outside the ${directory} atlas grid.`);
      return;
    }
    if (this.loadingTextures.has(directory) || this.atlasLoads.has(directory)) return;

    this.loadingTextures.add(directory);
    const url = new URL(`generated/${directory}/${directory}.png`, document.baseURI).href;
    const atlasLoad = Assets.load<Texture>(url).then(atlas => {
      atlas.source.scaleMode = "nearest";
      return atlas;
    });
    this.atlasLoads.set(directory, atlasLoad);
    void atlasLoad.then(atlas => {
      if (this.destroyed) return;
      for (let spriteRow = 0; spriteRow < layout.rows; spriteRow++) {
        for (let spriteColumn = 0; spriteColumn < layout.columns; spriteColumn++) {
          const left = Math.round(spriteColumn * atlas.width / layout.columns);
          const right = Math.round((spriteColumn + 1) * atlas.width / layout.columns);
          const top = Math.round(spriteRow * atlas.height / layout.rows);
          const bottom = Math.round((spriteRow + 1) * atlas.height / layout.rows);
          const spriteFile = `${directory}-${spriteRow}-${spriteColumn}.png`;
          this.textures.set(spriteFile, new Texture({
            source: atlas.source,
            frame: new Rectangle(left, top, right - left, bottom - top)
          }));
        }
      }
      this.loadingTextures.delete(directory);
      if (!this.pendingDraw) {
        this.pendingDraw = requestAnimationFrame(() => {
          this.pendingDraw = 0;
          if (!this.destroyed) this.draw();
        });
      }
    }).catch(error => {
      this.loadingTextures.delete(directory);
      if (this.atlasLoads.get(directory) === atlasLoad) this.atlasLoads.delete(directory);
      console.warn(`ApoTycoon: unable to load atlas ${directory}`, error);
    });
  }

  private toCanvasPoint(clientX: number, clientY: number): Point {
    const bounds = this.app.canvas.getBoundingClientRect();
    return {
      x: bounds.width ? (clientX - bounds.left) / bounds.width * this.app.screen.width : 0,
      y: bounds.height ? (clientY - bounds.top) / bounds.height * this.app.screen.height : 0
    };
  }

  private handlePointerDown(event: PointerEvent): void {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = this.toCanvasPoint(event.clientX, event.clientY);
    this.activePointers.set(event.pointerId, point);
    this.app.canvas.setPointerCapture(event.pointerId);
    if (this.activePointers.size === 1) {
      this.dragGesture = { pointerId: event.pointerId, start: point, last: point, moved: false };
      this.pinchGesture = null;
    } else if (this.activePointers.size === 2) {
      this.dragGesture = null;
      this.startPinch();
    }
    event.preventDefault();
  }

  private handlePointerMove(event: PointerEvent): void {
    if (!this.activePointers.has(event.pointerId)) return;
    const point = this.toCanvasPoint(event.clientX, event.clientY);
    this.activePointers.set(event.pointerId, point);
    if (this.activePointers.size >= 2 && this.pinchGesture) {
      this.updatePinch();
      this.app.canvas.style.cursor = "grabbing";
      event.preventDefault();
      return;
    }
    const gesture = this.dragGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const fromStartX = point.x - gesture.start.x;
    const fromStartY = point.y - gesture.start.y;
    if (!gesture.moved && Math.hypot(fromStartX, fromStartY) > 5) gesture.moved = true;
    if (gesture.moved) {
      this.world.position.set(this.world.position.x + point.x - gesture.last.x, this.world.position.y + point.y - gesture.last.y);
      gesture.last = point;
      this.clampWorld();
      this.app.canvas.style.cursor = "grabbing";
      event.preventDefault();
    }
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.activePointers.has(event.pointerId)) return;
    const gesture = this.dragGesture;
    if (this.activePointers.size === 1 && gesture?.pointerId === event.pointerId && !gesture.moved && !this.pinchGesture) {
      const point = this.toCanvasPoint(event.clientX, event.clientY);
      const x = Math.floor((point.x - this.world.position.x) / (this.cellSize * this.zoom));
      const y = Math.floor((point.y - this.world.position.y) / (this.cellSize * this.zoom));
      if (this.level.cells[y]?.[x]?.visibility !== "unknown") this.onSelect(x, y, { x: event.clientX, y: event.clientY });
    }
    this.activePointers.delete(event.pointerId);
    if (this.pinchGesture) {
      this.pinchGesture = null;
      const remaining = this.activePointers.entries().next();
      if (!remaining.done) {
        const [pointerId, point] = remaining.value;
        this.dragGesture = { pointerId, start: point, last: point, moved: true };
      }
    } else if (gesture?.pointerId === event.pointerId) {
      this.dragGesture = null;
    }
    if (this.activePointers.size === 0) this.app.canvas.style.cursor = "grab";
  }

  private handlePointerCancel(event: PointerEvent): void {
    this.activePointers.delete(event.pointerId);
    this.dragGesture = null;
    this.pinchGesture = null;
    this.app.canvas.style.cursor = "grab";
  }

  private startPinch(): void {
    const points = Array.from(this.activePointers.values());
    if (points.length < 2) return;
    const [a, b] = points;
    const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.pinchGesture = {
      startDistance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      startZoom: this.zoom,
      worldAnchor: { x: (center.x - this.world.position.x) / this.zoom, y: (center.y - this.world.position.y) / this.zoom }
    };
  }

  private updatePinch(): void {
    const points = Array.from(this.activePointers.values());
    const pinch = this.pinchGesture;
    if (points.length < 2 || !pinch) return;
    const [a, b] = points;
    const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const distance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    this.zoom = this.clampZoom(pinch.startZoom * distance / pinch.startDistance);
    this.world.scale.set(this.zoom);
    this.world.position.set(center.x - pinch.worldAnchor.x * this.zoom, center.y - pinch.worldAnchor.y * this.zoom);
    this.clampWorld();
    this.onZoomChange(this.zoom);
  }

  private zoomAt(point: Point, nextZoom: number): void {
    const zoom = this.clampZoom(nextZoom);
    if (zoom === this.zoom) return;
    const anchor = { x: (point.x - this.world.position.x) / this.zoom, y: (point.y - this.world.position.y) / this.zoom };
    this.zoom = zoom;
    this.world.scale.set(this.zoom);
    this.world.position.set(point.x - anchor.x * this.zoom, point.y - anchor.y * this.zoom);
    this.clampWorld();
    this.onZoomChange(this.zoom);
  }

  private clampZoom(value: number): number { return Math.max(0.18, Math.min(5, value)); }

  zoomBy(factor: number): void {
    if (!this.initialized) return;
    this.zoomAt({ x: this.app.screen.width / 2, y: this.app.screen.height / 2 }, this.zoom * factor);
  }

  recenter(): void {
    if (!this.initialized) return;
    this.zoom = this.defaultZoom;
    this.world.scale.set(this.zoom);
    this.centerOnPlayer();
    this.onZoomChange(this.zoom);
  }

  private centerOnPlayer(): void {
    if (!this.initialized) return;
    this.world.scale.set(this.zoom);
    this.world.position.set(
      this.app.screen.width / 2 - (this.position.x + 0.5) * this.cellSize * this.zoom,
      this.app.screen.height / 2 - (this.position.y + 0.5) * this.cellSize * this.zoom
    );
    this.clampWorld();
  }

  private clampWorld(): void {
    const width = this.level.width * this.cellSize * this.zoom;
    const height = this.level.height * this.cellSize * this.zoom;
    this.world.position.x = width <= this.app.screen.width ? (this.app.screen.width - width) / 2 : Math.max(this.app.screen.width - width, Math.min(0, this.world.position.x));
    this.world.position.y = height <= this.app.screen.height ? (this.app.screen.height - height) / 2 : Math.max(this.app.screen.height - height, Math.min(0, this.world.position.y));
  }

  private paintTerrain(graphic: Graphics, terrain: string, x: number, y: number): void {
    const pad = this.cellSize * 0.17;
    switch (terrain) {
      case "road":
        graphic.rect(x + this.cellSize * 0.43, y + 3, this.cellSize * 0.14, this.cellSize - 6).fill({ color: 0xaaa18c, alpha: 0.28 });
        graphic.rect(x + 3, y + this.cellSize * 0.43, this.cellSize - 6, this.cellSize * 0.14).fill({ color: 0xaaa18c, alpha: 0.28 });
        break;
      case "forest":
        graphic.circle(x + this.cellSize * 0.38, y + this.cellSize * 0.46, this.cellSize * 0.2).fill(0x263d32);
        graphic.circle(x + this.cellSize * 0.64, y + this.cellSize * 0.58, this.cellSize * 0.24).fill(0x263d32);
        graphic.circle(x + this.cellSize * 0.42, y + this.cellSize * 0.66, this.cellSize * 0.15).fill(0x53624b);
        break;
      case "hills": case "mountain":
        graphic.poly([x + pad, y + this.cellSize * 0.78, x + this.cellSize * 0.42, y + pad, x + this.cellSize * 0.8, y + this.cellSize * 0.78]).fill(terrain === "mountain" ? 0x747c79 : 0x79776b);
        graphic.poly([x + this.cellSize * 0.39, y + this.cellSize * 0.78, x + this.cellSize * 0.72, y + this.cellSize * 0.34, x + this.cellSize - pad, y + this.cellSize * 0.78]).fill(0x5e625d);
        break;
      case "water":
        for (let i = 0; i < 3; i++) graphic.moveTo(x + 5, y + this.cellSize * (0.32 + i * 0.18)).bezierCurveTo(x + this.cellSize * 0.38, y + this.cellSize * (0.2 + i * 0.18), x + this.cellSize * 0.62, y + this.cellSize * (0.45 + i * 0.18), x + this.cellSize - 5, y + this.cellSize * (0.3 + i * 0.18)).stroke({ color: 0x698990, alpha: 0.55, width: 1.4 });
        break;
      case "bridge":
        graphic.rect(x + 3, y + this.cellSize * 0.36, this.cellSize - 6, this.cellSize * 0.28).fill(0x796c56);
        graphic.moveTo(x + 4, y + this.cellSize * 0.31).lineTo(x + this.cellSize - 4, y + this.cellSize * 0.31).stroke({ color: 0xc3ac7f, width: 2 });
        break;
      case "empty":
        graphic.circle(x + this.cellSize * 0.28, y + this.cellSize * 0.34, 3).fill({ color: 0x717875, alpha: 0.35 });
        graphic.circle(x + this.cellSize * 0.69, y + this.cellSize * 0.71, 4).fill({ color: 0x717875, alpha: 0.3 });
        break;
      default:
        graphic.roundRect(x + 5, y + 6, this.cellSize - 10, this.cellSize - 12, 3).fill(0x1d2424);
        graphic.rect(x + 8, y + 8, this.cellSize - 16, this.cellSize * 0.18).fill(0xb78a60);
        graphic.rect(x + this.cellSize * 0.25, y + this.cellSize * 0.48, this.cellSize * 0.12, this.cellSize * 0.16).fill(0xc2aa7e);
        graphic.rect(x + this.cellSize * 0.63, y + this.cellSize * 0.48, this.cellSize * 0.12, this.cellSize * 0.16).fill(0xc2aa7e);
    }
  }

  private paintLabel(terrain: string, x: number, y: number): void {
    const labels: Record<string, string> = {
      bunker: "B7", road: "═", house: "M", shop: "C", workshop: "A", apartment: "I",
      warehouse: "E", factory: "U", police: "P", hospital: "H", mall: "CC",
      prairie: "·", forest: "♣", hills: "▲", mountain: "△", bridge: "↔", empty: "×"
    };
    const label = labels[terrain];
    if (!label) return;
    const text = new Text({ text: label, style: { fill: 0xf1dfbd, fontFamily: "Arial, sans-serif", fontSize: Math.max(13, this.cellSize * 0.34), fontWeight: "bold" } });
    text.anchor.set(0.5);
    text.position.set(x + this.cellSize / 2, y + this.cellSize / 2);
    this.labels.addChild(text);
  }

  private paintAdjacentMarker(terrain: string, x: number, y: number): void {
    const labels: Record<string, string> = { road: "═", house: "M", shop: "C", workshop: "A", apartment: "I", warehouse: "E", factory: "U", police: "P", hospital: "H", mall: "CC", prairie: "·", forest: "♣", hills: "▲", mountain: "△", bridge: "↔" };
    const label = labels[terrain];
    if (!label) return;
    const text = new Text({ text: label, style: { fill: 0xb9c2b8, fontFamily: "Arial, sans-serif", fontSize: Math.max(12, this.cellSize * 0.3), fontWeight: "bold" } });
    text.anchor.set(0.5);
    text.position.set(x + this.cellSize / 2, y + this.cellSize / 2);
    this.labels.addChild(text);
  }

  private drawOverlays(): void {
    const centerX = (this.position.x + 0.5) * this.cellSize;
    const centerY = (this.position.y + 0.5) * this.cellSize;
    const rowByArchetype: Record<ArchetypeId, number> = { warrior: 0, scout: 1, thief: 2, technical: 3 };
    if (this.playerSheet) {
      const key = `${this.archetypeId}:${this.playerDirection}`;
      let frame = this.playerFrames.get(key);
      if (!frame) {
        const columns = 4;
        const rows = 4;
        const frameWidth = this.playerSheet.width / columns;
        const frameHeight = this.playerSheet.height / rows;
        frame = new Texture({ source: this.playerSheet.source, frame: new Rectangle(this.playerDirection * frameWidth, rowByArchetype[this.archetypeId] * frameHeight, frameWidth, frameHeight) });
        this.playerFrames.set(key, frame);
      }
      this.player.texture = frame;
      this.player.width = this.cellSize * 0.84;
      this.player.height = this.cellSize * 0.84;
      this.player.position.set(centerX, centerY);
      this.player.visible = true;
      this.playerFallback.clear();
    } else {
      this.player.visible = false;
      const pixel = Math.max(2, Math.floor(this.cellSize / 12));
      this.playerFallback.clear();
      this.playerFallback.rect(centerX - pixel * 2, centerY - pixel * 5, pixel * 4, pixel * 3).fill(0x9b775a);
      this.playerFallback.rect(centerX - pixel * 3, centerY - pixel * 2, pixel * 6, pixel * 5).fill(0x6e8068);
      this.playerFallback.rect(centerX - pixel * 4, centerY - pixel, pixel, pixel * 3).fill(0xd0b27a);
      this.playerFallback.rect(centerX + pixel * 3, centerY - pixel, pixel, pixel * 3).fill(0xd0b27a);
      this.playerFallback.rect(centerX - pixel * 2, centerY + pixel * 3, pixel * 2, pixel * 3).fill(0x383b34);
      this.playerFallback.rect(centerX, centerY + pixel * 3, pixel * 2, pixel * 3).fill(0x383b34);
    }
    this.selection.clear();
    if (this.selected) {
      const x = this.selected.x * this.cellSize + 2;
      const y = this.selected.y * this.cellSize + 2;
      const size = Math.max(8, this.cellSize - 4);
      const corner = Math.max(5, Math.min(14, this.cellSize * 0.22));
      const line = this.selection;
      line.moveTo(x, y + corner).lineTo(x, y).lineTo(x + corner, y);
      line.moveTo(x + size - corner, y).lineTo(x + size, y).lineTo(x + size, y + corner);
      line.moveTo(x, y + size - corner).lineTo(x, y + size).lineTo(x + corner, y + size);
      line.moveTo(x + size - corner, y + size).lineTo(x + size, y + size).lineTo(x + size, y + size - corner);
      line.stroke({ color: 0x171b1c, width: 4 });
      line.moveTo(x, y + corner).lineTo(x, y).lineTo(x + corner, y);
      line.moveTo(x + size - corner, y).lineTo(x + size, y).lineTo(x + size, y + corner);
      line.moveTo(x, y + size - corner).lineTo(x, y + size).lineTo(x + corner, y + size);
      line.moveTo(x + size - corner, y + size).lineTo(x + size, y + size).lineTo(x + size, y + size - corner);
      line.stroke({ color: 0xf5d77f, width: 2 });
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.pendingDraw) cancelAnimationFrame(this.pendingDraw);
    this.resizeObserver.disconnect();
    this.playerFrames.forEach(frame => frame.destroy());
    this.playerFrames.clear();
    this.textures.forEach(texture => texture.destroy(false));
    this.textures.clear();
    this.playerSheet?.destroy(true);
    this.playerSheet = null;
    this.app.destroy(true, { children: true });
  }
}

export function exportFullMapPng(level: Level, tileSize = 16): void {
  const width = level.width;
  const height = level.height;
  const canvas = document.createElement("canvas");
  canvas.width = width * tileSize;
  canvas.height = height * tileSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Palette lisible à fort contraste pour l'export carte
  const EXPORT_COLORS: Record<string, string> = {
    bunker: "#f2c76e",
    road: "#7f878c",
    bridge: "#c8a97e",
    house: "#c97a5d",
    shop: "#d49a4c",
    workshop: "#9aa5a0",
    apartment: "#b0a695",
    warehouse: "#6e8e94",
    factory: "#7fb0a2",
    police: "#4e89c7",
    hospital: "#d95f5f",
    mall: "#c292d4",
    prairie: "#5b7d4c",
    forest: "#2f573a",
    hills: "#8c8369",
    mountain: "#6e7378",
    water: "#2a6f97",
    empty: "#25292b"
  };

  const LABELS: Record<string, string> = {
    bunker: "B7",
    house: "M",
    shop: "C",
    workshop: "A",
    apartment: "I",
    warehouse: "E",
    factory: "U",
    police: "P",
    hospital: "H",
    mall: "CC"
  };

  // Fond
  ctx.fillStyle = "#181914";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 1. Remplissage + bordure de chaque case
  for (const row of level.cells) {
    for (const cell of row) {
      const px = cell.x * tileSize;
      const py = cell.y * tileSize;

      ctx.fillStyle = EXPORT_COLORS[cell.terrain] ?? "#25292b";
      ctx.fillRect(px, py, tileSize, tileSize);

      // Séparation nette entre chaque case
      ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);

      // Étiquette courte pour les bâtiments (si la taille de case suffit)
      const label = LABELS[cell.terrain];
      if (label && tileSize >= 14) {
        ctx.fillStyle = cell.terrain === "bunker" ? "#181914" : "#ffffff";
        ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.48))}px Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, px + tileSize / 2, py + tileSize / 2 + 0.5);
      }

      // Contour jaune épais autour du Bunker 7
      if (cell.terrain === "bunker") {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(2, Math.floor(tileSize / 6));
        ctx.strokeRect(px + 1, py + 1, tileSize - 2, tileSize - 2);
      }
    }
  }

  // 2. Quadrillage fin tous les 10 cases (sans masquer le terrain)
  ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 10) {
    ctx.beginPath();
    ctx.moveTo(x * tileSize + 0.5, 0);
    ctx.lineTo(x * tileSize + 0.5, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 10) {
    ctx.beginPath();
    ctx.moveTo(0, y * tileSize + 0.5);
    ctx.lineTo(canvas.width, y * tileSize + 0.5);
    ctx.stroke();
  }

  // Téléchargement automatique
  const link = document.createElement("a");
  link.download = `apotycoon-map-${width}x${height}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}