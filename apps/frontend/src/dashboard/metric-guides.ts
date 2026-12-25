import type { Key } from "@hollyweather/shared";

type Guide = {
  definition: string;
  interpretation: string;
  hint?: string;
  source?: { name: string; url: string };
};

const comfort = {
  name: "ADEME · Air intérieur",
  url: "https://agirpourlatransition.ademe.fr/particuliers/proteger-sante/eviter-polluants/respirer-air-sain-chez-soi",
};
const gas = {
  name: "Sensirion · Indices de gaz (PDF)",
  url: "https://admin.sensirion.com/media/documents/5FE8673C/61E96F50/Sensirion_Gas_Sensors_Datasheet_SGP41.pdf#page=10",
};

function particles(size: string, hint: string, interpretation: string): Guide {
  return {
    hint,
    definition: `Le capteur estime la masse des particules dont le diamètre ne dépasse pas ${size} micromètre${size === "1" ? "" : "s"} (µm). La valeur indique combien de microgrammes se trouvent dans un mètre cube d’air (µg/m³).`,
    interpretation,
    source: { name: "Sensirion · SEN63C", url: "https://sensirion.com/products/catalog/SEN63C" },
  };
}

const sound =
  "Le micro n’est pas calibré pour mesurer la pression sonore en dB SPL. Aucun son n’est enregistré.";

export const guides: Record<Key, Guide> = {
  temperature: {
    definition:
      "L’AHT20 mesure la température près de la carte. La vue d’ensemble utilise la sonde de l’ALPSTUGA pour la température de la pièce.",
    interpretation:
      "La chaleur de l’électronique peut faire monter ce relevé au-dessus de la température ambiante. Compare les deux sondes après stabilisation.",
    source: comfort,
  },
  humidity: {
    definition:
      "L’humidité relative indique à quel point l’air est proche de la saturation en vapeur d’eau à sa température actuelle. À 100 %, l’air est saturé.",
    interpretation:
      "Si l’AHT20 chauffe, son humidité relative baisse. Pour la pièce, consulte l’humidité de l’ALPSTUGA dans la vue d’ensemble.",
    source: comfort,
  },
  pressure: {
    hint: "Observe la tendance sur plusieurs heures.",
    definition:
      "Le BMP280 mesure la pression de l’air en hectopascals (hPa) à l’altitude de la station. Les bulletins météo la ramènent souvent au niveau de la mer.",
    interpretation:
      "Suis la tendance sur plusieurs heures au même endroit. Une baisse durable peut annoncer l’arrivée d’une perturbation, sans garantir qu’il va pleuvoir.",
  },
  light: {
    hint: "Les lux dépendent de l’orientation du capteur.",
    definition:
      "Le lux (lx) mesure la lumière qui arrive sur la surface du capteur. Une lampe de même puissance peut donner des valeurs très différentes selon sa distance.",
    interpretation:
      "Garde le capteur au même endroit pour comparer deux éclairages. Une chute brutale peut simplement venir d’une ombre ou d’un objet posé devant lui.",
  },
  voc: {
    hint: "100 correspond au niveau habituel de COV.",
    definition:
      "L’indice des composés organiques volatils (COV) va de 1 à 500. Le capteur ajuste sa référence de 100 à l’air des dernières 24 heures.",
    interpretation:
      "Au-dessus de 100, le capteur détecte davantage de COV que d’habitude. En dessous, il en détecte moins. Un pic après le ménage peut venir d’un produit, sans permettre de l’identifier.",
    source: gas,
  },
  nox: {
    hint: "Pour les NOₓ, 1 correspond au niveau habituel.",
    definition:
      "Cet indice de 1 à 500 suit les variations d’oxydes d’azote (NOₓ). La valeur 1 représente le niveau de fond appris par le capteur.",
    interpretation:
      "Une hausse signale un épisode inhabituel. Regarde si le pic coïncide avec une cuisson au gaz, par exemple. L’indice ne donne pas une concentration en dioxyde d’azote.",
    source: gas,
  },
  rms: {
    hint: "Plus on approche de 0 dBFS, plus le son est fort.",
    definition:
      "Le niveau efficace (RMS) résume le signal sonore sur deux secondes. Les dBFS expriment son niveau par rapport au maximum numérique de 0.",
    interpretation: `À −30 dBFS, le signal est plus fort qu’à −50 dBFS. Suis le RMS pour repérer un bruit qui dure, comme celui d’un ventilateur. ${sound}`,
  },
  peak: {
    hint: "La crête retient le son le plus fort sur 2 s.",
    definition:
      "La crête est le niveau maximal atteint pendant deux secondes. En dBFS, 0 est la limite numérique du micro. Une crête à −5 est plus forte qu’à −25.",
    interpretation: `Un claquement peut faire bondir la crête sans beaucoup changer le niveau efficace (RMS). Des crêtes répétées à 0 peuvent signaler une saturation. ${sound}`,
  },
  presence: {
    definition:
      "« Oui » indique que le radar détecte au moins une cible en mouvement ou immobile. Il ne compte pas les personnes.",
    interpretation:
      "« Non » signifie qu’aucune cible n’est détectée dans la zone couverte. Un obstacle ou une personne hors de portée peut expliquer une absence de détection.",
  },
  moving: {
    definition:
      "« Oui » indique que le radar repère une cible en mouvement. Il ne mesure ni sa vitesse ni la distance parcourue.",
    interpretation:
      "Si le mouvement passe à « Non » et que la présence reste à « Oui », une personne a pu s’asseoir. Vérifie aussi la courbe « Cible immobile ».",
  },
  still: {
    definition:
      "« Oui » signale une cible que le radar considère comme immobile. Il peut repérer de petits mouvements, comme ceux de la respiration.",
    interpretation:
      "Cet état peut rester à « Oui » si tu lis dans un fauteuil. S’il passe à « Non », consulte aussi « Mouvement » avant de conclure que la pièce est vide.",
  },
  distance: {
    definition:
      "Le radar estime la distance entre lui et la cible détectée en centimètres (cm). Par exemple, 150 cm correspondent à 1,50 m.",
    interpretation:
      "La distance en direct exige une présence et une mesure positive récente. Les anciens relevés peuvent contenir des distances sans cible. Compare-les avec la courbe de présence.",
  },
  co2: {
    hint: "Le CO₂ aide à suivre le renouvellement de l’air.",
    definition:
      "La concentration en dioxyde de carbone (CO₂) s’exprime en parties par million (ppm). À 1 000 ppm, le CO₂ représente 0,1 % du volume d’air.",
    interpretation:
      "Dans une pièce occupée, la respiration fait monter le CO₂. Si la courbe baisse après l’ouverture d’une fenêtre, l’air se renouvelle. Le CO₂ seul ne renseigne pas sur les autres polluants.",
  },
  pm1: particles(
    "1",
    "Les PM1 sont incluses dans les PM2,5.",
    "Un pic pendant la cuisson peut venir de particules de fumée. Si les PM1 et les PM2,5 sont proches, l’essentiel de la masse des PM2,5 vient des PM1.",
  ),
  pm25: particles(
    "2,5",
    "Les PM2,5 incluent les particules PM1.",
    "Les PM2,5 comprennent déjà les PM1. Après une cuisson, compare la hauteur du pic et le temps de retour au niveau précédent pour distinguer un épisode bref d’une hausse durable.",
  ),
  pm4: particles(
    "4",
    "Les PM4 incluent les particules PM2,5.",
    "Compare les PM4 aux PM2,5 au même instant. Par exemple, 12 µg/m³ de PM4 et 9 µg/m³ de PM2,5 donnent environ 3 µg/m³ de particules entre 2,5 et 4 µm.",
  ),
  pm10: particles(
    "10",
    "Les PM10 regroupent toutes les tailles suivies.",
    "Si les PM10 augmentent et que les PM2,5 restent stables, des poussières plus grosses ont pu être remises en suspension. Évite d’additionner les courbes, les petites particules sont déjà incluses.",
  ),
  ikeaTemp: {
    hint: "La sonde mesure l’air dans le boîtier IKEA.",
    definition:
      "Le SEN63C de l’ALPSTUGA mesure la température de l’air en degrés Celsius (°C) dans le boîtier IKEA, indépendamment de l’AHT20.",
    interpretation:
      "Compare les deux températures sur une heure stable. La chaleur de l’électronique ou la circulation de l’air dans le boîtier peut expliquer un écart persistant.",
  },
  ikeaHumidity: {
    hint: "L’humidité relative varie avec la température.",
    definition:
      "Le SEN63C de l’ALPSTUGA mesure l’humidité relative de l’air en pourcentage à la température du boîtier IKEA. À 100 %, l’air est saturé en vapeur d’eau.",
    interpretation:
      "Si le capteur IKEA est plus chaud que l’AHT20, il peut afficher une humidité plus basse pour la même quantité de vapeur d’eau. Compare aussi les deux températures.",
  },
};
