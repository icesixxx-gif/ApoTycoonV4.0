import "./asset-editor.css";
import "./asset-editor-prompt.css";
import "./asset-editor-footprint.css";
import "./asset-editor-workflow.css";
import { AssetEditor } from "./ui/AssetEditor";

const root = document.querySelector<HTMLElement>("#asset-editor-app");
if (!root) throw new Error("Conteneur de l’atelier introuvable.");

const editor = new AssetEditor(root);
void editor.loadLibrary();
editor.open();
