import "./city.css";
import { CityDemoController } from "./app/CityDemoController";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Élément #app introuvable.");

const demo = new CityDemoController(root);
void demo.start().catch(error => console.error("Impossible de démarrer la démo ApoTycoon :", error));
