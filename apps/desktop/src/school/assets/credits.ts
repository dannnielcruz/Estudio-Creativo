/** Origen y licencia de cada imagen de la Escuela. Todas son de dominio público o CC0 según su página en Wikimedia Commons. */
export interface Credit {
  file: string;
  title: string;
  author: string;
  license: "Dominio público" | "CC0";
  source: string;
}

const commons = (name: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replace(/ /g, "_"))}`;
const c = (file: string, title: string, author: string, license: Credit["license"], page: string): Credit => ({
  file,
  title,
  author,
  license,
  source: commons(page),
});

export const CREDITS: Credit[] = [
  c(
    "cabeza.jpg",
    "Hombre sin identificar",
    "Hans Holbein el Joven",
    "Dominio público",
    "Unidentified Man, drawing by Hans Holbein the Younger.jpg",
  ),
  c("barba.jpg", "Hombre con barba", "Hans Holbein el Joven", "Dominio público", "Man with a beard, by Hans Holbein the Younger.jpg"),
  c(
    "craneo.jpg",
    "Vistas frontal, lateral y superior de un cráneo",
    "W. H. W.",
    "Dominio público",
    "Frontal, lateral, and vertical view of the skull, II B.jpg",
  ),
  ...["tristeza", "risa", "colera", "espanto", "contemplacion"].map((f) =>
    c(`${f}.jpg`, `Las expresiones (detalle: ${f})`, "Charles Le Brun", "Dominio público", "Charles le Brun, The Expressions.jpg"),
  ),
  c(
    "mano-libro.jpg",
    "Estudio de manos con Biblia (1506)",
    "Alberto Durero",
    "Dominio público",
    "Dürer, Albrecht - Hand Study with Bible - 1506.jpg",
  ),
  c("manos.jpg", "Estudio de manos (1506)", "Alberto Durero", "Dominio público", "Dürer, Albrecht - Study of Hands - 1506.jpg"),
  c("gatos-boceto.jpg", "Dos gatos", "John Singer Sargent", "CC0", "Two Cats MET 209456.jpg"),
  c("gatos-estampa.jpg", "Estudio de gatos", "Antoine-Louis Barye", "CC0", "Study of Cats MET DP874145.jpg"),
  c(
    "figura.jpg",
    "Mujer caminando (Animal Locomotion, lámina 13)",
    "Eadweard Muybridge",
    "Dominio público",
    "Nude woman walking (rbm-QP301M8-1887-013).jpg",
  ),
  c(
    "ingres.jpg",
    "Estudio académico de un hombre",
    "Jean-Auguste-Dominique Ingres",
    "Dominio público",
    "Jean Auguste Dominique Ingres - Academic study of a nude man - M.Ob.292 - National Museum in Warsaw.jpg",
  ),
  c("trenzas.jpg", "Joven con trenzas", "Atribuido a Pauline Auzou", "Dominio público", "Portrait of a young woman with braids.jpg"),
  c(
    "durero-trenzas.jpg",
    "Joven con el cabello trenzado (1497)",
    "Alberto Durero",
    "Dominio público",
    "Dürer - Bildnis einer jungen Frau mit geflochtenem Haar, 1497, Gemäldegalerie Berlin.jpg",
  ),
  c(
    "ventana-mirecki.jpg",
    "Mujer en la ventana",
    "Kazimierz Mirecki",
    "Dominio público",
    "Kazimierz Mirecki - Woman in the Window - MNK II-a-514 - National Museum Kraków.jpg",
  ),
  c(
    "ventana-dou.jpg",
    "Anciana en una ventana",
    "Gerrit Dou",
    "Dominio público",
    "Gerard Dou - An Old Woman by a Window - KMS662 - Statens Museum for Kunst.jpg",
  ),
  c(
    "sim-fondo.jpg",
    "Ámsterdam de noche con nieve",
    "Fons Heijnsbroek",
    "CC0",
    "Amsterdam by night in snow evening - at the street Kattenburgergracht.jpg",
  ),
  c(
    "sim-ciclista.webp",
    "Pala Pitta Cycling Park",
    "Syced",
    "CC0",
    "PALA PITTA CYCLING PARK, TELANGANA FOREST DEVELOPMENT CORPORATION.jpg",
  ),
  c(
    "noche.jpg",
    "Ámsterdam de noche con nieve",
    "Fons Heijnsbroek",
    "CC0",
    "Amsterdam by night in snow evening - at the street Kattenburgergracht.jpg",
  ),
];

export const creditLine = (file: string) => {
  const x = CREDITS.find((k) => k.file === file);
  return x ? `${x.author}, «${x.title}» (${x.license}, Wikimedia Commons)` : "";
};
