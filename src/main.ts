import "./styles.css";
import { GameController } from "./app/GameController";

async function bootstrap(): Promise<void> {
  const app = document.querySelector<HTMLDivElement>("#app");

  if (!app) {
    throw new Error("Élément #app introuvable.");
  }

  const game = new GameController(app);
  await game.start();
}

bootstrap().catch((error: unknown) => {
  console.error("Erreur lors du démarrage d'ApoTycoon :", error);
});
