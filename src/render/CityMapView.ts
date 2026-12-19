import { Application, Assets, Container, Graphics, Rectangle, Sprite, Texture } from "pixi.js";
import type { ArchetypeId, CityEntityState, Level, Position } from "../core/types";
import playerDirectionsUrl from "../../assets/generated/player-directions/player-directions.png";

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
  private drawFrameId: number | null = null;
  private resizeObserver: ResizeObserver;
  private readonly textures = new Map<string, Texture>();
  private readonly loadingTextures = new Set<string>();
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
    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }
    this.host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.playerFallback = new Graphics();
    this.player = new Sprite();
    this.player.anchor.set(0.5, 0.5);
    this.selection = new Graphics();
    this.world.addChild(this.base, this.art, this.tiles, this.labels, this.playerFallback, this.player, this.selection);

    void Assets.load<Texture>(playerDirectionsUrl).then(texture => {
      if (this.destroyed) return;
      texture.source.scaleMode = "nearest";
      this.playerSheet = texture;
      this.clearPlayerFrames();
      this.scheduleDraw();
    }).catch(error => console.warn("ApoTycoon: unable to load expedition character sprites", error));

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
    this.onZoomChange(this.zoom);
    this.resizeObserver.observe(this.host);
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
    this.scheduleDraw();
    if (positionChanged) this.centerOnPlayer();
  }

  highlight(x: number, y: number): void {
    this.selected = { x, y };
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

  private scheduleDraw(): void {
    if (this.destroyed || !this.initialized || this.drawFrameId !== null) return;
    this.drawFrameId = requestAnimationFrame(() => {
      this.drawFrameId = null;
      if (!this.destroyed && this.initialized) this.draw();
    });
  }

  private getVisibleBounds(margin = 2): { minX: number; maxX: number; minY: number; maxY: number } {
    const step = Math.max(1, this.cellSize * this.zoom);
    const rawMinX = Math.floor(-this.world.position.x / step) - margin;
    const rawMaxX = Math.ceil((this.app.screen.width - this.world.position.x) / step) + margin;
    const rawMinY = Math.floor(-this.world.position.y / step) - margin;
    const rawMaxY = Math.ceil((this.app.screen.height - this.world.position.y) / step) + margin;
    return {
      minX: Math.max(0, rawMinX),
      maxX: Math.min(this.level.width - 1, rawMaxX),
      minY: Math.max(0, rawMinY),
      maxY: Math.min(this.level.height - 1, rawMaxY)
    };
  }

  private draw(): void {
    this.base.clear();
    this.tiles.clear();
    this.art.removeChildren().forEach(child => child.destroy());
    this.labels.removeChildren().forEach(child => child.destroy());

    const { minX, maxX, minY, maxY } = this.getVisibleBounds(2);
    const drawnEntities = new Set<string>();

    for (let y = minY; y <= maxY; y++) {
      const row = this.level.cells[y];
      if (!row) continue;
      for (let x = minX; x <= maxX; x++) {
        const cell = row[x];
        if (!cell) continue;

        const px = cell.x * this.cellSize;
        const py = cell.y * this.cellSize;
        const hidden = cell.visibility === "unknown";
        const adjacent = cell.visibility === "adjacent";
        const restored = cell.visibility === "restored";
        const color = hidden ? 0x151a1b : TERRAIN_COLOR[cell.terrain] ?? 0x303536;
        const tile = this.base.roundRect(px, py, this.cellSize, this.cellSize, 1).fill(color);

        const entity = cell.entityId ? this.entities[cell.entityId] : undefined;
        const isEntityOrigin = !entity || (entity.x === cell.x && entity.y === cell.y);

        if (!hidden && !adjacent) {
          const asset = this.cellAsset(cell, entity);
          if (asset && isEntityOrigin) {
            if (cell.entityId) {
              if (drawnEntities.has(cell.entityId)) continue;
              drawnEntities.add(cell.entityId);
            }
            this.drawAsset(asset, px, py);
          } else if (!asset && isEntityOrigin) {
            this.paintTerrain(tile, cell.terrain, px, py);
          }
        } else if (adjacent) {
          this.tiles.roundRect(px + 2, py + 2, this.cellSize - 4, this.cellSize - 4, 3)
            .fill({ color: cell.terrain === "water" ? 0x263e43 : 0x7d8177, alpha: 0.62 })
            .stroke({ color: 0xc3c8b7, alpha: 0.55, width: 1 });
        }

        const interiorLargeCell = entity && (entity.x !== cell.x || entity.y !== cell.y);
        if (!interiorLargeCell) {
          this.tiles.roundRect(px + 0.5, py + 0.5, this.cellSize - 1, this.cellSize - 1, 1)
            .stroke({ color: hidden ? 0x202728 : restored ? 0xc2d196 : 0x1b2222, alpha: restored ? 0.75 : 0.55, width: restored ? 1.5 : 0.7 });
        }
      }
    }
    this.drawOverlays();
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
        const row = state === "restored" || state === "recycled" ? 1 : 0;
        const column = state === "recycled" ? 1 : 0;
        return { file: familyFile(family, row, column), width: 1, height: 1 };
      }
      case "apartment": case "warehouse": case "factory": {
        const family = cell.terrain === "apartment" ? "apartment-states" : cell.terrain === "warehouse" ? "warehouse-states" : "factory-states";
        const row = state === "restored" || state === "recycled" ? 1 : 0;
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
    } else {
      sprite.position.set(x, y);
    }
    this.art.addChild(sprite);
  }

  private requestTexture(file: string): void {
    if (this.loadingTextures.has(file) || this.destroyed) return;
    this.loadingTextures.add(file);
    const url = new URL(`assets/apotycoon/${file}`, document.baseURI).href;
    void Assets.load<Texture>(url).then(texture => {
      this.loadingTextures.delete(file);
      if (this.destroyed) return;
      texture.source.scaleMode = "nearest";
      this.textures.set(file, texture);
      this.scheduleDraw();
    }).catch(error => {
      this.loadingTextures.delete(file);
      console.warn(`ApoTycoon: unable to load image ${file}`, error);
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
      this.scheduleDraw();
      this.app.canvas.style.cursor = "grabbing";
      event.preventDefault();
    }
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.activePointers.has(event.pointerId)) return;
    const gesture = this.dragGesture;
    if (this.activePointers.size === 1 && gesture?.pointerId === event.pointerId && !gesture.moved && !this.pinchGesture) {
      const point = this.toCanvasPoint(event.clientX, event.clientY);
      const x = Math.floor((point.x - this.world.position.x
