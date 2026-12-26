import { resolveAssetUrl } from "../core/assetUrl";

type AssetEntry = { file: string; category: string; url: string; width?: number; height?: number };
type ReferenceEntry = { file: string; url: string; role: "Planche de style" | "Référence graphique" };

const GENERATED_ASSET_CATEGORIES = [
  "apartment-states", "brand-mark", "bridges", "bunker-states", "cache-traps-clues",
  "crop-levels", "encounter-icons", "faction-emblems", "factory-states", "forests",
  "gear-icons", "gold-site-levels", "hills", "hospital-states", "house-states",
  "interior-hospital", "interior-mall", "interior-police", "iron-site-levels",
  "large-sawmill-levels", "mall-states", "mountain", "narrative-landmarks",
  "npc-characters", "player-classes", "player-directions", "player-portraits",
  "police-states", "prairie", "promo-key-art", "quarry-levels", "quest-buff-icons",
  "resource-icons", "roads", "shop-states", "skill-icons", "small-sawmill-levels",
  "stray-dogs", "ui-icons", "urban-ground", "urban-props", "visibility-fog",
  "warehouse-states", "water-shores", "workshop-states"
];

type EditorState = {
  image: HTMLImageElement | null;
  sourceName: string;
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  crop: boolean;
  footprint: string;
  assetKind: string;
  anchor: string;
};

export class AssetEditor {
  private readonly state: EditorState = { image: null, sourceName: "asset", zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, flipX: false, flipY: false, crop: true, footprint: "1x1", assetKind: "building", anchor: "bottom-center" };
  private readonly canvas = document.createElement("canvas");
  private readonly ctx = this.canvas.getContext("2d")!;
  private readonly backdrop: HTMLDivElement;
  private readonly fileInput = document.createElement("input");
  private readonly referenceInput = document.createElement("input");
  private readonly library: AssetEntry[] = [];
  private readonly references: ReferenceEntry[] = [];
  private activeLibrary = "ApoTycoon · Runtime";
  private libraryHost!: HTMLElement;
  private title!: HTMLElement;
  private zoomLabel!: HTMLElement;
  private referencesHost!: HTMLElement;
  private drag: { x: number; y: number; ox: number; oy: number } | null = null;
  private readonly history: Array<{ zoom: number; offsetX: number; offsetY: number; rotation: number; flipX: boolean; flipY: boolean }> = [];
  private historyIndex = -1;

  constructor(private readonly root: HTMLElement) {
    this.fileInput.type = "file";
    this.fileInput.accept = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
    this.fileInput.multiple = true;
    this.fileInput.addEventListener("change", () => this.importFiles(this.fileInput.files));
    this.referenceInput.type = "file";
    this.referenceInput.accept = this.fileInput.accept;
    this.referenceInput.multiple = true;
    this.referenceInput.addEventListener("change", () => this.importReferences(this.referenceInput.files));
    this.backdrop = document.createElement("div");
    this.backdrop.className = "asset-editor-backdrop";
    this.backdrop.hidden = true;
    this.backdrop.innerHTML = `
      <section class="asset-editor" role="dialog" aria-modal="true" aria-labelledby="asset-editor-title">
        <header class="asset-editor-head"><div><span class="eyebrow">ATELIER GRAPHIQUE</span><h2 id="asset-editor-title">Éditeur d’assets</h2><p>Prépare une image, puis exporte-la dans le format de ton choix.</p></div><button class="context-close" data-editor="close" aria-label="Fermer">×</button></header>
        <div class="asset-editor-body">
          <aside class="asset-library"><div class="asset-library-head"><strong>Bibliothèque</strong><button class="tool-button" data-editor="import">＋ Importer</button></div><input class="asset-search" placeholder="Rechercher un asset…" aria-label="Rechercher un asset"><div class="asset-drop" data-editor="import">Dépose tes images ici<br><small>PNG, JPG, WEBP, SVG</small></div><div class="asset-library-grid"></div><section class="reference-panel"><div class="asset-library-head"><strong>Références</strong><button class="tool-button" data-editor="references">＋ Ajouter</button></div><p>Ajoute une planche de style ou des images pour guider le brief.</p><div class="reference-list"></div></section></aside>
          <main class="asset-workspace"><div class="asset-toolbar"><div><strong class="asset-name">Aucun asset sélectionné</strong><small class="asset-meta">—</small></div><div class="asset-toolbar-actions"><button class="tool-button" data-editor="fit">Ajuster</button><button class="tool-button" data-editor="reset">Réinitialiser</button></div></div><div class="asset-canvas-wrap"><div class="asset-checker"><canvas></canvas><div class="asset-crop-frame" aria-hidden="true"></div></div><div class="asset-empty">Choisis un asset ou importe une image pour commencer.</div></div><div class="asset-controls"><div class="asset-control-group"><span>Zoom</span><button class="tool-button" data-editor="zoom-out">−</button><span class="asset-zoom">100 %</span><button class="tool-button" data-editor="zoom-in">＋</button></div><div class="asset-control-group"><button class="tool-button" data-editor="left">↶ Rotation</button><button class="tool-button" data-editor="flip-x">↔ Miroir X</button><button class="tool-button" data-editor="flip-y">↕ Miroir Y</button><label class="asset-check"><input type="checkbox" checked data-editor="crop-toggle"> Recadrage carré</label></div></div><section class="asset-prompt-panel"><div class="asset-prompt-heading"><div><span class="eyebrow">BRIEF IA</span><strong>Travailler sur cet asset</strong></div><span class="asset-prompt-badge">PRÊT À COPIER</span></div><textarea class="asset-prompt" placeholder="Ex. Remplace le toit par une tôle rouillée, vue orthographique verticale stricte à 90° (nadir), fond transparent réel, sans bordure ni ombre portée extérieure, palette post-apocalyptique. Aucun texte, aucun filigrane."></textarea><div class="asset-prompt-row"><label>À éviter <input class="asset-negative-prompt" placeholder="texte, logo, flou, artefacts, ombre portée…"></label><div><button class="tool-button" data-editor="prompt-copy">Copier le prompt</button><button class="tool-button" data-editor="prompt-export">Exporter le brief</button></div></div></section><footer class="asset-export"><label>Format <select data-editor="format"><option value="png">PNG transparent</option><option value="jpeg">JPEG</option><option value="webp">WEBP</option></select></label><button class="tool-button" data-editor="download">⇩ Télécharger l’asset</button></footer></main>
        </div>
        <p class="asset-hint">Glisse l’image pour la déplacer · molette pour zoomer · le recadrage exporte uniquement la zone visible.</p>
      </section>`;
    this.root.append(this.backdrop);
    this.libraryHost = this.backdrop.querySelector(".asset-library-grid")!;
    this.title = this.backdrop.querySelector(".asset-name")!;
    this.zoomLabel = this.backdrop.querySelector(".asset-zoom")!;
    this.referencesHost = this.backdrop.querySelector(".reference-list")!;
    this.backdrop.querySelector("canvas")!.replaceWith(this.canvas);
    this.mountFootprintControls();
    this.mountTopTools();
    this.mountLibraryExplorer();
    this.mountWorkflowTools();
    this.bind();
  }

  private mountWorkflowTools(): void {
    const tools = this.backdrop.querySelector<HTMLElement>(".asset-top-tools");
    if (!tools) return;
    const workflow = document.createElement("div");
    workflow.className = "asset-workflow-tools";
    workflow.innerHTML = `<button class="tool-button" data-editor="save" title="Enregistrer la session">▣</button><button class="tool-button" data-editor="undo" title="Annuler">↶</button><button class="tool-button" data-editor="redo" title="Rétablir">↷</button><button class="tool-button" data-editor="grid" title="Afficher la grille">▦</button><button class="tool-button" data-editor="trim" title="Couper aux pixels visibles">✂</button><label class="zoom-edit" title="Zoom"><input class="zoom-input" type="number" min="25" max="500" step="5" value="100" aria-label="Pourcentage de zoom">%</label><select class="zoom-anchor" title="Ancre du zoom" aria-label="Ancre du zoom"><option value="pointer">Pointeur</option><option value="center">Centre</option><option value="top-left">Haut-gauche</option></select>`;
    tools.prepend(workflow);
    workflow.querySelector<HTMLInputElement>(".zoom-input")?.addEventListener("change", event => { this.setZoom(Number((event.target as HTMLInputElement).value) / 100, 260, 260); });
  }

  private mountTopTools(): void {
    const head = this.backdrop.querySelector<HTMLElement>(".asset-editor-head");
    const source = this.backdrop.querySelector<HTMLElement>(".asset-toolbar-actions");
    const footprint = this.backdrop.querySelector<HTMLElement>(".asset-footprint");
    const controls = this.backdrop.querySelector<HTMLElement>(".asset-controls");
    if (!head || !source || !footprint || !controls) return;
    const tools = document.createElement("div");
    tools.className = "asset-top-tools";
    tools.append(footprint, controls, source);
    head.append(tools);
  }

  private mountLibraryExplorer(): void {
    const library = this.backdrop.querySelector<HTMLElement>(".asset-library");
    const search = this.backdrop.querySelector(".asset-search");
    if (!library || !search) return;
    const explorer = document.createElement("div");
    explorer.className = "asset-library-explorer";
    explorer.innerHTML = `<span>Bibliothèque active</span><select aria-label="Bibliothèque active"><option>ApoTycoon · Runtime</option><option>Tests · Style peint</option><option>Tests · Pixel art</option></select><div><input placeholder="Nouvelle bibliothèque…" aria-label="Nouvelle bibliothèque"><button class="tool-button" type="button">＋</button></div>`;
    library.insertBefore(explorer, search);
    const select = explorer.querySelector("select") as HTMLSelectElement;
    const input = explorer.querySelector("input") as HTMLInputElement;
    const add = explorer.querySelector("button")!;
    const saved = JSON.parse(localStorage.getItem("apotycoon-asset-libraries") || "[]") as string[];
    saved.forEach(name => this.addLibraryOption(select, name));
    select.addEventListener("change", () => { this.activeLibrary = select.value; });
    add.addEventListener("click", () => { const name = input.value.trim(); if (!name) return; this.addLibraryOption(select, name); select.value = name; input.value = ""; this.activeLibrary = name; localStorage.setItem("apotycoon-asset-libraries", JSON.stringify(Array.from(select.options).slice(3).map(option => option.value))); });
  }

  private addLibraryOption(select: HTMLSelectElement, name: string): void { if (!Array.from(select.options).some(option => option.value === name)) select.add(new Option(name, name)); }

  private mountFootprintControls(): void {
    const canvasWrap = this.backdrop.querySelector(".asset-canvas-wrap");
    if (!canvasWrap) return;
    const controls = document.createElement("div");
    controls.className = "asset-footprint";
    controls.innerHTML = `<label>Type <select data-footprint="kind"><option value="building">Grand bâtiment</option><option value="terrain">Terrain</option><option value="road">Route</option><option value="decor">Décor</option></select></label><label>Empreinte <select data-footprint="size"><option>1x1</option><option>2x2</option><option>3x3</option><option>4x2</option><option>4x4</option></select></label><label>Ancrage <select data-footprint="anchor"><option value="bottom-center">Bas-centre</option><option value="center">Centre</option><option value="top-left">Haut-gauche</option></select></label>`;
    canvasWrap.parentElement?.insertBefore(controls, canvasWrap);
    controls.querySelector('[data-footprint="size"]')?.addEventListener("change", event => { this.state.footprint = (event.target as HTMLSelectElement).value; });
    controls.querySelector('[data-footprint="kind"]')?.addEventListener("change", event => { this.state.assetKind = (event.target as HTMLSelectElement).value; });
    controls.querySelector('[data-footprint="anchor"]')?.addEventListener("change", event => { this.state.anchor = (event.target as HTMLSelectElement).value; });
  }

  async loadLibrary(): Promise<void> {
    try {
      const response = await fetch(resolveAssetUrl("assets/apotycoon/manifest.json"));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const manifest = await response.json() as Record<string, Array<{ file: string; width?: number; height?: number }>> | { assets?: Array<{ id?: string; file: string; category?: string; width?: number; height?: number }> };
      const entries: AssetEntry[] = [];
      if (Array.isArray((manifest as { assets?: unknown }).assets)) {
        for (const item of (manifest as { assets: Array<{ id?: string; file: string; category?: string; width?: number; height?: number }> }).assets) {
          entries.push({
            file: item.file,
            category: item.category ?? item.id ?? "assets",
            url: resolveAssetUrl(`assets/apotycoon/${item.file}`),
            width: item.width,
            height: item.height
          });
        }
      } else {
        for (const [category, items] of Object.entries(manifest as Record<string, Array<{ file: string; width?: number; height?: number }>>)) {
          if (!Array.isArray(items)) continue;
          for (const item of items) {
            entries.push({
              ...item,
              category,
              url: resolveAssetUrl(`assets/apotycoon/${item.file}`)
            });
          }
        }
      }
      if (entries.length > 0) {
        this.library.splice(0, this.library.length, ...entries);
        this.renderLibrary();
        return;
      }
    } catch {
      // Fallback sur les catégories générées si manifest.json est absent
    }

    this.library.splice(0, this.library.length, ...GENERATED_ASSET_CATEGORIES.map(category => {
      const file = `${category}.png`;
      return {
        file,
        category,
        url: resolveAssetUrl(`generated/${category}/${file}`)
      };
    }));
    this.renderLibrary();
  }

  open(): void { this.backdrop.hidden = false; this.renderLibrary(); }

  private bind(): void {
    this.backdrop.addEventListener("click", event => { const target = event.target as HTMLElement; const action = target.closest<HTMLElement>("[data-editor]")?.dataset.editor; if (action) this.action(action); if (event.target === this.backdrop) this.close(); });
    this.backdrop.querySelector(".asset-search")?.addEventListener("input", event => this.renderLibrary((event.target as HTMLInputElement).value));
    const drop = this.backdrop.querySelector<HTMLElement>(".asset-drop")!;
    ["dragenter", "dragover"].forEach(type => drop.addEventListener(type, event => { event.preventDefault(); drop.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach(type => drop.addEventListener(type, event => { event.preventDefault(); drop.classList.remove("is-dragging"); }));
    drop.addEventListener("drop", event => this.importFiles((event as DragEvent).dataTransfer?.files ?? null));
    this.canvas.addEventListener("pointerdown", event => { if (!this.state.image) return; this.canvas.setPointerCapture(event.pointerId); this.drag = { x: event.clientX, y: event.clientY, ox: this.state.offsetX, oy: this.state.offsetY }; });
    this.canvas.addEventListener("pointermove", event => { if (!this.drag) return; this.state.offsetX = this.drag.ox + event.clientX - this.drag.x; this.state.offsetY = this.drag.oy + event.clientY - this.drag.y; this.draw(); });
    ["pointerup", "pointercancel"].forEach(type => this.canvas.addEventListener(type, () => { this.drag = null; }));
    this.canvas.addEventListener("wheel", event => { event.preventDefault(); const rect = this.canvas.getBoundingClientRect(); const x = (event.clientX - rect.left) / rect.width * this.canvas.width; const y = (event.clientY - rect.top) / rect.height * this.canvas.height; this.setZoom(this.state.zoom * (event.deltaY < 0 ? 1.08 : .92), x, y); }, { passive: false });
  }

  private action(action: string): void {
    if (action === "close") return this.close();
    if (action === "import") return this.fileInput.click();
    if (action === "references") return this.referenceInput.click();
    if (action === "save") return void this.saveSession();
    if (action === "undo") return void this.undo();
    if (action === "redo") return void this.redo();
    if (action === "grid") { this.backdrop.querySelector(".asset-checker")?.classList.toggle("no-grid"); return; }
    if (!this.state.image) return;
    if (action === "zoom-in") { const [x, y] = this.zoomAnchorPoint(); return void this.setZoom(this.state.zoom * 1.2, x, y); }
    if (action === "zoom-out") { const [x, y] = this.zoomAnchorPoint(); return void this.setZoom(this.state.zoom / 1.2, x, y); }
    if (action === "left") { this.state.rotation = (this.state.rotation + 90) % 360; this.recordHistory(); }
    if (action === "flip-x") { this.state.flipX = !this.state.flipX; this.recordHistory(); }
    if (action === "flip-y") { this.state.flipY = !this.state.flipY; this.recordHistory(); }
    if (action === "trim") return void this.trimTransparentPixels();
    if (action === "crop-toggle") this.state.crop = (this.backdrop.querySelector<HTMLInputElement>("[data-editor=crop-toggle]")!).checked;
    if (action === "fit" || action === "reset") { this.state.zoom = 1; this.state.offsetX = 0; this.state.offsetY = 0; if (action === "reset") { this.state.rotation = 0; this.state.flipX = false; this.state.flipY = false; } this.recordHistory(); }
    if (action === "download") return this.download();
    if (action === "prompt-copy") return void this.copyPrompt();
    if (action === "prompt-export") return void this.exportPrompt();
    this.draw();
  }

  private setZoom(next: number, anchorX: number, anchorY: number): void { const imageX = (anchorX - 260 - this.state.offsetX) / this.state.zoom; const imageY = (anchorY - 260 - this.state.offsetY) / this.state.zoom; this.state.zoom = Math.max(.25, Math.min(5, next)); this.state.offsetX = anchorX - 260 - imageX * this.state.zoom; this.state.offsetY = anchorY - 260 - imageY * this.state.zoom; this.recordHistory(); this.draw(); }
  private zoomAnchorPoint(): [number, number] { const anchor = this.backdrop.querySelector<HTMLSelectElement>(".zoom-anchor")?.value; return anchor === "top-left" ? [0, 0] : [260, 260]; }
  private snapshot() { return { zoom: this.state.zoom, offsetX: this.state.offsetX, offsetY: this.state.offsetY, rotation: this.state.rotation, flipX: this.state.flipX, flipY: this.state.flipY }; }
  private recordHistory(): void { const current = this.snapshot(); const previous = this.history[this.historyIndex]; if (previous && JSON.stringify(previous) === JSON.stringify(current)) return; this.history.splice(this.historyIndex + 1); this.history.push(current); this.historyIndex = this.history.length - 1; }
  private applyHistory(item: typeof this.history[number]): void { Object.assign(this.state, item); this.draw(); }
  private undo(): void { if (this.historyIndex <= 0) return; this.historyIndex--; this.applyHistory(this.history[this.historyIndex]); }
  private redo(): void { if (this.historyIndex >= this.history.length - 1) return; this.historyIndex++; this.applyHistory(this.history[this.historyIndex]); }
  private saveSession(): void { if (!this.state.image) return; localStorage.setItem("apotycoon-asset-editor-session", JSON.stringify({ sourceName: this.state.sourceName, footprint: this.state.footprint, assetKind: this.state.assetKind, anchor: this.state.anchor, transform: this.snapshot(), image: this.canvas.toDataURL("image/png") })); this.showStatus("Session enregistrée localement"); }
  private showStatus(message: string): void { let status = this.backdrop.querySelector<HTMLElement>(".asset-status"); if (!status) { status = document.createElement("div"); status.className = "asset-status"; this.backdrop.querySelector(".asset-editor")?.append(status); } status.textContent = message; status.classList.add("visible"); window.setTimeout(() => status?.classList.remove("visible"), 1800); }
  private trimTransparentPixels(): void { const data = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height); let minX = this.canvas.width, minY = this.canvas.height, maxX = -1, maxY = -1; for (let y = 0; y < this.canvas.height; y++) for (let x = 0; x < this.canvas.width; x++) if (data.data[(y * this.canvas.width + x) * 4 + 3] > 4) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); } if (maxX < 0) return; const crop = document.createElement("canvas"); crop.width = maxX - minX + 1; crop.height = maxY - minY + 1; crop.getContext("2d")!.drawImage(this.canvas, minX, minY, crop.width, crop.height, 0, 0, crop.width, crop.height); const image = new Image(); image.onload = () => { this.state.image = image; this.state.sourceName = `${this.state.sourceName}-trimmed`; this.state.zoom = 1; this.state.offsetX = 0; this.state.offsetY = 0; this.draw(); this.showStatus("Pixels transparents coupés"); }; image.src = crop.toDataURL("image/png"); }

  private promptText(): string {
    const prompt = this.backdrop.querySelector<HTMLTextAreaElement>(".asset-prompt")?.value.trim() || "Décris la modification souhaitée pour cet asset.";
    const avoid = this.backdrop.querySelector<HTMLInputElement>(".asset-negative-prompt")?.value.trim();
    const refs = this.references.length ? `\nReference images:\n${this.references.map((reference, index) => `- Image ${index + 1}: ${reference.role}; ${reference.file}; use it as visual guidance only, do not copy unrelated objects.`).join("\n")}` : "\nReference images: none provided.";
    return `Use case: precise-object-edit\nAsset type: ApoTycoon game asset\nAsset role: ${this.state.assetKind}\nFootprint: ${this.state.footprint} grid cells\nAnchor: ${this.state.anchor}\nCamera: strict 90-degree vertical orthographic top-down view (nadir), no perspective tilt, no side facades.\nPrimary request: ${prompt}\nInput image: ${this.state.sourceName || "asset"} — edit target; preserve the existing silhouette, strict nadir 90-degree view, and readable edges unless explicitly asked otherwise.${refs}\nConstraints: harmonize palette, line weight, lighting, and material language with the references; preserve the game’s visual coherence; keep the full subject inside the ${this.state.footprint} footprint; true transparent background, no border, no outer drop shadow; no text or watermark.${avoid ? `\nAvoid: ${avoid}` : ""}`;
  }

  private async copyPrompt(): Promise<void> { await navigator.clipboard?.writeText(this.promptText()); }
  private exportPrompt(): void { const blob = new Blob([this.promptText()], { type: "text/plain;charset=utf-8" }); const link = document.createElement("a"); link.download = `${this.fileStem()}-brief.txt`; link.href = URL.createObjectURL(blob); link.click(); URL.revokeObjectURL(link.href); }

  private renderLibrary(filter = ""): void {
    const needle = filter.toLowerCase();
    this.libraryHost.innerHTML = this.library.filter(item => `${item.file} ${item.category}`.toLowerCase().includes(needle)).map(item => `<button class="asset-thumb" data-library-index="${this.library.indexOf(item)}" title="${item.file}"><img src="${item.url}" alt=""><span>${item.file}</span></button>`).join("") || `<p class="asset-empty-library">Aucun résultat.</p>`;
    this.libraryHost.querySelectorAll<HTMLElement>("[data-library-index]").forEach(item => item.addEventListener("click", () => this.select(this.library[Number(item.dataset.libraryIndex)])));
  }

  private importFiles(files: FileList | null): void { if (!files) return; Array.from(files).filter(file => file.type.startsWith("image/")).forEach(file => { const reader = new FileReader(); reader.onload = () => this.select({ file: file.name, category: "Importés", url: String(reader.result) }); reader.readAsDataURL(file); }); }
  private importReferences(files: FileList | null): void { if (!files) return; Array.from(files).filter(file => file.type.startsWith("image/")).forEach(file => { const reader = new FileReader(); reader.onload = () => { this.references.push({ file: file.name, url: String(reader.result), role: this.references.length === 0 ? "Planche de style" : "Référence graphique" }); this.renderReferences(); }; reader.readAsDataURL(file); }); }
  private renderReferences(): void { this.referencesHost.innerHTML = this.references.map((reference, index) => `<div class="reference-item"><img src="${reference.url}" alt=""><div><strong>${reference.role}</strong><small>${reference.file}</small></div><button class="reference-remove" data-reference-index="${index}" aria-label="Retirer ${reference.file}">×</button></div>`).join("") || `<span class="reference-empty">Aucune référence ajoutée.</span>`; this.referencesHost.querySelectorAll<HTMLElement>("[data-reference-index]").forEach(button => button.addEventListener("click", () => { this.references.splice(Number(button.dataset.referenceIndex), 1); this.renderReferences(); })); }
  private select(entry: AssetEntry): void { const image = new Image(); image.onload = () => { this.state.image = image; this.state.sourceName = entry.file.replace(/\.[^.]+$/, ""); this.state.zoom = 1; this.state.offsetX = 0; this.state.offsetY = 0; this.state.rotation = 0; this.state.flipX = false; this.state.flipY = false; this.history.splice(0); this.historyIndex = -1; this.recordHistory(); this.title.textContent = entry.file; this.backdrop.querySelector(".asset-meta")!.textContent = `${image.naturalWidth} × ${image.naturalHeight} px`; this.backdrop.querySelector(".asset-empty")!.classList.add("is-hidden"); this.draw(); }; image.src = entry.url; }
  private draw(): void { const image = this.state.image; if (!image) return; const size = 520; this.canvas.width = size; this.canvas.height = size; this.ctx.clearRect(0, 0, size, size); this.ctx.save(); this.ctx.translate(size / 2 + this.state.offsetX, size / 2 + this.state.offsetY); this.ctx.rotate(this.state.rotation * Math.PI / 180); this.ctx.scale(this.state.flipX ? -1 : 1, this.state.flipY ? -1 : 1); const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight) * this.state.zoom; this.ctx.drawImage(image, -image.naturalWidth * scale / 2, -image.naturalHeight * scale / 2, image.naturalWidth * scale, image.naturalHeight * scale); this.ctx.restore(); this.zoomLabel.textContent = `${Math.round(this.state.zoom * 100)} %`; const zoomInput = this.backdrop.querySelector<HTMLInputElement>(".zoom-input"); if (zoomInput) zoomInput.value = String(Math.round(this.state.zoom * 100)); }
  private fileStem(): string { const clean = (this.state.sourceName || "asset").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase(); return `${clean || "asset"}__${this.state.assetKind}__${this.state.footprint}`; }
  private download(): void { const format = (this.backdrop.querySelector<HTMLSelectElement>("[data-editor=format]")!).value; const mime = format === "jpeg" ? "image/jpeg" : `image/${format}`; const link = document.createElement("a"); link.download = `${this.fileStem()}.${format === "jpeg" ? "jpg" : format}`; link.href = this.canvas.toDataURL(mime, .92); link.click(); }
  private close(): void { this.backdrop.hidden = true; }
}