import type { CityEntityType } from "../core/types";
import type { Resources } from "../core/types";
import type { CharacterStat } from "./archetypes";

export interface InteriorLoot {
  resource: keyof Resources;
  min: number;
  max: number;
}

export interface InteriorRisk {
  name: string;
  description: string;
  fatigue: number;
  energyLoss?: number;
}

export interface InteriorChallenge {
  id: string;
  title: string;
  description: string;
  stat: CharacterStat;
  difficulty: number;
  successText: string;
  failureText: string;
  failureFatigue: number;
}

export interface InteriorRoom {
  id: string;
  name: string;
  description: string;
  x: number;
  y: number;
  energy: number;
  imageFile: string;
  challenge?: InteriorChallenge;
  loot?: InteriorLoot;
  riskChance?: number;
  risks?: InteriorRisk[];
}

export interface InteriorDefinition {
  title: string;
  subtitle: string;
  rooms: InteriorRoom[];
}

export const INTERIORS: Partial<Record<CityEntityType, InteriorDefinition>> = {
  police: {
    title: "Commissariat",
    subtitle: "Les portes tiennent encore. Le plan du bâtiment est griffonné à l’accueil.",
    rooms: [
      { id: "lobby", name: "Accueil", description: "Le comptoir est renversé. Des traces de pas mènent vers les bureaux.", x: 0, y: 0, energy: 0, imageFile: "interior-police-0-0.png", loot: { resource: "scrap", min: 2, max: 4 }, riskChance: 0.15, risks: [{ name: "Verre brisé", description: "Un éclat entaille l’équipement.", fatigue: 4 }] },
      { id: "offices", name: "Bureaux", description: "Dossiers éventrés, radios démontées et quelques notes de service.", x: 1, y: 0, energy: 1, imageFile: "interior-police-0-1.png", loot: { resource: "technology", min: 1, max: 2 }, riskChance: 0.25, risks: [{ name: "Étagère instable", description: "Une armoire s’effondre dans un fracas assourdissant.", fatigue: 6, energyLoss: 1 }] },
      { id: "radio", name: "Salle radio", description: "Un poste grésille encore. Une fréquence pourrait révéler la prochaine voie à ouvrir.", x: 2, y: 0, energy: 2, imageFile: "interior-police-0-2.png", challenge: {
        id: "police-radio-frequency", title: "Retrouver la fréquence du relais", description: "Les notes sont brouillées et le poste radio sature. Identifie la bonne fréquence avant d’émettre.",
        stat: "perception", difficulty: 12, successText: "Une fréquence de secours passe quelques secondes. Elle confirme qu’un itinéraire relie le quartier à l’autre rive.",
        failureText: "Le signal se perd dans le grésillement. Tu coupes la radio avant d’attirer l’attention.", failureFatigue: 6
      }, loot: { resource: "technology", min: 1, max: 3 }, riskChance: 0.35, risks: [{ name: "Retour acoustique", description: "Le grésillement hurle dans tout le bâtiment.", fatigue: 8, energyLoss: 1 }] },
      { id: "cells", name: "Cellules", description: "Les barreaux sont tordus. Une porte intérieure reste verrouillée.", x: 0, y: 1, energy: 1, imageFile: "interior-police-1-0.png", loot: { resource: "steel", min: 1, max: 2 }, riskChance: 0.3, risks: [{ name: "Barre descellée", description: "Une grille cède et bloque le passage.", fatigue: 8 }] },
      { id: "evidence", name: "Salle des preuves", description: "Un rayonnage bloque plusieurs armoires scellées.", x: 1, y: 1, energy: 2, imageFile: "interior-police-1-1.png", loot: { resource: "technology", min: 2, max: 4 }, riskChance: 0.4, risks: [{ name: "Tiroir piégé", description: "Une lame dissimulée te blesse en ouvrant le meuble.", fatigue: 10, energyLoss: 1 }] },
      { id: "armory", name: "Armurerie", description: "La porte est verrouillée. Sa serrure et sa clé seront traitées avec les objets de quête.", x: 2, y: 1, energy: 2, imageFile: "interior-police-1-2.png", loot: { resource: "steel", min: 2, max: 4 }, riskChance: 0.4, risks: [{ name: "Alarme mécanique", description: "Une alarme locale retentit et te force à battre en retraite.", fatigue: 10, energyLoss: 2 }] }
    ]
  },
  hospital: {
    title: "Hôpital",
    subtitle: "Les couloirs sont silencieux. Les salles restent à fouiller une par une.",
    rooms: [
      { id: "emergency", name: "Urgences", description: "Quelques lits sont encore en place. Le service pourrait servir de halte.", x: 0, y: 0, energy: 0, imageFile: "interior-hospital-0-0.png", loot: { resource: "technology", min: 1, max: 2 }, riskChance: 0.15, risks: [{ name: "Matériel contaminé", description: "Un équipement souillé doit être écarté ; l’effort te coûte de l’énergie.", fatigue: 5 }] },
      { id: "hall", name: "Couloir central", description: "Des flèches au sol indiquent la pharmacie et les chambres.", x: 1, y: 0, energy: 1, imageFile: "interior-hospital-0-1.png", loot: { resource: "scrap", min: 2, max: 4 }, riskChance: 0.25, risks: [{ name: "Faux plafond", description: "Des plaques tombent et encombrent le couloir.", fatigue: 7, energyLoss: 1 }] },
      { id: "pharmacy", name: "Pharmacie", description: "Les rayons sont presque vides. Les tiroirs du comptoir n’ont pas été ouverts.", x: 2, y: 0, energy: 2, imageFile: "interior-hospital-0-2.png", loot: { resource: "technology", min: 2, max: 4 }, riskChance: 0.35, risks: [{ name: "Fuite chimique", description: "Une fuite irritante t’oblige à sortir prendre l’air.", fatigue: 9, energyLoss: 1 }] },
      { id: "rooms", name: "Chambres", description: "Des affaires personnelles sont restées sur les tables de nuit.", x: 0, y: 1, energy: 1, imageFile: "interior-hospital-1-0.png", loot: { resource: "food", min: 1, max: 3 }, riskChance: 0.2, risks: [{ name: "Vitre fissurée", description: "Le verre cède sous tes pas.", fatigue: 6 }] },
      { id: "surgery", name: "Bloc opératoire", description: "L’équipement est hors service, mais certains instruments semblent intacts.", x: 1, y: 1, energy: 2, imageFile: "interior-hospital-1-1.png", loot: { resource: "steel", min: 2, max: 4 }, riskChance: 0.4, risks: [{ name: "Décharge résiduelle", description: "Un appareil redémarre brièvement et te repousse.", fatigue: 10, energyLoss: 1 }] },
      { id: "supplies", name: "Réserve médicale", description: "La porte est coincée. Son contenu reste à découvrir.", x: 2, y: 1, energy: 2, imageFile: "interior-hospital-1-2.png", loot: { resource: "technology", min: 3, max: 5 }, riskChance: 0.45, risks: [{ name: "Rayonnage effondré", description: "Les caisses te tombent dessus pendant que tu fouilles.", fatigue: 12, energyLoss: 1 }] }
    ]
  },
  mall: {
    title: "Centre commercial",
    subtitle: "Le hall s’ouvre sur plusieurs boutiques et les anciens bureaux de direction.",
    rooms: [
      { id: "forecourt", name: "Parvis", description: "Les portes vitrées ont éclaté. La galerie est accessible depuis le hall.", x: 0, y: 0, energy: 0, imageFile: "interior-mall-0-0.png", loot: { resource: "scrap", min: 2, max: 5 }, riskChance: 0.2, risks: [{ name: "Éclats de vitrine", description: "Les débris coupants te ralentissent.", fatigue: 5 }] },
      { id: "gallery", name: "Galerie nord", description: "Des enseignes pendent au-dessus des vitrines pillées.", x: 1, y: 0, energy: 1, imageFile: "interior-mall-0-1.png", loot: { resource: "credits", min: 2, max: 5 }, riskChance: 0.3, risks: [{ name: "Chute d’enseigne", description: "Une enseigne se décroche au-dessus de toi.", fatigue: 8, energyLoss: 1 }] },
      { id: "management", name: "Direction", description: "Un bureau fermé garde peut-être les plans du centre commercial.", x: 2, y: 0, energy: 2, imageFile: "interior-mall-0-2.png", loot: { resource: "technology", min: 1, max: 3 }, riskChance: 0.3, risks: [{ name: "Porte bloquée", description: "Le mécanisme se coince et t’épuise à la sortie.", fatigue: 8 }] },
      { id: "grocery", name: "Supérette", description: "Des conserves sont éparpillées dans les rayons renversés.", x: 0, y: 1, energy: 1, imageFile: "interior-mall-1-0.png", loot: { resource: "food", min: 3, max: 6 }, riskChance: 0.3, risks: [{ name: "Rayon instable", description: "Une étagère cède sous le poids des provisions.", fatigue: 7, energyLoss: 1 }] },
      { id: "plaza", name: "Place centrale", description: "La fontaine est à sec. Plusieurs traces traversent la poussière.", x: 1, y: 1, energy: 1, imageFile: "interior-mall-1-1.png", loot: { resource: "credits", min: 1, max: 4 }, riskChance: 0.25, risks: [{ name: "Présence dans les décombres", description: "Un chien errant te fait reculer et perdre du temps.", fatigue: 7, energyLoss: 1 }] },
      { id: "jewelry", name: "Bijouterie", description: "La vitrine blindée est intacte, mais son mécanisme est bloqué.", x: 2, y: 1, energy: 2, imageFile: "interior-mall-1-2.png", loot: { resource: "credits", min: 5, max: 9 }, riskChance: 0.4, risks: [{ name: "Volet de sécurité", description: "Le volet retombe brutalement pendant la fouille.", fatigue: 11, energyLoss: 2 }] }
    ]
  }
};
