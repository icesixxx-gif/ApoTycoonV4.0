import { Application, Container, Graphics, Text } from "pixi.js";
import type { Level } from "../core/types";

export class PixiMapView {
  private app = new Application();
  private world = new Container();
  private player = new Graphics();
  private selected = new Graphics();
  constructor(
    private host: HTMLElement,
    private level: Level,
    private onSelect: (x:number,y:number)=>void,
    private playerPosition: { x: number; y: number }
  ) {}

  async init(): Promise<void> {
    await this.app.init({ background: "#111b1c", resizeTo: this.host, antialias: true, resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true });
    this.host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.draw();
    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;
  }
  private draw(): void {
    const cellSize = Math.min(64, Math.floor(Math.min(this.host.clientWidth / this.level.width, (this.host.clientHeight || 620) / this.level.height)));
    const offsetX = (this.app.screen.width - cellSize * this.level.width) / 2;
    const offsetY = (this.app.screen.height - cellSize * this.level.height) / 2;
    this.world.removeChildren().forEach((child) => {
      if (child !== this.player && child !== this.selected) child.destroy();
    });
    this.player.clear();
    this.selected.clear();
    this.level.cells.forEach((row,y) => row.forEach((cell,x) => {
      const color = cell.visibility === "unknown" ? 0x202a2a :
        cell.visibility === "adjacent" ? 0x56605b :
        cell.terrain === "bunker" ? 0x8c7954 :
        cell.terrain === "factory" ? 0x657d7b :
        cell.terrain === "road" ? 0x77766c : 0x3e5548;
      const tile = new Graphics().roundRect(offsetX+x*cellSize+2, offsetY+y*cellSize+2, cellSize-4, cellSize-4, 6).fill(color).stroke({color:0x9ca99a,alpha:0.22,width:1});
      tile.eventMode = "static"; tile.cursor = "pointer";
      tile.on("pointertap", () => this.onSelect(x,y));
      this.world.addChild(tile);
      if (cell.visibility !== "unknown") {
        const label = cell.terrain === "bunker" ? "B" : cell.terrain === "factory" ? "I" : cell.terrain === "road" ? "·" : "";
        if (label) {
          const text = new Text({text:label,style:{fill:0xf0e9d8,fontSize:Math.max(12,cellSize*.34),fontWeight:"bold"}});
          text.position.set(offsetX+x*cellSize+cellSize*.36,offsetY+y*cellSize+cellSize*.22);
          this.world.addChild(text);
        }
      }
    }));
    this.player.circle(
      offsetX + (this.playerPosition.x + 0.5) * cellSize,
      offsetY + (this.playerPosition.y + 0.5) * cellSize,
      cellSize * 0.19
    ).fill(0xe9bd68);
    this.world.addChild(this.player);
    this.selected.rect(0,0,cellSize-4,cellSize-4).stroke({color:0xf0c66e,width:3});
    this.world.addChild(this.selected);
  }
  refresh(): void { this.draw(); }
  highlight(x:number,y:number): void {
    const cellSize = Math.min(64, Math.floor(Math.min(this.host.clientWidth / this.level.width, (this.host.clientHeight || 620) / this.level.height)));
    const ox = (this.app.screen.width-cellSize*this.level.width)/2, oy=(this.app.screen.height-cellSize*this.level.height)/2;
    this.selected.clear().rect(ox+x*cellSize+2,oy+y*cellSize+2,cellSize-4,cellSize-4).stroke({color:0xf0c66e,width:3});
  }
  setPlayer(x:number,y:number): void {
    this.playerPosition = { x, y };
    const cellSize = Math.min(64, Math.floor(Math.min(this.host.clientWidth / this.level.width, (this.host.clientHeight || 620) / this.level.height)));
    const ox = (this.app.screen.width-cellSize*this.level.width)/2, oy=(this.app.screen.height-cellSize*this.level.height)/2;
    this.player.clear().circle(ox+(x+.5)*cellSize,oy+(y+.5)*cellSize,cellSize*.19).fill(0xe9bd68);
  }
  destroy(): void { this.app.destroy(true, { children: true }); }
}
